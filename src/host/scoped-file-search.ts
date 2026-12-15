import { Workspace } from '@mastra/core/workspace';
import {
  TextFileError, type TextFileMetadata, type TextFileRef, type TextFileRequest,
  type openScopedTextFiles,
} from './scoped-text-files.ts';

type Store = Pick<Awaited<ReturnType<typeof openScopedTextFiles>>, 'list' | 'download'>;
export type ScopedFileSearchHit = Readonly<TextFileRef & {
  name: string;
  excerpt?: string;
  line?: number;
}>;

export type FileSearchBudget = Readonly<{
  maxQueryBytes: number;
  maxDocuments: number;
  maxSourceBytes: number;
  maxExcerptCodePoints: number;
}>;
/** Local in-memory search cost policy, not a storage/file limit. No partial corpus is searched. */
export const localFileSearchBudget = Object.freeze({
  maxQueryBytes: 512,
  maxDocuments: 256,
  maxSourceBytes: 2 * 1024 * 1024,
  maxExcerptCodePoints: 240,
} satisfies FileSearchBudget);

const reject = (code: TextFileError['code']): never => { throw new TextFileError(code); };
const key = (file: TextFileRef) => file.fileId + ':' + file.revision;
const snapshot = (files: readonly TextFileMetadata[]) =>
  files.map(file => key(file)).sort();
function sameSnapshot(first: readonly string[], second: readonly string[]) {
  return first.length === second.length && first.every((ref, i) => ref === second[i]);
}

function toHit(
  revision: TextFileMetadata, result: { content: string; lineRange?: { start: number; end: number } },
  query: string, maxExcerptCodePoints: number,
): ScopedFileSearchHit {
  const hit = { fileId: revision.fileId, revision: revision.revision, name: revision.name };
  const range = result.lineRange;
  if (!range || !Number.isSafeInteger(range.start) || range.start < 1) return Object.freeze(hit);
  const line = result.content.split(/\r\n|[\n\r]/u)[range.start - 1];
  if (!line) return Object.freeze(hit);
  // Native BM25 decides what matches. This only places a short display excerpt
  // around a visible term on the first native matching line.
  const points = Array.from(line);
  const normalizedLine = line.toLowerCase();
  const terms = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const positions = terms.map(term => normalizedLine.indexOf(term)).filter(index => index >= 0);
  const position = positions.length ? Math.min(...positions) : 0;
  const near = Array.from(line.slice(0, position)).length;
  const first = Math.max(0, near - Math.floor(maxExcerptCodePoints / 3));
  const content = points.slice(first, first + maxExcerptCodePoints).join('');
  return Object.freeze({
    ...hit,
    line: range.start,
    excerpt: (first > 0 ? '…' : '') + content + (first + maxExcerptCodePoints < points.length ? '…' : ''),
  });
}

/**
 * One owner-scoped, request-local index using exact installed Mastra Workspace
 * BM25. No filesystem sweep, persistent index/cache, vectors, embeddings or
 * model use. The returned synchronous fence is for the HTTP boundary's last
 * check after it revalidates the selected session and immediately before send.
 */
export async function searchCurrentScopedFiles(
  store: Store, request: TextFileRequest, rawQuery: string,
  budget: FileSearchBudget = localFileSearchBudget,
): Promise<Readonly<{ hits: readonly ScopedFileSearchHit[]; stillCurrent(): boolean }>> {
  if (!Object.values(budget).every(n => Number.isSafeInteger(n) && n > 0)) return reject('INVALID_INPUT');
  if (typeof rawQuery !== 'string' || /[\p{Cc}\uD800-\uDFFF]/u.test(rawQuery)) return reject('INVALID_INPUT');
  if (Buffer.byteLength(rawQuery, 'utf8') > budget.maxQueryBytes) return reject('FILE_TOO_LARGE');
  const query = rawQuery.trim();
  if (!/[\p{L}\p{N}]/u.test(query)) return reject('INVALID_INPUT');
  const requireActive = () => {
    if (request.signal?.aborted) return reject('CANCELLED');
    if (request.allow(request.scope, 'list') !== true) return reject('DENIED');
  };
  requireActive();
  const originals = store.list(request);
  if (originals.length > budget.maxDocuments) return reject('FILE_TOO_LARGE');
  const totalBytes = originals.reduce((n, file) => n + (file.bytes ?? Infinity), 0);
  if (totalBytes > budget.maxSourceBytes) return reject('FILE_TOO_LARGE');
  const originalKeys = snapshot(originals);
  const stillCurrent = () => {
    try {
      requireActive();
      return sameSnapshot(originalKeys, snapshot(store.list(request)));
    } catch { return false; }
  };
  const native = new Workspace({ bm25: true, filesystem: () => reject('UNAVAILABLE') });
  let hits: readonly ScopedFileSearchHit[] = [];
  try {
    await native.init();
    if (!native.canBM25 || native.canVector) return reject('UNAVAILABLE');
    const byKey = new Map(originals.map(file => [key(file), file]));
    for (const file of originals) {
      requireActive();
      const exact = await store.download(request, file, 'current');
      requireActive();
      if (exact.metadata.fileId !== file.fileId || exact.metadata.revision !== file.revision ||
          exact.bytes.byteLength !== file.bytes) return reject('CONFLICT');
      const body = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(exact.bytes);
      await native.index(key(file), body, { type: 'text' });
    }
    requireActive();
    if (originals.length) {
      const found = await native.search(query, { mode: 'bm25', topK: originals.length });
      hits = Object.freeze(found.map(row => {
        const source = byKey.get(row.id);
        if (!source) return reject('UNAVAILABLE');
        return toHit(source, row, query, budget.maxExcerptCodePoints);
      }));
    }
  } catch (error) {
    if (error instanceof TextFileError) throw error;
    return reject('UNAVAILABLE');
  } finally {
    // Exact native Workspace provider clears BM25 state in destroy().
    await native.destroy().catch(() => undefined);
  }
  requireActive();
  if (!stillCurrent()) return reject('CONFLICT');
  return Object.freeze({ hits, stillCurrent });
}
