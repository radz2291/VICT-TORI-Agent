import type { ScopedFileSearchHit } from '../host/scoped-file-search';
import type { TextFileMetadata, TextFileRef } from '../host/scoped-text-files';

export type { TextFileMetadata, TextFileRef, ScopedFileSearchHit };
export type FilesFailure = 'conflict' | 'disconnected' | 'unavailable' | 'invalid-text' | 'too-large';
export class ConversationFilesError extends Error {
  readonly kind: FilesFailure;
  constructor(kind: FilesFailure) {
    super(kind);
    this.name = 'ConversationFilesError';
    this.kind = kind;
  }
}

export interface ConversationFilesPort {
  search?(sessionId:string,query:string,signal?:AbortSignal):Promise<readonly ScopedFileSearchHit[]>;
  list(sessionId: string, signal?: AbortSignal): Promise<readonly TextFileMetadata[]>;
  upload(sessionId: string, name: string, text: string, signal?: AbortSignal): Promise<TextFileMetadata>;
  readText(sessionId: string, ref: TextFileRef, signal?: AbortSignal): Promise<string>;
  edit(sessionId: string, ref: TextFileRef, text: string, signal?: AbortSignal): Promise<TextFileMetadata>;
  remove(sessionId: string, ref: TextFileRef, signal?: AbortSignal): Promise<TextFileMetadata>;
}
const endpoint = '/api/environment/files';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
const unavailable = () => new ConversationFilesError('unavailable');

export function conversationFileDownloadUrl(sessionId: string, ref: TextFileRef) {
  if (!sessionId || !isId(ref.fileId) || !isId(ref.revision)) throw unavailable();
  return endpoint + '/download?' + new URLSearchParams({
    sessionId, fileId: ref.fileId, revision: ref.revision,
  }).toString();
}

export function decodeUtf8File(input: ArrayBuffer): string {
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text)) throw Error();
    return text;
  } catch {
    throw new ConversationFilesError('invalid-text');
  }
}

function decode(row: unknown, state: TextFileMetadata['state']): TextFileMetadata {
  if (!object(row) || !isId(row.fileId) || !isId(row.revision) ||
      (row.parentRevision !== null && !isId(row.parentRevision)) ||
      typeof row.name !== 'string' || !row.name || /[\/\\\p{Cc}]/u.test(row.name) ||
      (row.origin !== 'upload' && row.origin !== 'generated') || row.state !== state ||
      typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt)) ||
      (state === 'present'
        ? typeof row.bytes !== 'number' || !Number.isSafeInteger(row.bytes) || row.bytes < 0 ||
          typeof row.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(row.sha256)
        : row.bytes !== null || row.sha256 !== null)) throw unavailable();
  return {
    fileId: row.fileId, revision: row.revision, parentRevision: row.parentRevision, name: row.name,
    origin: row.origin, state, bytes: row.bytes as number | null, sha256: row.sha256 as string | null,
    createdAt: row.createdAt,
  };
}

export function createConversationFilesPort(onDisconnect: () => void): ConversationFilesPort {
  async function request(url: string, signal?: AbortSignal, body?: Record<string, unknown>) {
    const response = await fetch(url, {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    if (response.status === 401) {
      onDisconnect();
      throw new ConversationFilesError('disconnected');
    }
    if (response.status === 409) throw new ConversationFilesError('conflict');
    if (response.status === 413) throw new ConversationFilesError('too-large');
    if (response.status === 415 || response.status === 422) throw new ConversationFilesError('invalid-text');
    if (!response.ok) {
      const failure: unknown = await response.json().catch(() => undefined);
      if (object(failure) && failure.code === 'UNSUPPORTED_TEXT') throw new ConversationFilesError('invalid-text');
      if (object(failure) && failure.code === 'FILE_TOO_LARGE') throw new ConversationFilesError('too-large');
      throw unavailable();
    }
    return response;
  }
  async function mutate(
    body: { operation: 'upload' | 'edit' | 'remove'; sessionId: string; fileId?: string; revision?: string; name?: string; text?: string },
    signal?: AbortSignal,
  ) {
    const response = await request(endpoint, signal, body);
    const value: unknown = await response.json();
    if (!object(value)) throw unavailable();
    const file = decode(value.file, body.operation === 'remove' ? 'removed' : 'present');
    if (body.operation === 'upload'
      ? file.origin !== 'upload' || file.parentRevision !== null
      : file.fileId !== body.fileId || file.parentRevision !== body.revision || file.revision === body.revision) throw unavailable();
    return file;
  }
  return {
    async search(sessionId, query, signal) {
      const response=await request(endpoint,signal,{sessionId,operation:'search',query});
      const result:unknown=await response.json();
      if(!object(result)||!Array.isArray(result.hits))throw unavailable();
      const hits=result.hits.map((hit:unknown):ScopedFileSearchHit=>{
        if(!object(hit)||!isId(hit.fileId)||!isId(hit.revision)||typeof hit.name!=='string'||
          !hit.name||/[\/\\\p{Cc}]/u.test(hit.name)||
          (hit.excerpt===undefined)!==(hit.line===undefined)||
          (hit.excerpt!==undefined&&(typeof hit.excerpt!=='string'||Array.from(hit.excerpt).length>242||
            typeof hit.line!=='number'||!Number.isSafeInteger(hit.line)||hit.line<1)))throw unavailable();
        return {fileId:hit.fileId,revision:hit.revision,name:hit.name,
          ...(typeof hit.excerpt==='string'&&typeof hit.line==='number'?{excerpt:hit.excerpt,line:hit.line}:{})};
      });
      if(new Set(hits.map(hit=>hit.fileId)).size!==hits.length)throw unavailable();
      return hits;
    },
    async list(sessionId, signal) {
      const response = await request(endpoint + '?' + new URLSearchParams({ sessionId }), signal);
      const value: unknown = await response.json();
      if (!object(value) || !Array.isArray(value.files)) throw unavailable();
      const files = value.files.map(row => decode(row, 'present'));
      if (new Set(files.map(file => file.fileId)).size !== files.length) throw unavailable();
      return files;
    },
    upload: (sessionId, name, text, signal) => mutate({ sessionId, operation: 'upload', name, text }, signal),
    async readText(sessionId, ref, signal) {
      const response = await request(conversationFileDownloadUrl(sessionId, ref), signal);
      if (!/^text\/plain(?:\s*;|\s*$)/iu.test(response.headers.get('Content-Type') ?? '') ||
          !/^attachment(?:\s*;|\s*$)/iu.test(response.headers.get('Content-Disposition') ?? '') ||
          response.headers.get('X-Content-Type-Options')?.toLowerCase() !== 'nosniff') throw unavailable();
      return decodeUtf8File(await response.arrayBuffer());
    },
    edit: (sessionId, { fileId, revision }, text, signal) =>
      mutate({ sessionId, operation: 'edit', fileId, revision, text }, signal),
    remove: (sessionId, { fileId, revision }, signal) =>
      mutate({ sessionId, operation: 'remove', fileId, revision }, signal),
  };
}
