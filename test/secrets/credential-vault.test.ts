import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { openCredentialVault } from '../../src/secrets/credential-vault.ts';

const first = 'tori_provider_' + 'a'.repeat(32);
const second = 'tori_provider_' + 'b'.repeat(32);
const stableError = { code: 'TORI_CREDENTIAL_UNAVAILABLE', message: 'TORI_CREDENTIAL_UNAVAILABLE' };

function fixture(t: { after: (callback: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'tori-vault-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'test.sqlite');
  const key = randomBytes(32);
  return { dir, path, key, open: () => openCredentialVault(path, { key }) };
}

test('reopens with injected key; immutable ref, random nonce, and no plaintext or external key on disk', async (t) => {
  const { dir, key, open, path } = fixture(t);
  const secret = 'synthetic-vault-secret-' + 'x'.repeat(40);
  const vault = open();
  try {
    await vault.put(first, secret);
    await vault.put(second, secret);
    await assert.rejects(vault.put(first, 'replacement'), stableError);
    for (const name of readdirSync(dir)) {
      const contents = readFileSync(join(dir, name));
      assert.equal(contents.includes(secret), false);
      assert.equal(contents.includes(key), false);
    }
  } finally { vault.close(); }
  const sql = new DatabaseSync(path);
  try {
    const rows = sql.prepare('SELECT hex(nonce) AS nonce, hex(ciphertext) AS ciphertext FROM credentials').all();
    assert.equal(rows.length, 2);
    assert.notEqual(rows[0].nonce, rows[1].nonce);
    assert.notEqual(rows[0].ciphertext, rows[1].ciphertext);
  } finally { sql.close(); }
  assert.throws(() => openCredentialVault(path, { key: randomBytes(32) }), stableError);
  const reopened = open();
  try { assert.equal(await reopened.get(first), secret); } finally { reopened.close(); }
});

test('rejects a copied envelope and ciphertext corruption without revealing details', async (t) => {
  const { open, path } = fixture(t);
  const vault = open();
  try {
    await vault.put(first, 'synthetic-source');
    await vault.put(second, 'synthetic-destination');
    const sql = new DatabaseSync(path);
    try {
      sql.prepare(`UPDATE credentials SET (nonce, tag, ciphertext) =
        (SELECT nonce, tag, ciphertext FROM credentials WHERE ref = ?) WHERE ref = ?`).run(first, second);
      sql.prepare('UPDATE credentials SET ciphertext = zeroblob(length(ciphertext)) WHERE ref = ?').run(first);
    } finally { sql.close(); }
    await assert.rejects(vault.get(first), stableError);
    await assert.rejects(vault.get(second), stableError);
  } finally { vault.close(); }
});

test('retirement is idempotent, removes the envelope and cannot be undone by a stale writer', async (t) => {
  const { path, open } = fixture(t);
  const vault = open();
  try {
    assert.equal(await vault.get(first), undefined);
    await vault.put(first, 'synthetic-retired');
    await vault.retire(first);
    await vault.retire(first);
    assert.equal(await vault.get(first), undefined);
  } finally { vault.close(); }
  const reopened = open();
  try {
    assert.equal(await reopened.get(first), undefined);
    await assert.rejects(reopened.put(first, 'synthetic-stale-writer'), stableError);
  } finally { reopened.close(); }
  const sql = new DatabaseSync(path);
  try {
    const record = sql.prepare('SELECT retired, nonce, tag, ciphertext FROM credentials WHERE ref = ?').get(first);
    assert.deepEqual({ ...record }, { retired: 1, nonce: null, tag: null, ciphertext: null });
  } finally { sql.close(); }
});
