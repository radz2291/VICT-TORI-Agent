<script lang="ts">
  import { Button, DocumentHost, List, VitApp, type ActionResult } from '@victframework/ui-svelte';
  import { createComponentRegistry } from '@victframework/application/renderer';
  import type { UiRenderInstruction } from '@victframework/ui';
  import {
    extensionSurfaceEndpoint, parseExtensionActivation, sameExtensionActivation,
    type ExtensionUiDocument, type WorkspaceExtensionSurface, type NativeFormSurfaceView, type NativeFormProjection, type NativeFormResponse,
  } from '../extensions/ui-contract';

  let { surface }: { surface: WorkspaceExtensionSurface } = $props();
  let document = $state.raw<ExtensionUiDocument>();
  let form = $state.raw<NativeFormSurfaceView>();
  let active: AbortController | undefined;
  let projection = $state.raw<NativeFormProjection>();
  let cursorHistory = $state<string[]>([]);
  let loadingPage = $state(false);
  let pageSequence = 0;
  const groups = $derived.by(() => {
    const result = new Map<string, {title: string; secondary?: string}[]>();
    if (!projection) return [];
    const columns = projection.columns.filter(column => column.key !== projection?.groupBy);
    for (const row of projection.rows) {
      const group = projection.groupBy ? row.fields[projection.groupBy] ?? '' : '';
      const fields = columns.flatMap(({key,label}) => Object.hasOwn(row.fields,key) && row.fields[key]?.length
        ? [{label,value:row.fields[key]}] : []);
      const title = fields[0]?.value ?? group;
      const secondary = fields.slice(1).map(({label,value}) => label + ': ' + value).join(' · ');
      const items = result.get(group) ?? [];
      items.push({title,...(secondary ? {secondary} : {})});
      result.set(group,items);
    }
    return [...result.entries()];
  });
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

  async function readPage(selected: WorkspaceExtensionSurface, control: AbortController, history: string[]) {
    const cursor = history.at(-1);
    const sequence = ++pageSequence;
    loadingPage = true;
    try {
      const response = await fetch(extensionSurfaceEndpoint(selected, cursor === undefined ? '' : '?' + new URLSearchParams({cursor})), {
        signal: control.signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        headers: {Accept:'application/json'},
      });
      if(!response.ok)throw Error('Extension records are unavailable');
      const body = await response.json() as {activation?: unknown; projection?: NativeFormProjection};
      if(!sameExtensionActivation(selected.activation,parseExtensionActivation(body.activation)) || !body.projection)throw Error('Stale extension records');
      if(active === control && !control.signal.aborted && sequence === pageSequence){
        projection = body.projection;
        cursorHistory = history;
      }
    } catch {
      if(active === control && !control.signal.aborted && sequence === pageSequence){
        projection = undefined;
        issue = 'Extension records are unavailable. Reopen this view to try again.';
      }
    } finally {
      if(active === control && !control.signal.aborted && sequence === pageSequence)loadingPage = false;
    }
  }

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
      const result = await response.json() as NativeFormResponse;
      if(response.ok&&result.ok===true){
        if(active === control && !control.signal.aborted && projection)await readPage(selected,control,[]);
        return {ok:true};
      }
      if(response.status===422&&result.code==='CONTRACT_REJECTED')return {ok:false,code:'CONTRACT_REJECTED',fieldErrors:result.fieldErrors};
    } catch { /* do not show a success when no receipt arrived */ }
    return {ok:false,code:'DATA_UNAUTHORIZED'};
  }

  $effect(() => {
    const selected = surface;
    const control = new AbortController();
    active = control;
    form = undefined;
    document = undefined;
    projection = undefined;
    cursorHistory = [];
    loadingPage = false;
    issue = '';
    void (async () => {
      try {
        const response = await fetch(extensionSurfaceEndpoint(selected), {
          signal: control.signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw Error('Document is unavailable');
        const body = await response.json() as {activation?: unknown; document?: ExtensionUiDocument; nativeForm?:NativeFormSurfaceView; projection?:NativeFormProjection};
        if(!sameExtensionActivation(selected.activation,parseExtensionActivation(body.activation)))throw Error('Stale extension');
        if(body.nativeForm && !body.document){
          if(!control.signal.aborted){form=body.nativeForm;projection=body.projection;}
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
  {#if projection}
    <section aria-label="Saved records">
      <h2>Saved records</h2>
      {#if projection.summary?.length}
        <List items={projection.summary.map(({label,value})=>({title:label,secondary:value}))} />
      {/if}
      {#if groups.length}
        {#each groups as [group,items] (group)}
          {#if group}<h3>{group}</h3>{/if}
          <List {items} />
        {/each}
      {:else}
        <List items={[]} emptyMessage="No saved records yet." />
      {/if}
      {#if cursorHistory.length || projection.nextCursor !== null}
        <nav aria-label="Saved records pages">
          <Button label="Previous records" variant="secondary" disabled={loadingPage || !cursorHistory.length}
            onclick={() => {if(active)void readPage(surface,active,cursorHistory.slice(0,-1));}} />
          <Button label="Next records" variant="secondary" disabled={loadingPage || !projection.nextCursor}
            onclick={() => {if(active && projection?.nextCursor)void readPage(surface,active,[...cursorHistory,projection.nextCursor]);}} />
        </nav>
      {/if}
    </section>
  {:else if issue}
    <p role="status">{issue}</p>
  {/if}
{:else if document}
  <DocumentHost plan={document.plan} localState={document.localState} dispatch={deny} navigate={doNotNavigate}
    as="section" ariaLabel={surface.title}/>
{:else if issue}
  <p role="status">{issue}</p>
{:else}
  <p role="status">Opening extension…</p>
{/if}
