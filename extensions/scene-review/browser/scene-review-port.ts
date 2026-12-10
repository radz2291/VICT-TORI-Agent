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
  readonly artifactDocument?: SceneReviewDocument;
  readonly projection: SceneReviewProjection;
}

/**
 * Browser boundary only. The authenticated host owns actor, workspace, selected release,
 * run admission, question validation, projected affordances and persistence.
 */
export const sceneReviewActions = {
  start: 'tori.scene-review.start',
  answer: 'tori.scene-review.answer',
  draftStart: 'tori.scene-review.draft.start',
  draftStop: 'tori.scene-review.draft.stop',
} as const;

export const sceneReviewArtifactActions = {
  save: 'tori.scene-review.artifact.save',
  observe: 'tori.scene-review.artifact.observe',
} as const;

export interface SceneReviewArtifactReference {
  readonly id: string;
  readonly title: string;
  readonly revision: number;
}

export type SceneReviewRunState = 'waiting' | 'completed' | 'cancelled' | 'failed' | 'running' | 'expired' | 'unavailable';

export interface SceneReviewQuestion {
  readonly id: string;
  readonly revision: number;
  readonly title: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
  readonly expiresAt: string;
}

export interface SceneReviewDraftProjection {
  readonly originRunId: string;
  readonly canStart: boolean;
  readonly canStop: boolean;
  readonly requestId?: string;
  readonly turnId?: string;
  readonly status:
    'ready' | 'admitting' | 'running' | 'stopping' | 'settling' | 'completed' |
    'cancelled' | 'failed' | 'interrupted' | 'unavailable';
  readonly artifact?: { readonly artifactId: string; readonly revision: number };
}

export interface SceneReviewProjection {
  readonly sessionId: string;
  readonly submittedNote?: string;
  readonly run?: { readonly id: string; readonly state: SceneReviewRunState };
  readonly question?: SceneReviewQuestion;
  readonly canStart: boolean;
  readonly canStop: boolean;
  readonly draft?: SceneReviewDraftProjection;
  readonly artifact?: SceneReviewArtifactReference;
}

type ActionInput = { readonly requestId: string; readonly sessionId: string };
export type SceneReviewIntent =
  | { readonly actionId: typeof sceneReviewActions.start; readonly input: ActionInput & { readonly note: string } }
  | { readonly actionId: typeof sceneReviewActions.answer; readonly input: ActionInput & { readonly questionId: string; readonly questionRevision: number; readonly optionId: string } }
  | { readonly actionId: typeof sceneReviewActions.draftStart; readonly input: ActionInput & { readonly originRunId: string } }
  | { readonly actionId: typeof sceneReviewActions.draftStop; readonly input: ActionInput & { readonly originRunId: string; readonly turnId: string } }
  | { readonly actionId: typeof sceneReviewArtifactActions.save; readonly input: ActionInput & { readonly artifactId: string; readonly baseRevision: number; readonly content: string } }
  | { readonly actionId: typeof sceneReviewArtifactActions.observe; readonly input: ActionInput & { readonly artifactId: string; readonly enabled: boolean } };

export type SceneReviewActionResult =
  | { readonly ok: true; readonly enabled?: boolean; readonly cursor?: number }
  | { readonly ok: false; readonly code: string };

export interface SceneReviewPort {
  readonly dispatch: (intent: SceneReviewIntent) => Promise<SceneReviewActionResult>;
}
