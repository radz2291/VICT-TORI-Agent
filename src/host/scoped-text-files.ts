import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LocalFilesystem, Workspace } from '@mastra/core/workspace';

export type TextFileScope = Readonly<{
  ownerId: string; workspaceId: string; conversationId: string;
}>;
export type TextFileRef = Readonly<{ fileId: string; revision: string }>;
export type TextFileOrigin = 'upload' | 'generated';
export type TextFileMetadata = Readonly<TextFileRef & {
  parentRevision: string | null;
  name: string;
  origin: TextFileOrigin;
  state: 'present' | 'removed';
  bytes: number | null;
  sha256: string | null;
  createdAt: string;
}>;
export type TextFileOperation =
  | 'list' | 'upload' | 'generate' | 'read' | 'read-history' | 'edit' | 'remove';
export type TextFileRequest = Readonly<{
  scope: TextFileScope;
  // The trusted host closes over the authenticated requester and checks current policy.
  allow: (scope: TextFileScope, operation: TextFileOperation, file?: TextFileRef) => boolean;
  signal?: AbortSignal;
}>;
export type TextFileErrorCode =
  | 'DENIED' | 'NOT_FOUND' | 'CONFLICT' | 'UNSUPPORTED_TEXT' | 'FILE_TOO_LARGE'
  | 'INVALID_INPUT' | 'UNAVAILABLE' | 'CANCELLED';
export class TextFileError extends Error {
  readonly code: TextFileErrorCode;
  constructor(code: TextFileErrorCode) {
    super(code);
    this.code = code;
    this.name = 'TextFileError';
  }
}

const fail = (code: TextFileErrorCode): never => { throw new TextFileError(code); };
const id = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const nameRule = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._()-]*\.(txt|md|csv)$/iu;
const disallowedText = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;

function fileRef(ref: TextFileRef): TextFileRef {
  if (!ref || !id.test(ref.fileId) || !id.test(ref.revision)) return fail('INVALID_INPUT');
  return Object.freeze({ fileId: ref.fileId, revision: ref.revision });
}

function context(request: TextFileRequest) {
  const { ownerId, workspaceId, conversationId } = request.scope;
  const scope = Object.freeze({ ownerId, workspaceId, conversationId });
  if (Object.values(scope).some(value => typeof value !== 'string' || !value)) {
    return fail('INVALID_INPUT');
  }
  const { allow, signal } = request;
  return {
    key: digest(JSON.stringify([ownerId, workspaceId, conversationId])),
    check(operation: TextFileOperation, ref?: TextFileRef) {
      if (signal?.aborted) return fail('CANCELLED');
      let authorized = false;
      try { authorized = allow(scope, operation, ref) === true; } catch { /* deny */ }
      if (!authorized) return fail('DENIED');
    },
  };
}

type RevisionRow = {
  file_id: string; revision: string; parent_revision: string | null; name: string;
  origin: TextFileOrigin; state: 'present' | 'removed'; bytes: number | null;
  body_hash: string | null; created_at: string;
};
function metadata(row: RevisionRow): TextFileMetadata {
  return Object.freeze({
    fileId: row.file_id, revision: row.revision, parentRevision: row.parent_revision,
    name: row.name, origin: row.origin, state: row.state, bytes: row.bytes,
    sha256: row.body_hash, createdAt: row.created_at,
  });
}
async function privateDirectory(path: string) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const entry = await lstat(path);
  if (!entry.isDirectory() || entry.isSymbolicLink()) fail('UNAVAILABLE');
}
const publicError = (error: unknown): never => {
  if (error instanceof TextFileError) throw error;
  return fail('UNAVAILABLE');
};

type WorkspaceFileCodec = Readonly<{
  suffix: '.txt' | '.png' | '.pdf'; contentType: string; nameRule: RegExp;
  validate(bytes: Buffer): boolean;
}>;
const textCodec: WorkspaceFileCodec = Object.freeze({
  suffix: '.txt', contentType: 'text/plain; charset=utf-8', nameRule,
  validate(bytes: Buffer) {
    try {
      return !disallowedText.test(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
    } catch { return false; }
  },
});

/**
 * Host-only lifecycle and revision store over native Mastra Workspace file bytes.
 * The root must be exclusive to this store and beneath trusted app-data ancestry.
 * Do not share it with code execution, an HTTP static root, or native generated tools.
 */
export function openScopedTextFiles(root: string, options: { maxBytes: number }) {
  return openScopedWorkspaceFileStore(root, options, textCodec);
}

/** Shared native byte lifecycle. Only pass a closed, host-owned codec and a separate trusted root. */
export async function openScopedWorkspaceFileStore(
  root: string, options: { maxBytes: number }, codec: WorkspaceFileCodec,
) {
  const { maxBytes } = options;
  if (!isAbsolute(root) || !Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    return fail('INVALID_INPUT');
  }
  const contentRoot = join(root, 'content');
  const db = await (async () => {
    try {
      await privateDirectory(root);
      await privateDirectory(contentRoot);
      return new DatabaseSync(join(root, 'file-revisions.sqlite'));
    } catch (error) { return publicError(error); }
  })();
  try {
    db.exec(`
      PRAGMA busy_timeout=2500;
      CREATE TABLE IF NOT EXISTS file_revisions (
        scope TEXT NOT NULL, file_id TEXT NOT NULL, revision TEXT NOT NULL,
        parent_revision TEXT, name TEXT NOT NULL,
        origin TEXT NOT NULL CHECK(origin IN ('upload','generated')),
        state TEXT NOT NULL CHECK(state IN ('present','removed')),
        bytes INTEGER, body_hash TEXT, created_at TEXT NOT NULL,
        PRIMARY KEY(scope, file_id, revision),
        UNIQUE(scope, file_id, parent_revision),
        CHECK(
          (state='present' AND bytes IS NOT NULL AND bytes>=0 AND body_hash IS NOT NULL)
          OR (state='removed' AND bytes IS NULL AND body_hash IS NULL)
        )
      ) STRICT;
      CREATE TABLE IF NOT EXISTS file_heads (
        scope TEXT NOT NULL, file_id TEXT NOT NULL, revision TEXT NOT NULL,
        PRIMARY KEY(scope, file_id)
      ) STRICT;
    `);
  } catch (error) { db.close(); return publicError(error); }

  const revision = db.prepare('SELECT * FROM file_revisions WHERE scope=? AND file_id=? AND revision=?');
  const heads = db.prepare(`
    SELECT r.* FROM file_heads h JOIN file_revisions r USING(scope,file_id,revision)
    WHERE h.scope=? AND r.state='present' ORDER BY r.created_at, r.file_id
  `);
  const head = db.prepare(`
    SELECT r.* FROM file_heads h JOIN file_revisions r USING(scope,file_id,revision)
    WHERE h.scope=? AND h.file_id=?
  `);
  const insert = db.prepare(`
    INSERT INTO file_revisions
    (scope,file_id,revision,parent_revision,name,origin,state,bytes,body_hash,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `);
  const addHead = db.prepare('INSERT INTO file_heads (scope,file_id,revision) VALUES (?,?,?)');
  const setHead = db.prepare('UPDATE file_heads SET revision=? WHERE scope=? AND file_id=? AND revision=?');

  const workspace = async (key: string) => {
    const basePath = join(contentRoot, key);
    await privateDirectory(contentRoot);
    await privateDirectory(basePath);
    const native = new Workspace({ filesystem: new LocalFilesystem({ basePath, contained: true }) });
    await native.init();
    return native;
  };
  const bodyName = (ref: TextFileRef) => `${ref.fileId}-${ref.revision}${codec.suffix}`;
  const rowAtHead = (key: string, fileId: string) => head.get(key, fileId) as RevisionRow | undefined;
  const requireExpected = (key: string, expected: TextFileRef): RevisionRow => {
    const current = rowAtHead(key, expected.fileId);
    if (!current) return fail('NOT_FOUND');
    if (current.revision !== expected.revision || current.state !== 'present') return fail('CONFLICT');
    return current;
  };
  function commit(key: string, row: RevisionRow, authorize: () => void) {
    db.exec('BEGIN IMMEDIATE');
    try {
      authorize();
      if (row.parent_revision !== null) {
        requireExpected(key, { fileId: row.file_id, revision: row.parent_revision });
      }
      insert.run(key, row.file_id, row.revision, row.parent_revision, row.name, row.origin,
        row.state, row.bytes, row.body_hash, row.created_at);
      if (row.parent_revision === null) addHead.run(key, row.file_id, row.revision);
      else if (setHead.run(row.revision, key, row.file_id, row.parent_revision).changes !== 1) {
        fail('CONFLICT');
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function checkedName(name: string) {
    if (typeof name !== 'string') return fail('INVALID_INPUT');
    const normalized = name.normalize('NFC').trim();
    if (!codec.nameRule.test(normalized) || Buffer.byteLength(normalized) > 180 ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\s*(?:\.|$)/iu.test(normalized)) {
      return fail('UNSUPPORTED_TEXT');
    }
    return normalized;
  }
  function checkedBytes(input: Uint8Array) {
    if (!(input instanceof Uint8Array)) return fail('INVALID_INPUT');
    if (input.byteLength > maxBytes) return fail('FILE_TOO_LARGE');
    const bytes = Buffer.from(input);
    if (!codec.validate(bytes)) return fail('UNSUPPORTED_TEXT');
    return bytes;
  }
  async function write(
    ctx: ReturnType<typeof context>, authorize: () => void, name: string, origin: TextFileOrigin,
    input: Uint8Array, expected?: TextFileRef,
  ) {
    const bytes = checkedBytes(input);
    const ref = { fileId: expected?.fileId ?? randomUUID(), revision: randomUUID() };
    const row: RevisionRow = {
      file_id: ref.fileId, revision: ref.revision, parent_revision: expected?.revision ?? null,
      name, origin, state: 'present', bytes: bytes.byteLength, body_hash: digest(bytes),
      created_at: new Date().toISOString(),
    };
    const native = await workspace(ctx.key);
    try {
      authorize();
      try {
        await native.filesystem.writeFile(bodyName(ref), bytes, { overwrite: false, recursive: false });
        commit(ctx.key, row, authorize);
      } catch (error) {
        // Content is staged before the durable catalogue commit. Unpublished blobs are
        // unreachable through this facade. Keep ambiguous I/O/commit failures for offline GC.
        if (error instanceof TextFileError && ['DENIED','CANCELLED','CONFLICT','NOT_FOUND'].includes(error.code)) {
          await native.filesystem.deleteFile(bodyName(ref)).catch(() => {});
        }
        throw error;
      }
      return metadata(row);
    } finally { await native.destroy().catch(() => {}); }
  }

  return Object.freeze({
    async create(request: TextFileRequest, input: { name: string; bytes: Uint8Array; origin: TextFileOrigin }) {
      try {
        const ctx = context(request);
        if (input.origin !== 'upload' && input.origin !== 'generated') return fail('INVALID_INPUT');
        const origin = input.origin;
        const authorize = () => ctx.check(origin === 'upload' ? 'upload' : 'generate');
        authorize();
        return await write(ctx, authorize, checkedName(input.name), origin, input.bytes);
      } catch (error) { return publicError(error); }
    },
    list(request: TextFileRequest): TextFileMetadata[] {
      try {
        const ctx = context(request);
        ctx.check('list');
        return (heads.all(ctx.key) as RevisionRow[]).filter(row => {
          try { ctx.check('read', fileRef({ fileId: row.file_id, revision: row.revision })); return true; }
          catch (error) {
            if (error instanceof TextFileError && error.code === 'DENIED') return false;
            throw error;
          }
        }).map(metadata);
      } catch (error) { return publicError(error); }
    },
    async edit(request: TextFileRequest, expected: TextFileRef, input: Uint8Array) {
      try {
        const ctx = context(request);
        const ref = fileRef(expected);
        const authorize = () => ctx.check('edit', ref);
        authorize();
        const current = requireExpected(ctx.key, ref);
        return await write(ctx, authorize, current.name, current.origin, input, ref);
      } catch (error) { return publicError(error); }
    },
    remove(request: TextFileRequest, expected: TextFileRef) {
      try {
        const ctx = context(request);
        const ref = fileRef(expected);
        const authorize = () => ctx.check('remove', ref);
        authorize();
        const current = requireExpected(ctx.key, ref);
        const tombstone: RevisionRow = {
          ...current, revision: randomUUID(), parent_revision: ref.revision, state: 'removed',
          bytes: null, body_hash: null, created_at: new Date().toISOString(),
        };
        commit(ctx.key, tombstone, authorize);
        return metadata(tombstone);
      } catch (error) { return publicError(error); }
    },
    async download(request: TextFileRequest, requested: TextFileRef, access: 'current' | 'history') {
      try {
        const ctx = context(request);
        const ref = fileRef(requested);
        if (access !== 'current' && access !== 'history') return fail('INVALID_INPUT');
        const authorize = () => ctx.check(access === 'current' ? 'read' : 'read-history', ref);
        const lookup = () => {
          authorize();
          const row = access === 'current'
            ? requireExpected(ctx.key, ref)
            : revision.get(ctx.key, ref.fileId, ref.revision) as RevisionRow | undefined;
          if (!row || row.state !== 'present') return fail('NOT_FOUND');
          return row;
        };
        const row = lookup();
        const native = await workspace(ctx.key);
        let bytes: string | Buffer;
        try {
          lookup();
          bytes = await native.filesystem.readFile(bodyName(ref));
        } finally { await native.destroy().catch(() => {}); }
        lookup(); // Recheck after asynchronous read and cleanup, before returning bytes.
        if (!Buffer.isBuffer(bytes) || bytes.byteLength !== row.bytes || digest(bytes) !== row.body_hash) {
          return fail('UNAVAILABLE');
        }
        const encoded = encodeURIComponent(row.name).replace(/['()*]/gu,
          char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
        return {
          metadata: metadata(row), bytes,
          headers: Object.freeze({
            'Content-Type': codec.contentType,
            'Content-Disposition': `attachment; filename*=UTF-8''${encoded}`,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, no-store',
          }),
        };
      } catch (error) { return publicError(error); }
    },
    describeHistorical(request: TextFileRequest, requested: TextFileRef) {
      try {
        const ctx=context(request);
        const ref=fileRef(requested);
        ctx.check('read-history',ref);
        const row=revision.get(ctx.key,ref.fileId,ref.revision) as RevisionRow|undefined;
        if(!row||row.state!=='present')return fail('NOT_FOUND');
        ctx.check('read-history',ref);
        return metadata(row);
      } catch(error){return publicError(error);}
    },
    close() { db.close(); },
  });
}
