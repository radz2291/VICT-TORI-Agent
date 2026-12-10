import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ERROR_CODE = 'TORI_CREDENTIAL_UNAVAILABLE';
const VALID_REF = /^tori_provider_[0-9a-f]{32}$/;
const CHECK_REF = 'deployment-key-check';
const CHECK_VALUE = 'tori-credential-vault-v1';
type Envelope = { nonce: Uint8Array; tag: Uint8Array; ciphertext: Uint8Array };

function unavailable(): Error & { code: string } {
  return Object.assign(new Error(ERROR_CODE), { code: ERROR_CODE });
}

/**
 * Call only in the trusted host with an externally managed key and a file
 * beneath a host-private, access-controlled directory. No UI gets this port.
 * The key check is encrypted too, so wrong keys fail before any read/write.
 */
export function openCredentialVault(path: string, { key }: { key: Uint8Array }) {
  if (!isAbsolute(path) || !(key instanceof Uint8Array) || key.byteLength !== 32) throw unavailable();
  const ownedKey = Buffer.from(key);
  let database: DatabaseSync | undefined;
  let closed = false;
  const aad = (ref: string) => Buffer.from('tori:credential-vault:v1:' + ref, 'utf8');

  function encrypt(ref: string, plaintext: string): Envelope {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', ownedKey, nonce, { authTagLength: 16 });
    cipher.setAAD(aad(ref));
    const bytes = Buffer.from(plaintext, 'utf8');
    try {
      return { nonce, ciphertext: Buffer.concat([cipher.update(bytes), cipher.final()]), tag: cipher.getAuthTag() };
    } finally {
      bytes.fill(0);
    }
  }

  function decrypt(ref: string, envelope: Envelope): string {
    if (envelope.nonce.byteLength !== 12 || envelope.tag.byteLength !== 16) throw unavailable();
    const decipher = createDecipheriv('aes-256-gcm', ownedKey, envelope.nonce, { authTagLength: 16 });
    decipher.setAAD(aad(ref));
    decipher.setAuthTag(envelope.tag);
    const partial = decipher.update(envelope.ciphertext);
    let tail: Buffer | undefined;
    let combined: Buffer | undefined;
    try {
      tail = decipher.final();
      combined = Buffer.concat([partial, tail]);
      return combined.toString('utf8');
    } finally {
      partial.fill(0);
      tail?.fill(0);
      combined?.fill(0);
    }
  }

  try {
    database = new DatabaseSync(path);
    database.exec('PRAGMA busy_timeout = 3000; PRAGMA secure_delete = ON; BEGIN IMMEDIATE');
    database.exec(`
      CREATE TABLE IF NOT EXISTS key_check (
        id INTEGER PRIMARY KEY CHECK(id = 1), nonce BLOB NOT NULL, tag BLOB NOT NULL, ciphertext BLOB NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS credentials (
        ref TEXT PRIMARY KEY, retired INTEGER NOT NULL CHECK(retired IN (0, 1)),
        nonce BLOB, tag BLOB, ciphertext BLOB,
        CHECK((retired = 0 AND nonce IS NOT NULL AND tag IS NOT NULL AND ciphertext IS NOT NULL) OR
              (retired = 1 AND nonce IS NULL AND tag IS NULL AND ciphertext IS NULL))
      ) STRICT;
    `);
    const check = database.prepare('SELECT nonce, tag, ciphertext FROM key_check WHERE id = 1').get() as Envelope | undefined;
    if (check) {
      if (decrypt(CHECK_REF, check) !== CHECK_VALUE) throw unavailable();
    } else {
      // A missing verifier is never regenerated over an existing credential history.
      if (database.prepare('SELECT ref FROM credentials LIMIT 1').get()) throw unavailable();
      const { nonce, tag, ciphertext } = encrypt(CHECK_REF, CHECK_VALUE);
      database.prepare('INSERT INTO key_check VALUES (1, ?, ?, ?)').run(nonce, tag, ciphertext);
    }
    database.exec('COMMIT');
  } catch {
    try { database?.close(); } catch { /* preserve the stable public error */ }
    ownedKey.fill(0);
    throw unavailable();
  }
  const db = database;

  function guard<T>(ref: string, operate: () => T): T {
    if (closed || typeof ref !== 'string' || !VALID_REF.test(ref)) throw unavailable();
    try { return operate(); } catch { throw unavailable(); }
  }

  return {
    async put(ref: string, value: string): Promise<void> {
      guard(ref, () => {
        if (typeof value !== 'string' || !value.length || Buffer.byteLength(value, 'utf8') > 16_384) throw unavailable();
        const { nonce, tag, ciphertext } = encrypt(ref, value);
        db.prepare('INSERT INTO credentials VALUES (?, 0, ?, ?, ?)').run(ref, nonce, tag, ciphertext);
      });
    },
    async get(ref: string): Promise<string | undefined> {
      return guard(ref, () => {
        const row = db.prepare('SELECT nonce, tag, ciphertext FROM credentials WHERE ref = ? AND retired = 0').get(ref) as Envelope | undefined;
        return row && decrypt(ref, row);
      });
    },
    async retire(ref: string): Promise<void> {
      guard(ref, () => {
        // Keep only the opaque ref so stale clients can never recreate a retired slot.
        db.prepare(`INSERT INTO credentials VALUES (?, 1, NULL, NULL, NULL)
          ON CONFLICT(ref) DO UPDATE SET retired = 1, nonce = NULL, tag = NULL, ciphertext = NULL`).run(ref);
      });
    },
    close(): void {
      if (closed) return;
      closed = true;
      try { db.close(); } finally { ownedKey.fill(0); }
    },
  };
}
