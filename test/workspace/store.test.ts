import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { openWorkspaceStore } from '../../src/workspace/store.ts';

const owner = { actorId: 'fixture-owner' };
const other = { actorId: 'fixture-other' };
function dbFixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'tori-workspace-fixture-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'workspace.sqlite');
  return { path, open: () => openWorkspaceStore(path, { ownerActorId: owner.actorId }) };
}

test('separate profiles get distinct private session and VICT thread IDs in one workspace', (t) => {
  const { open } = dbFixture(t);
  const store = open();
  try {
    const workspace = store.ensureDefaultWorkspace(owner);
    assert.equal(store.ensureDefaultWorkspace(owner).id, workspace.id);
    const a = store.createSession(owner, { workspaceId: workspace.id, title: 'First', profileId: 'tori-alpha' });
    const b = store.createSession(owner, { workspaceId: workspace.id, title: 'Second', profileId: 'tori-beta' });
    assert.notEqual(a.id, b.id);
    assert.notEqual(a.threadId, b.threadId);
    assert.throws(() => store.resolveSession(owner, {
      workspaceId: workspace.id, sessionId: a.id, expectedThreadId: b.threadId,
    }), { code: 'SCOPE_DENIED' });
    assert.equal(a.profileId, 'tori-alpha');
    assert.equal(b.profileId, 'tori-beta');
    assert.deepEqual(store.resolveThread(owner, { workspaceId: workspace.id, threadId: a.threadId }), a);
    assert.equal(store.listSessions(owner, workspace.id).length, 2);
  } finally { store.close(); }
});

test('reopen preserves identity while updating next-turn selection independently of the VICT thread', (t) => {
  const { open } = dbFixture(t);
  let store = open();
  try {
    const workspace = store.ensureDefaultWorkspace(owner);
    const original = store.createSession(owner, { workspaceId: workspace.id, title: 'Planning', profileId: 'tori-alpha' });
    const scope = { workspaceId: workspace.id, sessionId: original.id };
    store.setDefaultSelection(owner, { ...scope, selectionId: 'connection-a' });
    const changed = store.setDefaultSelection(owner, { ...scope, selectionId: 'connection-b' });
    assert.equal(changed.threadId, original.threadId);
    assert.equal(changed.profileId, original.profileId);
    store.close();
    store = open();
    assert.deepEqual(store.ensureDefaultWorkspace(owner), workspace);
    assert.deepEqual(store.resolveSession(owner, scope), changed);
    assert.equal(store.setDefaultSelection(owner, { ...scope, selectionId: null }).defaultSelectionId, null);
  } finally { store.close(); }
});

test('cross-scope requests fail without leaking existence, and owner bootstrap cannot take over existing metadata', (t) => {
  const { open, path } = dbFixture(t);
  const store = open();
  try {
    const workspace = store.ensureDefaultWorkspace(owner);
    const input = { workspaceId: workspace.id, title: 'Private', profileId: 'tori-alpha' };
    const session = store.createSession(owner, input);
    const scope = { workspaceId: workspace.id, sessionId: session.id };
    const denied = { code: 'SCOPE_DENIED' };
    assert.throws(() => store.ensureDefaultWorkspace(other), denied);
    assert.throws(() => store.createSession(other, input), denied);
    assert.throws(() => store.listSessions(other, workspace.id), denied);
    assert.throws(() => store.resolveSession(other, scope), denied);
    assert.throws(() => store.resolveSession(owner, { ...scope, workspaceId: 'ungranted-workspace' }), denied);
    assert.throws(() => store.resolveSession(owner, { ...scope, sessionId: 'unknown-session' }), denied);
    assert.throws(() => store.resolveThread(other, { workspaceId: workspace.id, threadId: session.threadId }), denied);
    assert.throws(() => store.setDefaultSelection(other, { ...scope, selectionId: 'unexpected' }), denied);
    assert.throws(() => openWorkspaceStore(path, { ownerActorId: other.actorId }), { code: 'STORE_OWNER_MISMATCH' });
    assert.equal(store.resolveSession(owner, scope).defaultSelectionId, null);
  } finally { store.close(); }
});

test('only explicit owner-created chats receive provenance, preserved through lifecycle and reopen', (t) => {
  const { path } = dbFixture(t);
  const open = () => openWorkspaceStore(path, { ownerActorId: owner.actorId, sharedConversation: true });
  let store = open();
  try {
    const workspace = store.ensureDefaultWorkspace(owner);
    const input = { workspaceId: workspace.id, title: 'Same title', profileId: 'tori' };
    const existing = store.createSession(owner, input);
    assert.throws(() => store.createOwnerChat(other, input), { code: 'SCOPE_DENIED' });
    assert.throws(() => store.createOwnerChat(owner, { ...input, title: '' }), { code: 'INVALID_INPUT' });
    const created = store.createOwnerChat(owner, input);
    const scope = { workspaceId: workspace.id, sessionId: created.id };
    const legacyScope = { ...scope, sessionId: existing.id };
    assert.equal(store.readChatCreationOrigin(owner, legacyScope), 'unverified');
    assert.equal(store.readChatCreationOrigin(owner, scope), 'owner-created');
    assert.throws(() => store.readChatCreationOrigin(other, scope), { code: 'SCOPE_DENIED' });
    assert.throws(() => store.readChatCreationOrigin(owner, { ...scope, workspaceId: 'other' }), { code: 'SCOPE_DENIED' });
    assert.equal(store.listSessions(owner, workspace.id).length, 2);

    store.mutateChatMetadata(owner, { ...scope, operation: 'rename', title: 'Renamed', expectedRevision: 0 });
    store.mutateChatMetadata(owner, { ...scope, operation: 'archive', expectedRevision: 1 });
    store.mutateChatMetadata(owner, { ...legacyScope, operation: 'archive', expectedRevision: 0 });
    store.close();
    store = open();
    assert.equal(store.readChatMetadata(owner, scope).archived, true);
    assert.equal(store.readChatMetadata(owner, legacyScope).archived, true);
    assert.equal(store.readChatCreationOrigin(owner, scope), 'owner-created');
    assert.equal(store.readChatCreationOrigin(owner, legacyScope), 'unverified');
    store.mutateChatMetadata(owner, { ...scope, operation: 'restore', expectedRevision: 2 });
    assert.equal(store.readChatCreationOrigin(owner, scope), 'owner-created');
  } finally { store.close(); }
});

test('the legacy separate-chat lane cannot mint manual chat provenance', (t) => {
  const { open } = dbFixture(t);
  const store = open();
  try {
    const { id: workspaceId } = store.ensureDefaultWorkspace(owner);
    assert.throws(() => store.createOwnerChat(owner, { workspaceId, title: 'Legacy', profileId: 'tori' }), {
      code: 'SCOPE_DENIED',
    });
    assert.equal(store.listSessions(owner, workspaceId).length, 0);
  } finally { store.close(); }
});
