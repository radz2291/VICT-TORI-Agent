import { mount } from 'svelte';
import '@victframework/ui-svelte/styles.css';
import '@victframework/ui-svelte/catalog.css';
import '@victframework/ui-ai-svelte/styles.css';
import './forest.css';
import Workspace from './Workspace.svelte';
import type { WorkspacePort } from './port';
import { createHttpWorkspacePort } from './http-port';
declare global { interface Window { toriWorkspacePort?: WorkspacePort } }
export function mountTori(target: Element, port?: WorkspacePort) {
  return mount(Workspace, { target, props: { port } });
}
const target = document.getElementById('app');
if (target) mountTori(target, window.toriWorkspacePort ?? createHttpWorkspacePort());
