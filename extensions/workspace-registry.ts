/**
 * Reviewed, compile-time registration for the ordinary host.
 *
 * To make an outside-authored package available, review its native declaration,
 * exact manifest and bindings, then add a static import and its trusted
 * definition here. Do not use a filesystem scan, dynamic import, browser
 * input, or an agent response to select executable code.
 *
 * Registration only offers the package to the normal native extension operator.
 * The owner must still prepare and approve its exact versioned release in Settings.
 */
import type {TrustedWorkspaceExtension} from '../src/extensions/ui-contract.ts';
import {sceneReviewExtension} from './scene-review/server/extension.ts';

const reviewedExternalWorkspaceExtensions:readonly TrustedWorkspaceExtension[]=Object.freeze([]);
type SceneCardRoutes=NonNullable<Parameters<typeof sceneReviewExtension>[0]['chatRoutes']>;

export function standardWorkspaceExtensions(chatRoutes:SceneCardRoutes):readonly TrustedWorkspaceExtension[]{
  return Object.freeze([
    sceneReviewExtension({questionLifetimeMs:30*60*1000,chatRoutes}),
    ...reviewedExternalWorkspaceExtensions,
  ]);
}
