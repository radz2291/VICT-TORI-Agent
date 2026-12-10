import {
  sceneReviewActions,
  type SceneReviewActionResult, type SceneReviewBundle, type SceneReviewIntent,
  type SceneReviewReleaseIdentity,
} from './scene-review-port.ts';

const endpoint = '/api/scene-review';
const runStates = new Set(['waiting', 'completed', 'cancelled', 'failed', 'running', 'expired', 'unavailable']);
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

function releaseIdentity(value: unknown): value is SceneReviewReleaseIdentity {
  return record(value) && text(value.applicationVersion) && text(value.selectionOccurrence) && text(value.uiSourceDigest);
}

/** Ignore malformed data or a response for a different active session. */
export function parseSceneReviewBundle(value: unknown, sessionId: string): SceneReviewBundle | undefined {
  if (!record(value) || !releaseIdentity(value.release) || !record(value.document) || !record(value.projection)) return;
  const { document, projection, release } = value;
  if (projection.sessionId !== sessionId || typeof projection.canStart !== 'boolean' ||
      typeof projection.canStop !== 'boolean' || !releaseIdentity(document.release) ||
      document.release.applicationVersion !== release.applicationVersion ||
      document.release.selectionOccurrence !== release.selectionOccurrence ||
      document.release.uiSourceDigest !== release.uiSourceDigest ||
      !record(document.plan) || document.plan.schema !== 'vict.ui-render-plan@1' ||
      document.plan.documentId !== 'tori.scene-review.run' || document.plan.revision !== '1' ||
      document.plan.sourceDigest !== release.uiSourceDigest || !record(document.localState) ||
      !Array.isArray(document.plan.structure) || !Array.isArray(document.plan.diagnostics) ||
      !document.plan.diagnostics.every(row => record(row) && typeof row.severity === 'string') ||
      !Array.isArray(document.plan.extensions) ||
      !document.plan.extensions.every(row => record(row) && text(row.extensionId) && text(row.revision))) return;

  const run = projection.run;
  if (run !== undefined && (!record(run) || !text(run.id) || !text(run.state) || !runStates.has(run.state))) return;
  const question = projection.question;
  if (question !== undefined) {
    if (!record(question) || !record(run) || run.state !== 'waiting' || !text(question.id) ||
        !Number.isSafeInteger(question.revision) || Number(question.revision) < 1 ||
        !text(question.title) || !text(question.expiresAt) || !Array.isArray(question.options) ||
        !question.options.length || !question.options.every(row => record(row) && text(row.id) && text(row.label)) ||
        new Set(question.options.map(row => row.id)).size !== question.options.length) return;
  }
  return value as unknown as SceneReviewBundle;
}

export function createSceneReviewHttpPort(sessionId: string) {
  async function read(signal: AbortSignal): Promise<SceneReviewBundle | undefined> {
    const response = await fetch(endpoint, {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return;
    return parseSceneReviewBundle(await response.json(), sessionId);
  }

  async function dispatch(
    release: SceneReviewReleaseIdentity,
    intent: SceneReviewIntent,
    signal: AbortSignal,
  ): Promise<SceneReviewActionResult> {
    // The first-question release only admits start and answer. Stop remains
    // unavailable until a real independently qualified runtime path exists.
    if (intent.input.sessionId !== sessionId ||
        (intent.actionId !== sceneReviewActions.start && intent.actionId !== sceneReviewActions.answer)) {
      return { ok: false, code: 'SCENE_REVIEW_UNAVAILABLE' };
    }

    const response = await fetch(endpoint, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ release, intent }),
    });
    const body: unknown = await response.json();
    if (response.ok && record(body) && body.ok === true) return { ok: true };
    const code = record(body) && body.ok === false && text(body.code) && /^[A-Z][A-Z0-9_]{0,63}$/.test(body.code)
      ? body.code
      : 'SCENE_REVIEW_REFUSED';
    return { ok: false, code };
  }

  return { read, dispatch };
}
