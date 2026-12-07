<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import SettingsNotice from './SettingsNotice.svelte';
  import { Dialog } from '@victframework/ui-svelte/catalog/dialog';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import KeyRound from '@lucide/svelte/icons/key-round';
  import Plug from '@lucide/svelte/icons/plug';
  import Plus from '@lucide/svelte/icons/plus';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import X from '@lucide/svelte/icons/x';
  import { tick, untrack } from 'svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import { Checkbox } from '@victframework/ui-svelte/catalog/checkbox';
  import type { ProviderConnectionAction, ProviderConnectionsPort, ProviderConnectionsView, Thinking, Capability } from './provider-connections-port';

  let { port, active = true }: {port: ProviderConnectionsPort; active?: boolean} = $props();
  let view = $state.raw<ProviderConnectionsView>();
  let available = $state<boolean>();
  let busy = $state(false);
  let detailHeading: HTMLHeadingElement | undefined = $state();
  let listRoot: HTMLUListElement | undefined = $state();
  let noticeKind = $state<'success'|'warning'>('success');
  let notice = $state('');
  let error = $state('');
  let addOpen = $state(false);
  let addDialogPortals: HTMLDivElement | undefined = $state();
  let addRouteId = $state('');
  let addLabel = $state('');
  let addModels = $state<string[]>([]);
  let addSecret: HTMLInputElement | undefined = $state();
  let replacementSecret: HTMLInputElement | undefined = $state();
  let selectedId = $state('');
  let editModels = $state<string[]>([]);
  let testModel = $state('');
  let defaultModel = $state('');
  let modeId = $state('');
  let thinking = $state<Thinking | ''>('');
  let tools = $state<Capability[]>([]);
  let confirmRemove = $state('');
  const manualRoutes=$derived(view?.routes.filter(route=>route.authorization!=='sign-in')??[]);
  const addRoute = $derived(manualRoutes.find(route => route.id === addRouteId));
  const connection = $derived(view?.connections.find(item => item.id === selectedId));
  const connectionRoute = $derived(view?.routes.find(route => route.id === connection?.routeId));
  const mode = $derived(view?.modes.find(item => item.id === modeId));
  const defaultModelSpec = $derived(connectionRoute?.models.find(model => model.id === defaultModel));
  const providerLabel = (routeId: string) => routeId==='openai-api'?'OpenAI API key':routeId;
  const key = (tool: Capability) => JSON.stringify([tool.capabilityId,tool.capabilityRevision]);

  function selectConnection(id: string, from = view) {
    const selected = from?.connections.find(item => item.id === id);
    if (replacementSecret) replacementSecret.value = '';
    selectedId = selected?.id ?? '';
    editModels = [...(selected?.modelIds ?? [])];
    testModel = selected?.modelIds.length === 1 ? selected.modelIds[0]! : '';
    const chosen = from?.defaultSelection?.connectionId === id ? from?.defaultSelection : undefined;
    defaultModel = chosen?.modelId ?? (selected?.modelIds.length === 1 ? selected.modelIds[0]! : '');
    modeId = chosen?.modeId ?? (from?.modes.length === 1 ? from.modes[0]!.id : '');
    thinking = chosen?.thinking ?? '';
    tools = [...(chosen?.tools ?? [])];
    confirmRemove = '';
  }

  async function openConnection(id:string) {
    selectConnection(id);
    error = '';
    await tick();
    detailHeading?.focus();
  }

  async function backToConnections() {
    const id=selectedId;
    selectConnection('');
    error = '';
    await tick();
    listRoot?.querySelector<HTMLElement>('[data-connection="'+CSS.escape(id)+'"]')?.focus();
  }

  async function load(showNotice = false) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const next = await port.read();
      view = next;
      available = !!next;
      if (next) selectConnection(selectedId, next);
      if (next && showNotice) { noticeKind = 'success'; notice = 'Connections refreshed.'; }
    } catch {
      error = 'Could not load provider settings.';
    } finally { busy = false; }
  }

  // Fetch with the Environment open. Close hides the controls and discards any
  // password input node; no secret is stored in a reactive text binding.
  $effect(() => {
    if (active) untrack(() => { void load(); });
  });

  async function mutate(action: ProviderConnectionAction) {
    if (!view || busy) return;
    const revision = view.revision;

    busy = true;
    notice = '';
    noticeKind = 'success';
    error = '';
    try {
      const result = await port.mutate(revision, action);
      view = result.view;

      selectConnection(selectedId, result.view);
      if (action.action === 'add') { addOpen = false; addLabel = ''; addRouteId = ''; addModels = []; }
      if (result.check && result.check !== 'passed') {
        noticeKind = 'warning';
      } else if (result.cleanup === 'pending') {
        noticeKind = 'warning';
      }
      notice = result.check ? ({
        passed: 'Connection test passed.',
        'invalid-credential': 'The provider rejected this credential.',
        unsupported: 'The selected model could not be verified.',
        unavailable: 'The provider could not be reached.',
      })[result.check] : {
        add: 'Connection added.',
        test: 'Connection test did not return a result.',
        'set-enabled': action.action==='set-enabled' && action.enabled ? 'Connection enabled.' : 'Connection disabled.',
        'set-models': 'Allowed models saved.',
        rotate: 'Credential replaced.',
        remove: result.cleanup==='pending' ? 'Connection removed. Credential cleanup is pending.' : 'Connection removed.',
        'set-default': 'Default model updated.',
      }[action.action];
    } catch {
      error = 'Could not update provider settings. Reload before trying again.';
    } finally { busy = false; }
  }

  async function signIn(){
    if(busy||!view?.canSignIn||!port.beginSignIn)return;
    busy=true;error='';
    try{window.location.assign(await port.beginSignIn());}
    catch{error='Could not start ChatGPT sign-in.';busy=false;}
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    const secret = addSecret?.value ?? '';
    if (addSecret) addSecret.value = '';
    if (!secret || !addLabel.trim() || !addRoute || !addModels.length ||
        !addModels.every(id => addRoute.models.some(model => model.id === id))) return;
    void mutate({action:'add',label:addLabel.trim(),routeId:addRoute.id,modelIds:addModels,secret});
  }

  function rotate(event: SubmitEvent) {
    event.preventDefault();
    const secret = replacementSecret?.value ?? '';
    if (replacementSecret) replacementSecret.value = '';
    if (secret && connection) void mutate({action:'rotate',connectionId:connection.id,secret});
  }

  function setDefault() {
    if (!connection?.enabled || !mode || !defaultModelSpec || !connection.modelIds.includes(defaultModel) ||
        (thinking && !defaultModelSpec.thinking?.includes(thinking)) ||
        !tools.every(tool => mode.capabilities.some(allowed => key(allowed) === key(tool)))) return;
    void mutate({action:'set-default',selection:{connectionId:connection.id,modelId:defaultModel,modeId:mode.id,
      tools,...(thinking ? {thinking} : {})}});
  }
</script>

{#if active && view}
  <section class="providers" aria-label="Provider connections">
    <SettingsNotice message={notice} kind={noticeKind} dismiss={() => notice = ''} />
    {#if !connection}
    <div class="provider-header">
      <div><h2 id="provider-connections-title">Provider connections</h2></div>
      <div class="header-actions">
        <Button.Root type="button" class="provider-icon" aria-label="Refresh provider connections" title="Refresh connections" onclick={() => load(true)} disabled={busy}><RefreshCw size={16} aria-hidden="true" /></Button.Root>
        {#if manualRoutes.length}
          <Dialog.Root bind:open={addOpen}>
            <Dialog.Trigger class="provider-primary" disabled={busy}><Plus size={16} aria-hidden="true" /> Add connection</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay />
              <Dialog.Content class="provider-dialog">
                <div class="dialog-head"><Dialog.Title>Add a provider connection</Dialog.Title><Dialog.Close class="provider-icon" aria-label="Close add connection" title="Close"><X size={16} aria-hidden="true" /></Dialog.Close></div>
                <Dialog.Description>Choose a provider and the models Tori can use.</Dialog.Description>
                {#if error}<p role="alert">{error}</p>{/if}
        <form onsubmit={add}>
          <label for="provider-label">Connection name</label>
          <input id="provider-label" bind:value={addLabel} required />
          <label for="provider-route">Provider route</label>
          <Select.Root type="single" value={addRouteId} onValueChange={(id) => { addRouteId=id; addModels=[]; }} disabled={busy}>
            <Select.Trigger id="provider-route">{addRoute ? providerLabel(addRoute.id) : 'Choose a provider route'}</Select.Trigger>
            <Select.Portal to={addDialogPortals}><Select.Content>{#each manualRoutes as route (route.id)}
              <Select.Item value={route.id} label={providerLabel(route.id)}>{providerLabel(route.id)}</Select.Item>
            {/each}</Select.Content></Select.Portal>
          </Select.Root>
          {#if addRoute}
            <label for="provider-add-models">Allowed models</label>
            <Select.Root type="multiple" bind:value={addModels} disabled={busy}>
              <Select.Trigger id="provider-add-models">{addModels.join(', ') || 'Choose models'}</Select.Trigger>
              <Select.Portal to={addDialogPortals}><Select.Content>{#each addRoute.models as model (model.id)}
                <Select.Item value={model.id} label={model.id}>{model.id}</Select.Item>
              {/each}</Select.Content></Select.Portal>
            </Select.Root>
          {/if}
          <label for="provider-secret">{addRoute?.id==='openai-api'?'API key':'Provider credential'}</label>
          <input id="provider-secret" bind:this={addSecret} type="password" autocomplete="new-password" spellcheck="false" required />
          <Button.Root type="submit" class="provider-primary" disabled={busy || !addRoute || !addModels.length}>Save connection</Button.Root>
        </form>
                <div bind:this={addDialogPortals}></div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        {/if}
      </div>
    </div>

    {#if error && !addOpen}<p class="provider-feedback" role="alert">{error}</p>{/if}
    {#if view.canSignIn && port.beginSignIn}
      <div class="provider-method">
        <div class="method-title"><KeyRound size={17} aria-hidden="true" /><div><strong>ChatGPT plan</strong><p>Sign in with your ChatGPT account instead of entering an API key.</p></div></div>
        <Button.Root type="button" onclick={signIn} disabled={busy}>Connect ChatGPT plan</Button.Root>
      </div>
    {/if}
    {#if !view.connections.length}
      <div class="provider-empty"><Plug size={22} aria-hidden="true" /><div><strong>No connections yet</strong><p>Add a connection to start chatting.</p></div></div>
    {:else}
      <ul class="provider-list" aria-label="Saved connections" bind:this={listRoot}>
        {#each view.connections as item (item.id)}
          <li>
            <Button.Root type="button" class="provider-row" data-connection={item.id} onclick={() => openConnection(item.id)} disabled={busy}>
              <span class="method-title"><Plug size={16} aria-hidden="true" /><span><span class="connection-label">{item.label}</span><small>{providerLabel(item.routeId)}</small></span></span>
              <span class="row-trailing"><span class="provider-badge" class:enabled={item.enabled}>{view.defaultSelection?.connectionId===item.id ? 'Default' : item.enabled ? 'Enabled' : 'Disabled'}</span><ChevronRight size={16} aria-hidden="true" /></span>
            </Button.Root>
          </li>
        {/each}
      </ul>
    {/if}
    {:else}
        <Button.Root type="button" class="provider-back" onclick={backToConnections} disabled={busy}><ArrowLeft size={15} aria-hidden="true" /> All connections</Button.Root>
        {#if error}<p class="provider-feedback" role="alert">{error}</p>{/if}
        <div class="connection-panel">
          <div class="connection-heading"><h2 tabindex="-1" bind:this={detailHeading}>{connection.label}</h2>{#if view.defaultSelection?.connectionId===connection.id}<p>Default model: <strong>{view.defaultSelection.modelId}</strong></p>{/if}</div>
        <div class="row">
          <Button.Root type="button" disabled={busy} onclick={() => connection && mutate({action:'set-enabled',connectionId:connection.id,enabled:!connection.enabled})}>
            {connection.enabled ? 'Disable connection' : 'Enable connection'}
          </Button.Root>
          {#if confirmRemove === connection.id}
            <Button.Root type="button" disabled={busy} onclick={() => connection && mutate({action:'remove',connectionId:connection.id})}>Confirm removal</Button.Root>
            <Button.Root type="button" disabled={busy} onclick={() => confirmRemove=''}>Cancel</Button.Root>
          {:else}
            <Button.Root type="button" disabled={busy} onclick={() => confirmRemove=connection?.id ?? ''}>Remove connection</Button.Root>
          {/if}
        </div>
        <section class="connection-section" aria-label="Models and credentials">
          <h3>Models and credentials</h3>
          {#if connectionRoute && connectionRoute.authorization !== 'sign-in'}
            <label for="provider-edit-models">Allowed models</label>
            <Select.Root type="multiple" bind:value={editModels} disabled={busy}>
              <Select.Trigger id="provider-edit-models">{editModels.join(', ') || 'Choose models'}</Select.Trigger>
              <Select.Portal><Select.Content>{#each connectionRoute.models as model (model.id)}
                <Select.Item value={model.id} label={model.id}>{model.id}</Select.Item>
              {/each}</Select.Content></Select.Portal>
            </Select.Root>
            <Button.Root type="button" disabled={busy || !editModels.length} onclick={() => connection && connectionRoute && editModels.every(id => connectionRoute.models.some(model => model.id === id)) &&
              mutate({action:'set-models',connectionId:connection.id,modelIds:editModels})}>Save allowed models</Button.Root>
          {/if}
          {#if connectionRoute?.authorization !== 'sign-in'}
          <form onsubmit={rotate}>
            <label for="provider-replacement-secret">Replace credential</label>
            <input id="provider-replacement-secret" bind:this={replacementSecret} type="password" autocomplete="new-password" spellcheck="false" required />
            <Button.Root type="submit" disabled={busy}>Replace credential</Button.Root>
          </form>
          {/if}
          <label for="provider-test-model">Test model</label>
          <Select.Root type="single" bind:value={testModel} disabled={busy || !connection.enabled}>
            <Select.Trigger id="provider-test-model">{testModel || 'Choose a model to test'}</Select.Trigger>
            <Select.Portal><Select.Content>{#each connection.modelIds as id (id)}
              <Select.Item value={id} label={id}>{id}</Select.Item>
            {/each}</Select.Content></Select.Portal>
          </Select.Root>
          <Button.Root type="button" disabled={busy || !connection.enabled || !connection.modelIds.includes(testModel)} onclick={() => connection?.enabled && connection.modelIds.includes(testModel) &&
            mutate({action:'test',connectionId:connection.id,modelId:testModel})}>Test connection</Button.Root>
        </section>
        {#if connection.enabled && view.modes.length}
          <section class="connection-section" aria-label="Default for new messages">
            <h3>Default for new messages</h3>
            <label for="provider-default-model">Model</label>
            <Select.Root type="single" value={defaultModel} onValueChange={(id) => { defaultModel=id; thinking=''; }} disabled={busy}>
              <Select.Trigger id="provider-default-model" aria-label="Default model">{defaultModel || 'Choose a model'}</Select.Trigger>
              <Select.Portal><Select.Content>{#each connection.modelIds as id (id)}
                <Select.Item value={id} label={id}>{id}</Select.Item>
              {/each}</Select.Content></Select.Portal>
            </Select.Root>
            <label for="provider-mode">Mode</label>
            <Select.Root type="single" value={modeId} onValueChange={(id) => { modeId=id; tools=[]; }} disabled={busy}>
              <Select.Trigger id="provider-mode" aria-label="Mode for new conversations">{mode?.id ?? 'Choose a mode'}</Select.Trigger>
              <Select.Portal><Select.Content>{#each view.modes as allowed (allowed.id)}
                <Select.Item value={allowed.id} label={allowed.id}>{allowed.id}</Select.Item>
              {/each}</Select.Content></Select.Portal>
            </Select.Root>
            {#if defaultModelSpec?.thinking?.length}
              <label for="provider-thinking">Thinking</label>
              <Select.Root type="single" value={thinking || 'provider-default'} onValueChange={(value) => {
                thinking=defaultModelSpec?.thinking?.find(item => item === value) ?? '';
              }} disabled={busy}>
                <Select.Trigger id="provider-thinking" aria-label="Thinking level">{thinking || 'Provider default'}</Select.Trigger>
                <Select.Portal><Select.Content>
                  <Select.Item value="provider-default" label="Provider default">Provider default</Select.Item>
                  {#each defaultModelSpec.thinking as effort (effort)}<Select.Item value={effort} label={effort}>{effort}</Select.Item>{/each}
                </Select.Content></Select.Portal>
              </Select.Root>
            {/if}
            {#if mode?.capabilities.length}
              <fieldset><legend>Tools allowed on new turns</legend>
                {#each mode.capabilities as tool (key(tool))}
                  <label class="row">
                    <Checkbox.Root checked={tools.some(item => key(item) === key(tool))} disabled={busy}
                      onCheckedChange={(checked) => tools = checked === true ? [...tools.filter(item => key(item) !== key(tool)),tool] : tools.filter(item => key(item) !== key(tool))} />
                    {tool.capabilityId} ({tool.capabilityRevision})
                  </label>
                {/each}
              </fieldset>
            {/if}
            <Button.Root type="button" disabled={busy || !mode || !defaultModelSpec} onclick={setDefault} aria-label="Use as default">Use as default</Button.Root>
          </section>
        {/if}
        </div>
    {/if}
  </section>
{:else if active && available !== false && error}
  <p role="alert">{error}</p>
  <Button.Root type="button" onclick={() => load(true)} disabled={busy}>Retry provider settings</Button.Root>
{/if}

<style>
  section.providers{display:grid;gap:.9rem;min-width:0;border:1px solid #e3e6de;border-radius:.9rem;background:#fff;padding:clamp(.85rem,3vw,1.25rem)}
  h2,h3,p{margin:0}
  h2{font-size:1rem;font-weight:600}h3{font-size:.9rem;font-weight:580}
  .provider-header,.provider-method,.method-title,.row-trailing,.row,.header-actions{display:flex;align-items:center;gap:.65rem}
  .provider-header,.provider-method{justify-content:space-between;flex-wrap:wrap}
  .provider-header p,.provider-method p,.provider-empty p,.connection-heading p{font-size:.83rem;color:#646a61;margin-top:.2rem;line-height:1.45}
  .provider-method{border:1px solid #e4e8e0;border-radius:.7rem;padding:.8rem}
  .provider-empty{display:flex;align-items:center;justify-content:center;gap:.8rem;color:#4b5b50;background:#f8f9f6;border:1px dashed #dde3d9;border-radius:.7rem;padding:1.15rem}
  .provider-list{list-style:none;padding:0;margin:0;display:grid;border:1px solid #e4e8e0;border-radius:.7rem;overflow:hidden}
  .provider-list li+li{border-top:1px solid #e4e8e0}
  .providers :global(.provider-row){display:flex;justify-content:space-between;gap:.6rem;min-height:3.5rem;width:100%;padding:.6rem .75rem;box-shadow:none;border:0;border-radius:0;background:#fff;color:#252b25;text-align:left}
  .providers :global(.provider-row:focus-visible){outline-offset:-3px}
  .method-title{min-width:0}.method-title small{display:block;font-size:.73rem;color:#646a61}
  .connection-label,.connection-heading h2{overflow-wrap:anywhere}.connection-label{font-weight:550}
  .row-trailing{flex:none}
  .provider-badge{display:inline-flex;font-weight:600;font-size:.68rem;padding:.15rem .45rem;border-radius:1rem;background:#eff0ec;color:#535a51}
  .provider-badge.enabled{background:#e6efe4;color:#2d593a}
  .connection-panel{display:grid;gap:.85rem;min-width:0}.connection-section{display:grid;gap:.5rem;border-top:1px solid #e8ebe5;padding-top:.85rem}.providers :global(.provider-back){width:fit-content;display:inline-flex;gap:.4rem;align-items:center;background:transparent;color:#425044;border:0;box-shadow:none;padding:0 .25rem}
  .connection-heading{padding-bottom:.25rem}
  .provider-feedback{border-radius:.55rem;background:#f1f5ef;padding:.55rem .65rem;font-size:.85rem}
  .row{flex-wrap:wrap}
  form,fieldset{display:grid;gap:.6rem;min-width:0}
  label{font-size:.83rem;font-weight:580}
  input{box-sizing:border-box;width:100%;padding:.55rem .65rem;border:1px solid #c3cac0;border-radius:.5rem;font:inherit}
  [role="alert"]{color:#8a250c}
  :global(.provider-icon),:global(.provider-primary){display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-height:2.35rem;font-size:.83rem;cursor:pointer}
  :global(.provider-icon){width:2.35rem;padding:0;border:1px solid #e3e6de;border-radius:.55rem;background:#fff;color:#354035;box-shadow:none}
  :global(.provider-primary){color:#fff;background:#26362b;border:1px solid #26362b;border-radius:.55rem;padding:0 .7rem;font-weight:610}
  :global(.provider-dialog){max-width:min(29rem,calc(100vw - 1.5rem));max-height:calc(100dvh - 2rem);overflow:auto}
  .dialog-head{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
</style>
