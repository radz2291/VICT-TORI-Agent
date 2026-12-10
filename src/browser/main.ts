import { mount } from 'svelte';
import '@victframework/ui-svelte/styles.css';
import '@victframework/ui-svelte/catalog.css';
import '@victframework/ui-ai-svelte/styles.css';
import './forest.css';
import Workspace from './Workspace.svelte';
import ToriSceneReviewHost from './ToriSceneReviewHost.svelte';
import type { WorkspacePort } from './port';
import { createHttpWorkspacePort } from './http-port';
declare global { interface Window { toriWorkspacePort?: WorkspacePort } }
export function mountTori(target: Element, port?: WorkspacePort) {
  return mount(Workspace, { target, props: { port } });
}
const target = document.getElementById('app');
if (target) {
  const override = window.toriWorkspacePort;
  const port = override ?? createHttpWorkspacePort();
  // Only the isolated host may opt in. A hash or a custom port is not authority.
  if (!override && document.documentElement.hasAttribute('data-tori-scene-review')) {
    mount(ToriSceneReviewHost, { target, props: { port } });
  } else {
    mountTori(target, port);
  }
}
