import {
  sceneReviewActions, sceneReviewArtifactActions,
  type SceneReviewActionResult, type SceneReviewBundle, type SceneReviewIntent,
  type SceneReviewReleaseIdentity,
} from './scene-review-port.ts';

import {extensionSurfaceEndpoint,parseExtensionActivation,sameExtensionActivation,type WorkspaceExtensionSurface} from '../../../src/extensions/ui-contract.ts';
const draftStates = new Set(['ready', 'admitting', 'running', 'stopping', 'settling', 'completed', 'cancelled', 'failed', 'interrupted', 'unavailable']);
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
      document.plan.documentId !== 'tori.scene-review.run' || document.plan.revision !== '2' ||
      document.plan.sourceDigest !== release.uiSourceDigest || !record(document.localState) ||
      !Array.isArray(document.plan.structure) || !Array.isArray(document.plan.diagnostics) ||
      !document.plan.diagnostics.every(row => record(row) && typeof row.severity === 'string') ||
      !Array.isArray(document.plan.extensions) ||
      !document.plan.extensions.every(row => record(row) && text(row.extensionId) && text(row.revision))) return;

  const run = projection.run;
  if (projection.submittedNote !== undefined && (!text(projection.submittedNote) || run === undefined)) return;
  if (run !== undefined && (!record(run) || !text(run.id) || !text(run.state) || !runStates.has(run.state))) return;
  const question = projection.question;
  if (question !== undefined) {
    if (!record(question) || !record(run) || run.state !== 'waiting' || !text(question.id) ||
        !Number.isSafeInteger(question.revision) || Number(question.revision) < 1 ||
        !text(question.title) || !text(question.expiresAt) || !Array.isArray(question.options) ||
        !question.options.length || !question.options.every(row => record(row) && text(row.id) && text(row.label)) ||
        new Set(question.options.map(row => row.id)).size !== question.options.length) return;
  }
  const reference = projection.artifact;
  if (reference !== undefined && (!record(reference) || !text(reference.id) || !text(reference.title) ||
      !Number.isSafeInteger(reference.revision) || Number(reference.revision) < 1)) return;
  const brief = value.artifactDocument;
  if (brief !== undefined) {
    if (!record(brief) || !releaseIdentity(brief.release) ||
        brief.release.applicationVersion !== release.applicationVersion ||
        brief.release.selectionOccurrence !== release.selectionOccurrence ||
        brief.release.uiSourceDigest === release.uiSourceDigest ||
        !record(brief.plan) || brief.plan.schema !== 'vict.ui-render-plan@1' ||
        brief.plan.documentId !== 'tori.scene-review.brief' || brief.plan.revision !== '1' ||
        brief.plan.sourceDigest !== brief.release.uiSourceDigest || !record(brief.localState) ||
        !Array.isArray(brief.plan.structure) || !Array.isArray(brief.plan.diagnostics) ||
        !brief.plan.diagnostics.every(row => record(row) && typeof row.severity === 'string') ||
        !Array.isArray(brief.plan.extensions) ||
        !brief.plan.extensions.every(row => record(row) && text(row.extensionId) && text(row.revision))) return;
  }
  const draft = projection.draft;
  if (draft !== undefined) {
    if (!record(draft) || !text(draft.originRunId) || !text(draft.status) || !draftStates.has(draft.status) ||
        typeof draft.canStart !== 'boolean' || typeof draft.canStop !== 'boolean' ||
        (draft.requestId !== undefined && !text(draft.requestId)) ||
        (draft.turnId !== undefined && !text(draft.turnId)) ||
        (draft.canStop && (draft.status !== 'running' || !text(draft.turnId) || question !== undefined)) ||
        (draft.artifact !== undefined && (!record(draft.artifact) || !text(draft.artifact.artifactId) ||
          !Number.isSafeInteger(draft.artifact.revision) || Number(draft.artifact.revision) < 1))) return;
  }
  return value as unknown as SceneReviewBundle;
}

export function createSceneReviewHttpPort(sessionId: string,surface:WorkspaceExtensionSurface) {
  const endpoint=extensionSurfaceEndpoint(surface);
  async function read(signal: AbortSignal): Promise<SceneReviewBundle | undefined> {
    const response = await fetch(endpoint, {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return;
    const body:unknown=await response.json();
    if(!record(body)||!sameExtensionActivation(surface.activation,parseExtensionActivation(body.activation)))return;
    return parseSceneReviewBundle(body, sessionId);
  }

  async function dispatch(
    release: SceneReviewReleaseIdentity,
    intent: SceneReviewIntent,
    signal: AbortSignal,
  ): Promise<SceneReviewActionResult> {
    if (intent.input.sessionId !== sessionId ||
        ![...Object.values(sceneReviewActions), ...Object.values(sceneReviewArtifactActions)]
          .some(actionId => actionId === intent.actionId)) {
      return { ok: false, code: 'SCENE_REVIEW_UNAVAILABLE' };
    }

    const response = await fetch(endpoint, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({activation:surface.activation,command:{release,intent}}),
    });
    const body: unknown = await response.json();
    if (response.ok && record(body) && body.ok === true) {
      if (intent.actionId !== sceneReviewArtifactActions.observe) return { ok: true };
      if (typeof body.enabled === 'boolean' && Number.isSafeInteger(body.cursor) && Number(body.cursor) >= 0) {
        return { ok: true, enabled: body.enabled, cursor: Number(body.cursor) };
      }
      return { ok: false, code: 'SCENE_REVIEW_UNCONFIRMED' };
    }
    const code = record(body) && body.ok === false && text(body.code) && /^[A-Z][A-Z0-9_]{0,63}$/.test(body.code)
      ? body.code
      : 'SCENE_REVIEW_REFUSED';
    return { ok: false, code };
  }

  return { read, dispatch };
}
