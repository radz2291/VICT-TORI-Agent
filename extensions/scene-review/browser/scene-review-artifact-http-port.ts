import {extensionSurfaceEndpoint,type WorkspaceExtensionSurface} from '../../../src/extensions/ui-contract.ts';

export interface SceneBrief {
  readonly id: string;
  readonly title: string;
  readonly type: 'tori.scene-brief';
  readonly revision: number;
  readonly headRevision: number;
  readonly parentRevision: number | null;
  readonly content: string;
  readonly sha256: string;
  readonly savedAt: string;
  readonly history: readonly { readonly revision: number; readonly savedAt: string }[];
  readonly observing: boolean;
  readonly observationCursor: number;
}

export type SceneBriefRead =
  | { readonly outcome: 'ready'; readonly artifact: SceneBrief }
  | { readonly outcome: 'denied' | 'unavailable' };

type BriefChange =
  | { readonly outcome: 'ready'; readonly cursor: number;
      readonly event?: { readonly artifactId: string; readonly revision: number; readonly eventId: string } }
  | { readonly outcome: 'denied' | 'unavailable' };

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
const nonNegative = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const string = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

export function parseSceneBrief(value: unknown, artifactId: string, revision?: number): SceneBrief | undefined {
  if (!object(value) || value.ok !== true || !object(value.artifact)) return;
  const brief = value.artifact;
  const history = brief.history;
  if (brief.id !== artifactId || brief.type !== 'tori.scene-brief' || !string(brief.title) ||
      !positive(brief.revision) || (revision !== undefined && brief.revision !== revision) ||
      !positive(brief.headRevision) || brief.headRevision < brief.revision ||
      (brief.parentRevision !== null && (!positive(brief.parentRevision) || brief.parentRevision >= brief.revision)) ||
      typeof brief.content !== 'string' || !string(brief.sha256) || !string(brief.savedAt) ||
      typeof brief.observing !== 'boolean' || !nonNegative(brief.observationCursor) ||
      !Array.isArray(history) || !history.every(item => object(item) && positive(item.revision) && string(item.savedAt)) ||
      new Set(history.map(item => item.revision)).size !== history.length ||
      !history.some(item => item.revision === brief.revision) || !history.some(item => item.revision === brief.headRevision)) return;
  return brief as unknown as SceneBrief;
}

function parseChange(value: unknown, id: string, cursor: number): BriefChange {
  if (!object(value) || value.ok !== true || !nonNegative(value.cursor) || value.cursor < cursor) return { outcome: 'unavailable' };
  if (value.event === undefined) return { outcome: 'ready', cursor: value.cursor };
  const event = value.event;
  if (!object(event) || event.artifactId !== id || !positive(event.revision) || !string(event.eventId)) return { outcome: 'unavailable' };
  return { outcome: 'ready', cursor: value.cursor, event: { artifactId: id, revision: event.revision, eventId: event.eventId } };
}

async function get(path: string, params: URLSearchParams, signal: AbortSignal) {
  return fetch(path + '?' + params.toString(), {
    credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    headers: { Accept: 'application/json' },
  });
}

const denied = (response: Response) => response.status === 401 || response.status === 403 || response.status === 404;

export async function readSceneBrief(surface:WorkspaceExtensionSurface,artifactId: string, signal: AbortSignal, revision?: number): Promise<SceneBriefRead> {
  const params = new URLSearchParams({ artifactId });
  if (revision !== undefined) params.set('revision', String(revision));
  try {
    const response = await get(extensionSurfaceEndpoint(surface,'/artifact'), params, signal);
    if (denied(response)) return { outcome: 'denied' };
    if (!response.ok) return { outcome: 'unavailable' };
    const artifact = parseSceneBrief(await response.json(), artifactId, revision);
    return artifact ? { outcome: 'ready', artifact } : { outcome: 'unavailable' };
  } catch { return { outcome: 'unavailable' }; }
}

export async function readSceneBriefChanges(surface:WorkspaceExtensionSurface,artifactId: string, cursor: number, signal: AbortSignal): Promise<BriefChange> {
  try {
    const response = await get(extensionSurfaceEndpoint(surface,'/artifact/changes'), new URLSearchParams({ artifactId, cursor: String(cursor) }), signal);
    if (denied(response)) return { outcome: 'denied' };
    if (!response.ok) return { outcome: 'unavailable' };
    return parseChange(await response.json(), artifactId, cursor);
  } catch { return { outcome: 'unavailable' }; }
}
