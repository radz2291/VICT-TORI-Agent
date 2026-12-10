<script lang="ts">
  import { DocumentHost, VitApp, type ActionResult } from '@victframework/ui-svelte';
  import { createComponentRegistry } from '@victframework/application/renderer';
  import type { UiRenderInstruction } from '@victframework/ui';
  import {
    extensionSurfaceEndpoint, parseExtensionActivation, sameExtensionActivation,
    type ExtensionUiDocument, type WorkspaceExtensionSurface, type NativeFormSurfaceView,
  } from '../extensions/ui-contract';

  let { surface }: { surface: WorkspaceExtensionSurface } = $props();
  let document = $state.raw<ExtensionUiDocument>();
  let form = $state.raw<NativeFormSurfaceView>();
  let active: AbortController | undefined;
  const emptyRegistry = createComponentRegistry('tori.native-form.stock-only', '1');
  let issue = $state('');
  const passiveTags = new Set(['section', 'article', 'div', 'p', 'span', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'code', 'pre']);
  function passive(node: UiRenderInstruction): boolean {
    if (node.kind === 'text') return node.content.type === 'literal';
    return node.kind === 'element' && passiveTags.has(node.tag) && node.interactions.length === 0 &&
      !node.attributes.some(({ name }) => /^on/i.test(name)) && node.children.every(passive);
  }
  const unavailable = 'This extension view is unavailable. Reopen it to try again.';
  const deny = async () => ({ ok: false, code: 'READ_ONLY_EXTENSION_DOCUMENT' });
  const doNotNavigate = () => {};

  async function submit(actionId: string, input: unknown): Promise<ActionResult> {
    const control = active;
    const selected = surface;
    if (!control || control.signal.aborted) return {ok:false,code:'DATA_UNAUTHORIZED'};
    try {
      const response = await fetch(extensionSurfaceEndpoint(selected), {
        method:'POST', signal:control.signal, cache:'no-store', credentials:'same-origin', redirect:'error',
        headers:{Accept:'application/json','Content-Type':'application/json'},
        body:JSON.stringify({activation:selected.activation,command:{actionId,requestId:crypto.randomUUID(),input}}),
      });
      const result = await response.json() as {ok?:boolean;code?:string};
      if(response.ok&&result.ok===true)return {ok:true};
      if(response.status===422&&result.code==='CONTRACT_REJECTED')return {ok:false,code:'CONTRACT_REJECTED'};
    } catch { /* do not show a success when no receipt arrived */ }
    return {ok:false,code:'DATA_UNAUTHORIZED'};
  }

  $effect(() => {
    const selected = surface;
    const control = new AbortController();
    active = control;
    form = undefined;
    document = undefined;
    issue = '';
    void (async () => {
      try {
        const response = await fetch(extensionSurfaceEndpoint(selected), {
          signal: control.signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw Error('Document is unavailable');
        const body = await response.json() as {activation?: unknown; document?: ExtensionUiDocument; nativeForm?:NativeFormSurfaceView};
        if(!sameExtensionActivation(selected.activation,parseExtensionActivation(body.activation)))throw Error('Stale extension');
        if(body.nativeForm && !body.document){
          if(!control.signal.aborted)form=body.nativeForm;
          return;
        }
        const candidate = body?.document;
        const plan = candidate?.plan;
        if (!candidate || !plan || !sameExtensionActivation(selected.activation, parseExtensionActivation(body.activation)) ||
            !candidate.release?.selectionOccurrence?.endsWith(':' + String(selected.activation.selectionOccurrence)) ||
            !plan.sourceDigest || candidate.release.uiSourceDigest !== plan.sourceDigest ||
            plan.schema !== 'vict.ui-render-plan@1' || plan.diagnostics.some(row => row.severity === 'error') ||
            plan.extensions.length !== 0 || !plan.structure.length || !plan.structure.every(passive)) {
          throw Error('Document is not a current read-only contribution');
        }
        if (!control.signal.aborted) document = candidate;
      } catch {
        if (!control.signal.aborted) issue = unavailable;
      }
    })();
    return () => control.abort();
  });
</script>

{#if form}
  <VitApp plan={form.plan} path={form.path} registry={emptyRegistry} dispatch={submit} />
{:else if document}
  <DocumentHost plan={document.plan} localState={document.localState} dispatch={deny} navigate={doNotNavigate}
    as="section" ariaLabel={surface.title}/>
{:else if issue}
  <p role="status">{issue}</p>
{:else}
  <p role="status">Opening extension…</p>
{/if}
