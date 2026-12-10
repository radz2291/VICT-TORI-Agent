/** Trusted app composition root. The selected package projection still gates every mount and request. */
import SceneReviewConnection from './scene-review/browser/SceneReviewConnection.svelte';
import BuilderCandidateReview from './builder/browser/BuilderCandidateReview.svelte';
export const trustedWorkspaceRenderers=Object.freeze({'tori.scene-review.workspace':SceneReviewConnection,'tori.builder.workspace':BuilderCandidateReview});
