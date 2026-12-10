import type { UiLocalStateDecl, UiRenderPlan } from '@victframework/ui';

export interface SceneReviewReleaseIdentity {
  readonly applicationVersion: string;
  readonly selectionOccurrence: string;
  readonly uiSourceDigest: string;
}

export interface SceneReviewDocument {
  readonly release: SceneReviewReleaseIdentity;
  readonly plan: UiRenderPlan;
  readonly localState: Readonly<Record<string, UiLocalStateDecl>>;
}

export interface SceneReviewBundle {
  readonly release: SceneReviewReleaseIdentity;
  readonly document: SceneReviewDocument;
  readonly projection: SceneReviewProjection;
}

/**
 * Browser boundary only. The authenticated host owns actor, workspace, selected release,
 * run admission, question validation, projected affordances and persistence.
 */
export const sceneReviewActions = {
  start: 'tori.scene-review.start',
  answer: 'tori.scene-review.answer',
  stop: 'tori.scene-review.stop',
} as const;

export type SceneReviewRunState = 'waiting' | 'completed' | 'cancelled' | 'failed' | 'running' | 'expired' | 'unavailable';

export interface SceneReviewQuestion {
  readonly id: string;
  readonly revision: number;
  readonly title: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
  readonly expiresAt: string;
}

export interface SceneReviewProjection {
  readonly sessionId: string;
  readonly run?: { readonly id: string; readonly state: SceneReviewRunState };
  readonly question?: SceneReviewQuestion;
  readonly canStart: boolean;
  readonly canStop: boolean;
}

type ActionInput = { readonly requestId: string; readonly sessionId: string };
export type SceneReviewIntent =
  | { readonly actionId: typeof sceneReviewActions.start; readonly input: ActionInput & { readonly note: string } }
  | { readonly actionId: typeof sceneReviewActions.answer; readonly input: ActionInput & { readonly questionId: string; readonly questionRevision: number; readonly optionId: string } }
  | { readonly actionId: typeof sceneReviewActions.stop; readonly input: ActionInput & { readonly runId: string } };

export type SceneReviewActionResult = { readonly ok: true } | { readonly ok: false; readonly code: string };

export interface SceneReviewPort {
  readonly dispatch: (intent: SceneReviewIntent) => Promise<SceneReviewActionResult>;
}
