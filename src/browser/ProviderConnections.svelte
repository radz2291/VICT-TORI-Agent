<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import SettingsNotice from './SettingsNotice.svelte';
  import { AlertDialog } from '@victframework/ui-svelte/catalog/alert-dialog';
  import { Dialog } from '@victframework/ui-svelte/catalog/dialog';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import KeyRound from '@lucide/svelte/icons/key-round';
  import Plug from '@lucide/svelte/icons/plug';
  import UserRound from '@lucide/svelte/icons/user-round';
  import Plus from '@lucide/svelte/icons/plus';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import X from '@lucide/svelte/icons/x';
  import { tick, untrack } from 'svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import { Checkbox } from '@victframework/ui-svelte/catalog/checkbox';
  import { Combobox } from '@victframework/ui-svelte/catalog/combobox';
  import type { ProviderConnectionAction, ProviderConnectionsPort, ProviderConnectionsView, Thinking, Capability } from './provider-connections-port';

  let { port, active = true, simulated = false, blockAccountSignIn = false }: {port: ProviderConnectionsPort; active?: boolean; simulated?: boolean; blockAccountSignIn?:boolean} = $props();
  let view = $state.raw<ProviderConnectionsView>();
  let available = $state<boolean>();
  let busy = $state(false);
  let detailHeading: HTMLHeadingElement | undefined = $state();
  let listRoot: HTMLUListElement | undefined = $state();
  let noticeKind = $state<'success'|'warning'>('success');
  let notice = $state('');
  let error = $state('');
  let addOpen = $state(false);
  let addStep = $state<'methods' | 'account' | 'api'>('methods');
  let addStepTitle: HTMLHeadingElement | undefined = $state();

  async function chooseAddStep(next: typeof addStep) {
    if (busy) return;
    if (addSecret) addSecret.value = '';
    hasAddSecret = false;
    providerQuery = '';
    modelQuery = '';
    error = '';
    addStep = next;
    await tick();
    addStepTitle?.focus({preventScroll:true});
  }
  let addRouteId = $state('');
  let providerQuery = $state('');
  let modelQuery = $state('');
  let hasAddSecret = $state(false);
  let testing = $state(false);
  let addLabel = $state('');
  let addEndpoint = $state('');
  let addCustomModel = $state('');
  let addModels = $state<string[]>([]);
  let addSecret: HTMLInputElement | undefined = $state();
  let hasReplacementSecret = $state(false);
  let replacementSecret: HTMLInputElement | undefined = $state();
  let selectedId = $state('');
  let editModels = $state<string[]>([]);
  let testModel = $state('');
  let defaultModel = $state('');
  let modeId = $state('');
  let thinking = $state<Thinking | ''>('');
  let tools = $state<Capability[]>([]);
  let replaceOpen = $state(false);
  let removeOpen = $state(false);
  let listHeading: HTMLHeadingElement|undefined = $state();
  type Check = NonNullable<Awaited<ReturnType<ProviderConnectionsPort['mutate']>>['check']>;
  let checked = $state<{id:string;revision:number;model:string;kind:Check}>();
  const checkText:Record<Check,string> = {
    passed:'Model access verified.',
    'invalid-credential':'The provider rejected this credential.',
    unsupported:'This model could not be verified.',
    unavailable:'The provider could not be reached. Try again.',
  };
  const accountSignInAvailable = $derived(!!view?.canSignIn && !!port.beginSignIn);
  const connectionMethod = (routeId: string) => view?.routes.find(route => route.id === routeId)?.authorization === 'sign-in' ? 'Account sign-in' : 'API key';
  const manualRoutes=$derived(view?.routes.filter(route=>route.authorization!=='sign-in')??[]);
  const addRoute = $derived(manualRoutes.find(route => route.id === addRouteId));
  const connection = $derived(view?.connections.find(item => item.id === selectedId));
  const detailModel = $derived(testModel || defaultModel);
  const selectedCapabilities = $derived(connection?.capabilities?.[detailModel]);
  const connectionRoute = $derived(view?.routes.find(route => route.id === connection?.routeId));
  const mode = $derived(view?.modes.find(item => item.id === modeId));
  const purposeFor = (id:string) => connectionRoute?.models.find(model=>model.id===id)?.purpose;
  const unavailableId = (id:string) => connectionRoute?.models.find(model=>model.id===id)?.admission==='unsupported-id';
  const chatModelIds = $derived(connection?.modelIds.filter(id=>purposeFor(id)!=='embedding'&&!unavailableId(id)) ?? []);
  const modelLabel = (id:string,purpose?:'embedding'|'unknown',blocked=false)=>
    id+(purpose==='embedding'?' · Embedding':'')+(blocked?' · Not available in this build':'');
  const defaultModelSpec = $derived(connectionRoute?.customEndpoint&&connection?.modelIds.includes(defaultModel) ? {id:defaultModel,thinking:undefined} : connectionRoute?.models.find(model => model.id === defaultModel));
  const providerLabel = (routeId: string) => view?.routes.find(route=>route.id===routeId)?.label ?? (routeId==='openai-api'?'OpenAI API key':routeId);
  const providerOptions = $derived(manualRoutes.map(route => ({value: route.id, label: providerLabel(route.id)})));
  const modelOptions = $derived(addRoute?.models.map(model => ({value: model.id, label: modelLabel(model.id,model.purpose,model.admission==='unsupported-id'),disabled:model.admission==='unsupported-id'})) ?? []);
  const matches = (item: {label: string; value: string}, query: string) =>
    (item.label + ' ' + item.value).toLowerCase().includes(query.trim().toLowerCase());
  const normalizeSearch = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
  function rankProvider(item: {label: string; value: string}, query: string) {
    const term = normalizeSearch(query);
    if (term && (normalizeSearch(item.label) === term || normalizeSearch(item.value) === term)) return 0;
    if (manualRoutes.find(route => route.id === item.value)?.customEndpoint) return 3;
    return term && normalizeSearch(item.label).startsWith(term) ? 1 : 2;
  }
  const visibleProviders = $derived(providerOptions.filter(item => matches(item, providerQuery)).sort(
    (a, b) => rankProvider(a, providerQuery) - rankProvider(b, providerQuery)
  ));
  const modeLabel = (id: string) => id === 'chat-only' ? 'Chat only' : id;
  const savedDefault = $derived(view?.connections.find(item => item.id === view?.defaultSelection?.connectionId));
  const visibleModels = $derived(modelOptions.filter(item => matches(item, modelQuery)));

  function chooseAddProvider(id: string) {
    if (id === addRouteId) return;
    addRouteId = id;
    addModels = [];
    modelQuery = '';
    addEndpoint = '';
    addCustomModel = '';
    if (addSecret) addSecret.value = '';
    hasAddSecret = false;
  }

  const key = (tool: Capability) => JSON.stringify([tool.capabilityId,tool.capabilityRevision]);

  const currentCheck=$derived(checked && checked.id===connection?.id && checked.revision===connection?.revision &&
    checked.model===testModel ? checked : undefined);
  const modelsChanged=$derived(!!connection && JSON.stringify([...editModels].sort())!==JSON.stringify([...connection.modelIds].sort()));
  const defaultUnchanged=$derived(view?.defaultSelection?.connectionId===connection?.id &&
    view?.defaultSelection?.modelId===defaultModel && view?.defaultSelection?.modeId===modeId &&
    (view?.defaultSelection?.thinking??'')===thinking &&
    JSON.stringify(view?.defaultSelection?.tools.map(key).sort()??[])===JSON.stringify(tools.map(key).sort()));

  function selectConnection(id: string, from = view) {
    const selected = from?.connections.find(item => item.id === id);
    hasReplacementSecret = false;
    if (replacementSecret) replacementSecret.value = '';
    selectedId = selected?.id ?? '';
    editModels = [...(selected?.modelIds ?? [])];
    const chosen = from?.defaultSelection?.connectionId === id ? from?.defaultSelection : undefined;
    const models=from?.routes.find(route=>route.id===selected?.routeId)?.models;
    const chatCandidates=selected?.modelIds.filter(id=>{const m=models?.find(model=>model.id===id);return m?.purpose!=='embedding'&&m?.admission!=='unsupported-id';})??[];
    testModel = chosen?.modelId ?? chatCandidates[0] ?? selected?.modelIds[0] ?? '';
    defaultModel = chosen?.modelId ?? (chatCandidates.length === 1 ? chatCandidates[0]! : '');
    modeId = chosen?.modeId ?? (from?.modes.length === 1 ? from.modes[0]!.id : '');
    thinking = chosen?.thinking ?? '';
    tools = [...(chosen?.tools ?? [])];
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
    const testedRevision = connection?.revision;

    busy = true;
    testing = action.action === 'test';
    notice = '';
    noticeKind = 'success';
    error = '';
    try {
      const result = await port.mutate(revision, action);
      view = result.view;

      if (action.action==='test') {
        if (result.check && testedRevision!==undefined)
          checked = {id:action.connectionId,revision:testedRevision,model:action.modelId,kind:result.check};
        return;
      }
      if (action.action==='rotate') replaceOpen = false;
      if (action.action==='remove') removeOpen = false;
      selectConnection(selectedId, result.view);
      if (action.action==='remove') { await tick(); listHeading?.focus(); }
      if (action.action === 'add' || action.action === 'add-custom') { addOpen = false; addStep = 'methods'; addLabel = ''; addRouteId = ''; addModels = []; addEndpoint = ''; addCustomModel = ''; }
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
        'add-custom': 'Connection added.',
        test: 'Connection test did not return a result.',
        'set-enabled': action.action==='set-enabled' && action.enabled ? 'Connection enabled.' : 'Connection disabled.',
        'set-models': 'Allowed models saved.',
        rotate: 'Credential replaced.',
        remove: result.cleanup==='pending' ? 'Connection removed. Credential cleanup is pending.' : 'Connection removed.',
        'set-default': 'Default model updated.',
      }[action.action];
    } catch {
      error = 'Could not update provider settings. Reload before trying again.';
    } finally { busy = false; testing = false; }
  }

  async function signIn(){
    if(busy||blockAccountSignIn||!view?.canSignIn||!port.beginSignIn)return;
    busy=true;error='';
    try{window.location.assign(await port.beginSignIn());}
    catch{error='Could not start ChatGPT sign-in.';busy=false;}
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    const secret = addSecret?.value ?? '';
    if (addSecret) addSecret.value = '';
    hasAddSecret = false;
    if (!secret || !addLabel.trim() || !addRoute) return;
    if (addRoute.customEndpoint) {
      if (!addEndpoint.trim() || !addCustomModel.trim()) return;
      void mutate({action:'add-custom',label:addLabel.trim(),routeId:addRoute.id,endpoint:addEndpoint.trim(),modelId:addCustomModel.trim(),secret});
      return;
    }
    if (!addModels.length ||
        !addModels.every(id => addRoute.models.some(model => model.id === id))) return;
    void mutate({action:'add',label:addLabel.trim(),routeId:addRoute.id,modelIds:addModels,secret});
  }

  function rotate(event: SubmitEvent) {
    event.preventDefault();
    const secret = replacementSecret?.value ?? '';
    hasReplacementSecret = false;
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
      <div><h2 id="provider-connections-title" tabindex="-1" bind:this={listHeading}>Provider connections</h2>{#if savedDefault && view.defaultSelection}<p class="default-summary">Default model: <strong>{view.defaultSelection.modelId}</strong> · {savedDefault.label}</p>{/if}</div>
      <div class="header-actions">
        <Button.Root type="button" class="provider-icon" aria-label="Refresh provider connections" title="Refresh connections" onclick={() => load(true)} disabled={busy}><RefreshCw size={16} aria-hidden="true" /></Button.Root>
        {#if manualRoutes.length || accountSignInAvailable}
          <Dialog.Root bind:open={addOpen} onOpenChange={(open) => { if (!open) { addStep = 'methods'; hasAddSecret = false; providerQuery = ''; modelQuery = ''; if (addSecret) addSecret.value = ''; } else { addStep = 'methods'; error = ''; } }}>
            <Dialog.Trigger class="provider-primary" disabled={busy}><Plus size={16} aria-hidden="true" /> Add connection</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay />
              <Dialog.Content class="provider-dialog provider-add-dialog">
                <div class="dialog-head"><Dialog.Title>Add a provider connection</Dialog.Title><Dialog.Close class="provider-icon" aria-label="Close add connection" title="Close"><X size={16} aria-hidden="true" /></Dialog.Close></div>
                <Dialog.Description>{addStep === 'methods' ? 'Choose how you want to connect.' : addStep === 'account' ? 'Choose an account to sign in with.' : 'Connect a provider with an API key.'}</Dialog.Description>
                {#if error}<p role="alert">{error}</p>{/if}
                {#if addStep === 'methods'}
                  <h3 class="visually-hidden" tabindex="-1" bind:this={addStepTitle}>Connection method</h3>
                  <div class="entry-options">
                    {#if accountSignInAvailable}
                      <Button.Root type="button" class="entry-choice" onclick={() => chooseAddStep('account')}>
                        <UserRound size={17} aria-hidden="true" /><span><strong>Sign in with an account</strong><small>Connect using a provider account.</small></span><ChevronRight size={16} aria-hidden="true" />
                      </Button.Root>
                    {/if}
                    {#if manualRoutes.length}
                      <Button.Root type="button" class="entry-choice" onclick={() => chooseAddStep('api')}>
                        <KeyRound size={17} aria-hidden="true" /><span><strong>Use an API key</strong><small>Choose a provider and enter your key.</small></span><ChevronRight size={16} aria-hidden="true" />
                      </Button.Root>
                    {/if}
                  </div>
                  <div class="dialog-actions"><Dialog.Close disabled={busy}>Cancel</Dialog.Close></div>
                {:else if addStep === 'account'}
                  <h3 class="entry-step-title" tabindex="-1" bind:this={addStepTitle}>Account sign-in</h3>
                  {#if accountSignInAvailable}
                    <div class="entry-options">
                      <Button.Root type="button" class="entry-choice" onclick={signIn} disabled={busy||blockAccountSignIn}>
                        <UserRound size={17} aria-hidden="true" /><span><strong>ChatGPT</strong><small>{blockAccountSignIn ? 'Unavailable in this simulated preview.' : busy ? 'Opening ChatGPT sign-in.' : 'Continue to ChatGPT to sign in.'}</small></span><ChevronRight size={16} aria-hidden="true" />
                      </Button.Root>
                    </div>
                  {/if}
                  <div class="dialog-actions">
                    <Button.Root type="button" disabled={busy} onclick={() => chooseAddStep('methods')}>Back</Button.Root>
                    <Dialog.Close disabled={busy}>Cancel</Dialog.Close>
                  </div>
                {:else}
                  <h3 class="entry-step-title" tabindex="-1" bind:this={addStepTitle}>API key setup</h3>
                <form class="add-form" onsubmit={add}>
                  <div class="add-fields">
                    <div class="field">
                      <label for="provider-route">Provider</label>
                      <Combobox.Root type="single" value={addRouteId} items={providerOptions}
                        onValueChange={chooseAddProvider} onOpenChange={(open) => { if (!open) providerQuery = ''; }} disabled={busy}>
                        <div class="vict-combobox-control">
                          <Combobox.Input id="provider-route" aria-label="Provider route" placeholder="Search providers" oninput={(event) => providerQuery = event.currentTarget.value} />
                          <Combobox.Trigger aria-label="Browse providers"><ChevronDown size={16} aria-hidden="true" /></Combobox.Trigger>
                        </div>
                          <Combobox.ContentStatic class="provider-picker">
                            {#each visibleProviders as item (item.value)}
                              <Combobox.Item value={item.value} label={item.label}>{item.label}</Combobox.Item>
                            {:else}<p class="picker-empty">No providers match.</p>{/each}
                          </Combobox.ContentStatic>
                      </Combobox.Root>
                    </div>
                    {#if addRoute}
                      <div class="field">
                        <label for="provider-label">Connection name</label>
                        <input id="provider-label" bind:value={addLabel} placeholder="e.g. Work API" required />
                      </div>
                      {#if addRoute.customEndpoint}
                        <div class="field">
                          <label for="provider-custom-endpoint">API base URL</label>
                          <input id="provider-custom-endpoint" type="url" placeholder="https://api.example.com/v1" bind:value={addEndpoint} required />
                          <p>Use a public HTTPS endpoint that supports OpenAI Chat Completions.</p>
                        </div>
                        <div class="field">
                          <label for="provider-custom-model">Model ID</label>
                          <input id="provider-custom-model" bind:value={addCustomModel} spellcheck="false" required />
                        </div>
                      {:else}
                        <div class="field">
                          <label for="provider-add-models">Allowed models</label>
                          <Combobox.Root type="multiple" bind:value={addModels} items={modelOptions}
                            onOpenChange={(open) => { if (!open) modelQuery = ''; }} disabled={busy}>
                            <div class="vict-combobox-control">
                              <Combobox.Input id="provider-add-models" placeholder="Search models" oninput={(event) => modelQuery = event.currentTarget.value} />
                              <Combobox.Trigger aria-label="Browse models"><ChevronDown size={16} aria-hidden="true" /></Combobox.Trigger>
                            </div>
                              <Combobox.ContentStatic class="provider-picker">
                                {#each visibleModels as item (item.value)}
                                  <Combobox.Item value={item.value} label={item.label} disabled={item.disabled}>{item.label}</Combobox.Item>
                                {:else}<p class="picker-empty">No models match.</p>{/each}
                              </Combobox.ContentStatic>
                          </Combobox.Root>
                          <p aria-live="polite">{addModels.length ? `${addModels.length} selected: ${addModels.join(', ')}` : 'Choose models to save. Known embedding models cannot be used for chat.'}</p>
                        </div>
                      {/if}
                      <div class="field">
                        <label for="provider-secret">API key</label>
                        <input id="provider-secret" bind:this={addSecret} type="password" autocomplete="new-password" spellcheck="false" required oninput={(event) => hasAddSecret = !!event.currentTarget.value} />
                      </div>
                    {/if}
                  </div>
                  <div class="dialog-actions">
                    <Button.Root type="button" disabled={busy} onclick={() => chooseAddStep('methods')}>Back</Button.Root>
                    <Dialog.Close disabled={busy}>Cancel</Dialog.Close>
                    <Button.Root type="submit" class="provider-primary" disabled={busy || !addRoute || !addLabel.trim() || !hasAddSecret || (addRoute.customEndpoint ? !addEndpoint.trim() || !addCustomModel.trim() : !addModels.length)}>Save connection</Button.Root>
                  </div>
                </form>
                {/if}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        {/if}
      </div>
    </div>

    {#if error && !addOpen}<p class="provider-feedback" role="alert">{error}</p>{/if}
    {#if !view.connections.length}
      <div class="provider-empty"><Plug size={22} aria-hidden="true" /><div><strong>No connections yet</strong><p>Connect a provider, then choose the model for your chats.</p></div></div>
    {:else}
      <ul class="provider-list" aria-label="Saved connections" bind:this={listRoot}>
        {#each view.connections as item (item.id)}
          <li>
            <Button.Root type="button" class="provider-row" data-connection={item.id} onclick={() => openConnection(item.id)} disabled={busy}>
              <span class="method-title"><Plug size={16} aria-hidden="true" /><span><span class="connection-label">{item.label}</span><small>{providerLabel(item.routeId)} <span aria-hidden="true">·</span> {connectionMethod(item.routeId)}</small></span></span>
              <span class="row-trailing"><span class="provider-badge" class:enabled={item.enabled}>{view.defaultSelection?.connectionId===item.id ? 'Default' : item.enabled ? 'Enabled' : 'Disabled'}</span><ChevronRight size={16} aria-hidden="true" /></span>
            </Button.Root>
          </li>
        {/each}
      </ul>
    {/if}
    {:else}
        <Button.Root type="button" class="provider-back" onclick={backToConnections} disabled={busy}><ArrowLeft size={15} aria-hidden="true" /> All connections</Button.Root>
        {#if error && !removeOpen && !replaceOpen}<p class="provider-feedback" role="alert">{error}</p>{/if}
        <div class="connection-panel">
          <div class="connection-heading">
            <div><h2 tabindex="-1" bind:this={detailHeading}>{connection.label}</h2><p>{providerLabel(connection.routeId)} <span aria-hidden="true">·</span> {connectionMethod(connection.routeId)}{#if view.defaultSelection?.connectionId===connection.id} · Default model: <strong>{view.defaultSelection.modelId}</strong>{/if}</p>{#if connection.endpoint}<p>{connection.endpoint}</p>{/if}</div>
            <div class="row">
              <span class="provider-badge" class:enabled={connection.enabled}>{view.defaultSelection?.connectionId===connection.id ? 'Default' : connection.enabled ? 'Enabled' : 'Disabled'}</span>
              {#if !connection.enabled}<Button.Root type="button" class="provider-primary" disabled={busy} onclick={() => connection && mutate({action:'set-enabled',connectionId:connection.id,enabled:true})}>Enable connection</Button.Root>{/if}
            </div>
          </div>

        {#if connection.enabled && view.modes.length}
          <section class="setting-row" aria-labelledby="connection-default-title">
            <div><h3 id="connection-default-title">Default for new messages</h3><p>{view.defaultSelection?.connectionId===connection.id ? 'Saved default: '+view.defaultSelection.modelId : 'Choose the model Tori should use.'}</p>
              {#if view.defaultSelection?.connectionId===connection.id && purposeFor(view.defaultSelection.modelId)==='embedding'}<p>The saved model is for embeddings, not chat. Choose a chat model to replace it.</p>{/if}
            </div>
            <div class="setting-input">
            <label for="provider-default-model">Model</label>
            <Select.Root type="single" value={defaultModel} onValueChange={(id) => { defaultModel=id; thinking=''; }} disabled={busy}>
              <Select.Trigger id="provider-default-model" aria-label="Default model"><span class="select-value">{defaultModel || 'Choose a model'}</span><ChevronDown size={15} aria-hidden="true" /></Select.Trigger>
              <Select.Portal><Select.Content>{#each chatModelIds as id (id)}
                <Select.Item value={id} label={id}>{id}</Select.Item>
              {/each}</Select.Content></Select.Portal>
            </Select.Root>
            <label for="provider-mode">Mode</label>
            <Select.Root type="single" value={modeId} onValueChange={(id) => { modeId=id; tools=[]; }} disabled={busy}>
              <Select.Trigger id="provider-mode" aria-label="Mode for new conversations"><span class="select-value">{mode ? modeLabel(mode.id) : 'Choose a mode'}</span><ChevronDown size={15} aria-hidden="true" /></Select.Trigger>
              <Select.Portal><Select.Content>{#each view.modes as allowed (allowed.id)}
                <Select.Item value={allowed.id} label={modeLabel(allowed.id)}>{modeLabel(allowed.id)}</Select.Item>
              {/each}</Select.Content></Select.Portal>
            </Select.Root>
            {#if defaultModelSpec?.thinking?.length}
              <label for="provider-thinking">Thinking</label>
              <Select.Root type="single" value={thinking || 'provider-default'} onValueChange={(value) => {
                thinking=defaultModelSpec?.thinking?.find(item => item === value) ?? '';
              }} disabled={busy}>
                <Select.Trigger id="provider-thinking" aria-label="Thinking level"><span class="select-value">{thinking || 'Provider default'}</span><ChevronDown size={15} aria-hidden="true" /></Select.Trigger>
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
            <Button.Root type="button" disabled={busy || !mode || !defaultModelSpec || !chatModelIds.includes(defaultModel) || defaultUnchanged} onclick={setDefault} aria-label="Use as default">Use as default</Button.Root>
            </div>
          </section>
        {/if}
          {#if selectedCapabilities}
            <section class="setting-row" aria-label="Model capabilities">
              <div>
                <h3>Model capabilities</h3>
                <p><strong>{modelLabel(detailModel,purposeFor(detailModel),unavailableId(detailModel))}</strong></p>
                <p>{selectedCapabilities.chat==='supported' ? 'This model supports chat on this route.'
                  : selectedCapabilities.chat==='unsupported' ? 'This model cannot be used for chat on this route.'
                  : 'Chat support is unverified for this model.'}</p>
                <p>{selectedCapabilities.nativeTools==='supported' ? 'This model supports native tools.'
                  : selectedCapabilities.nativeTools==='unsupported' ? 'Native tools are unavailable on this route.'
                  : 'Native tool support is unverified for this model.'}</p>
                <p>{selectedCapabilities.thinkingDisplay?.availability==='tool-free' ? 'Thinking is available on tool-free turns.'
                  : selectedCapabilities.thinkingDisplay?.format==='summary' ? 'This model supports Thinking summaries.'
                  : selectedCapabilities.thinkingDisplay?.format==='reasoning' ? 'Thinking display is supported on this qualified route.'
                  : selectedCapabilities.thinking==='unsupported' ? 'Thinking display is unavailable on this route.'
                  : 'Thinking display is unverified for this model.'}</p>
                {#if !simulated}
                  <p>Image input and image or audio generation are unavailable in Tori.</p>
                  <p>Conversation files and notes are local by default. The qualified GLM‑5.3 Flash Coding Plan route can share selected text for one reply when you opt in.</p>
                  <p>Embedding, memory observer and memory reflector model roles are not configurable in this build.</p>
                {/if}
                {#if selectedCapabilities.connection==='disabled'}<p>Enable this connection before using it.</p>{/if}
              </div>
            </section>
          {/if}
          <section class="setting-row" aria-labelledby="connection-test-title">
            <div><h3 id="connection-test-title">Connection check</h3><p>{simulated ? 'Checks the selected model in this preview. No request is sent to a live provider.' : connectionRoute?.probesWithModel ? 'Sends a short test request to the provider. Provider charges may apply.' : 'Checks access to the selected model without sending a chat message.'}</p></div>
            <div class="setting-input">
              <label class="visually-hidden" for="provider-test-model">Model to test</label>
              {#if connection.modelIds.length > 1}
                <Select.Root type="single" bind:value={testModel} disabled={busy}>
                  <Select.Trigger id="provider-test-model" aria-label="Model to test"><span class="select-value">{testModel || 'Choose a model'}</span><ChevronDown size={15} aria-hidden="true" /></Select.Trigger>
                  <Select.Portal><Select.Content>{#each connection.modelIds as id (id)}
                    <Select.Item value={id} label={modelLabel(id,purposeFor(id))}>{modelLabel(id,purposeFor(id))}</Select.Item>
                  {/each}</Select.Content></Select.Portal>
                </Select.Root>
              {:else}<span class="field-value" id="provider-test-model">{testModel}</span>{/if}
              <Button.Root type="button" disabled={busy || !chatModelIds.includes(testModel)} onclick={() => connection && chatModelIds.includes(testModel) &&
                mutate({action:'test',connectionId:connection.id,modelId:testModel})}>{testing ? 'Testing connection' : 'Test connection'}</Button.Root>
              {#if purposeFor(testModel)==='embedding'}<p>The chat connection check does not run embedding models.</p>{/if}
              {#if testing}<p role="status">Testing {testModel}…</p>{:else if currentCheck}<p class="check-result" class:check-good={currentCheck.kind==='passed'} role="status"><span>{checkText[currentCheck.kind]}</span>{#if simulated}<span class="simulated-check">Simulated check</span>{/if} <span class="checked-model">{currentCheck.model}</span></p>{/if}
            </div>
          </section>

          {#if connectionRoute && connectionRoute.authorization !== 'sign-in'}
            {#if !connectionRoute.customEndpoint}<section class="setting-row" aria-labelledby="allowed-models-title">
              <div><h3 id="allowed-models-title">Allowed models</h3><p>Only these models can be selected for this connection.</p></div>
              <div class="setting-input">
                <Select.Root type="multiple" bind:value={editModels} disabled={busy}>
                  <Select.Trigger id="provider-edit-models" aria-label="Allowed models"><span class="select-value">{editModels.join(', ') || 'Choose models'}</span><ChevronDown size={15} aria-hidden="true" /></Select.Trigger>
                  <Select.Portal><Select.Content>{#each connectionRoute.models as model (model.id)}
                    <Select.Item value={model.id} label={modelLabel(model.id,model.purpose,model.admission==='unsupported-id')} disabled={model.admission==='unsupported-id'}>{modelLabel(model.id,model.purpose,model.admission==='unsupported-id')}</Select.Item>
                  {/each}</Select.Content></Select.Portal>
                </Select.Root>
                <Button.Root type="button" disabled={busy || !editModels.length || !modelsChanged} onclick={() => connection && connectionRoute && editModels.every(id => connectionRoute.models.some(model => model.id === id)) &&
                  mutate({action:'set-models',connectionId:connection.id,modelIds:editModels})}>Save models</Button.Root>
              </div>
            </section>
            {/if}<section class="setting-row" aria-labelledby="credential-title">
              <div><h3 id="credential-title">Credential</h3><p>The saved credential is never shown here.</p></div>
              <div class="setting-input">
                <Dialog.Root bind:open={replaceOpen} onOpenChange={(open) => { if (!open) { hasReplacementSecret = false; if (replacementSecret) replacementSecret.value = ''; } }}>
                  <Dialog.Trigger disabled={busy}>Replace credential</Dialog.Trigger>
                  <Dialog.Portal>
                    <Dialog.Overlay />
                    <Dialog.Content class="provider-dialog">
                      <Dialog.Title>Replace credential</Dialog.Title>
                      <Dialog.Description>New messages will use the replacement credential.</Dialog.Description>
                      {#if error}<p role="alert">{error}</p>{/if}
                      <form onsubmit={rotate}>
                        <label for="provider-replacement-secret">New credential</label>
                        <input id="provider-replacement-secret" bind:this={replacementSecret} type="password" autocomplete="new-password" spellcheck="false" required oninput={(event) => hasReplacementSecret = !!event.currentTarget.value} />
                        <div class="dialog-actions"><Dialog.Close disabled={busy}>Cancel</Dialog.Close><Button.Root type="submit" class="provider-primary" disabled={busy || !hasReplacementSecret}>Save credential</Button.Root></div>
                      </form>
                    </Dialog.Content>
                  </Dialog.Portal>
                </Dialog.Root>
              </div>
            </section>
          {/if}
          {#if connection.enabled}
            <section class="setting-row" aria-labelledby="connection-disable-title">
              <div><h3 id="connection-disable-title">Pause this connection</h3><p>{view.defaultSelection?.connectionId === connection.id ? 'Disabling this connection clears your default model. Choose a new default to send messages.' : 'Tori will not use this connection until you enable it again.'}</p></div>
              <div class="setting-input"><Button.Root type="button" disabled={busy} onclick={() => connection && mutate({action:'set-enabled',connectionId:connection.id,enabled:false})}>Disable connection</Button.Root></div>
            </section>
          {/if}
          <section class="setting-row danger-row" aria-labelledby="connection-remove-title">
            <div><h3 id="connection-remove-title">Remove connection</h3><p>Remove the saved credential from Tori.</p></div>
            <div class="setting-input">
              <AlertDialog.Root bind:open={removeOpen}>
                <AlertDialog.Trigger class="provider-danger" disabled={busy}>Remove connection</AlertDialog.Trigger>
                <AlertDialog.Portal>
                  <AlertDialog.Overlay />
                  <AlertDialog.Content class="provider-dialog">
                    <AlertDialog.Title>Remove {connection.label}?</AlertDialog.Title>
                    <AlertDialog.Description>This removes the saved credential from Tori. If it's your default, choose another connection before sending again.</AlertDialog.Description>
                    {#if error}<p role="alert">{error}</p>{/if}
                    <div class="dialog-actions">
                      <AlertDialog.Cancel disabled={busy}>Cancel</AlertDialog.Cancel>
                      <Button.Root type="button" class="provider-danger" disabled={busy} onclick={() => connection && mutate({action:'remove',connectionId:connection.id})}>Remove connection</Button.Root>
                    </div>
                  </AlertDialog.Content>
                </AlertDialog.Portal>
              </AlertDialog.Root>
            </div>
          </section>
        </div>
    {/if}
  </section>
{:else if active && available !== false && error}
  <p role="alert">{error}</p>
  <Button.Root type="button" onclick={() => load(true)} disabled={busy}>Retry provider settings</Button.Root>
{/if}

<style>
  section.providers{display:grid;gap:1rem;min-width:0;background:transparent}
  h2,h3,p{margin:0}
  h2{font-size:1.125rem;font-weight:600;letter-spacing:-.02em}h3{font-size:.9rem;font-weight:600}
  .provider-header,.method-title,.row-trailing,.row,.header-actions{display:flex;align-items:center;gap:.65rem}
  .provider-header{justify-content:space-between;flex-wrap:wrap}
  .provider-header p,.provider-empty p,.connection-heading p{font-size:.83rem;color:var(--tori-muted-ink);margin-top:.2rem;line-height:1.45}
  .provider-empty{display:flex;align-items:center;justify-content:center;gap:.8rem;color:var(--tori-selected-ink);background:var(--tori-muted);border:1px dashed var(--tori-border);border-radius:var(--tori-radius);padding:1.15rem}
  .provider-list{list-style:none;padding:0;margin:0;display:grid;border-block:1px solid var(--tori-border)}
  .provider-list li+li{border-top:1px solid var(--tori-border)}
  .providers :global(.provider-row){display:flex;justify-content:space-between;gap:.6rem;min-height:3.5rem;width:100%;padding:.6rem .75rem;box-shadow:none;border:0;border-radius:0;background:transparent;color:var(--tori-ink);text-align:left}
  .providers :global(.provider-row:focus-visible){outline-offset:-3px}
  .method-title{min-width:0}.method-title small{display:block;font-size:.73rem;color:var(--tori-muted-ink)}
  .connection-label,.connection-heading h2{overflow-wrap:anywhere}.connection-label{font-weight:500}
  .row-trailing{flex:none}
  .provider-badge{display:inline-flex;font-weight:600;font-size:.68rem;padding:.15rem .45rem;border-radius:1rem;background:var(--tori-muted);color:var(--tori-selected-ink)}
  .provider-badge.enabled{background:var(--tori-selected);color:var(--tori-selected-ink)}
  .connection-panel{display:grid;gap:.85rem;min-width:0}.providers :global(.provider-back){width:fit-content;display:inline-flex;gap:.4rem;align-items:center;background:transparent;color:var(--tori-selected-ink);border:0;box-shadow:none;padding:0 .25rem}
  .connection-heading{display:flex;align-items:center;justify-content:space-between;gap:.7rem;flex-wrap:wrap;padding-block:.3rem}
  .setting-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);align-items:start;gap:1.5rem;border-top:1px solid var(--tori-border);padding-top:.9rem}
  .setting-row p{color:var(--tori-muted-ink);font-size:.82rem;line-height:1.45;margin-top:.25rem}
  .setting-input{display:grid;gap:.45rem;min-width:0;width:100%;max-width:24rem;justify-self:end;text-align:start}
  .setting-input :global(button:not([data-select-trigger])){justify-self:end;width:fit-content;max-width:100%}
  .field-value{font-size:.85rem;overflow-wrap:anywhere}
  .setting-row .check-good{color:var(--tori-selected-ink)}
  .danger-row :global(.provider-danger),:global(.provider-dialog .provider-danger){color:var(--tori-danger-ink);border:1px solid #e7d4cd;background:var(--tori-danger-bg)}
  .visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  @media(max-width:620px){.setting-row{grid-template-columns:minmax(0,1fr);gap:.6rem}.setting-input{max-width:none;justify-self:stretch}.setting-input :global(button:not([data-select-trigger])){justify-self:start}}
  .provider-feedback{border-radius:var(--tori-radius);background:var(--tori-selected);padding:.55rem .65rem;font-size:.85rem}
  .row{flex-wrap:wrap}
  form,fieldset{display:grid;gap:.6rem;min-width:0}
  label{font-size:.83rem;font-weight:600}
  input{box-sizing:border-box;width:100%;padding:.55rem .65rem;border:1px solid var(--tori-field-border);border-radius:.5rem;font:inherit}
  [role="alert"]{color:var(--tori-danger-ink)}
  :global(.provider-icon),:global(.provider-primary){display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-height:2.35rem;font-size:.83rem;cursor:pointer}
  :global(.provider-icon){width:2.35rem;padding:0;border:1px solid var(--tori-border);border-radius:var(--tori-radius);background:var(--tori-surface);color:var(--tori-selected-ink);box-shadow:none}
  :global(.provider-primary){color:var(--tori-surface);background:var(--tori-primary);border:1px solid var(--tori-primary);border-radius:var(--tori-radius);padding:0 .7rem;font-weight:600}
  :global(.provider-dialog){max-width:min(29rem,calc(100vw - 1.5rem));max-height:calc(100dvh - 2rem);overflow:auto}
    :global(.provider-dialog.provider-add-dialog){--add-dialog-top:clamp(.75rem,8dvh,5rem);top:var(--add-dialog-top);transform:translateX(-50%);box-sizing:border-box;display:flex;flex-direction:column;max-height:calc(100dvh - var(--add-dialog-top) - .75rem);overflow:hidden;padding:clamp(.9rem,4dvh,1.5rem)}
  .field :global(.provider-picker){position:static;box-sizing:border-box;width:100%;max-height:min(12rem,28dvh);overflow:auto;overscroll-behavior:contain;border-radius:.5rem;box-shadow:none}
  .add-form{display:flex;flex-direction:column;min-height:0;gap:0}
  .add-fields{display:grid;gap:.8rem;min-height:0;overflow-y:auto;overflow-x:hidden;padding:.3rem;scroll-padding-block:.3rem}
  .field{display:grid;gap:.3rem;min-width:0}
  .field p,.picker-empty,.checked-model{font-size:.8rem;color:var(--tori-muted-ink);line-height:1.4;overflow-wrap:anywhere}
  .picker-empty{padding:.5rem}
  @media(max-height:630px){.field :global(.provider-picker){max-height:min(9.5rem,24dvh)}}
  .dialog-actions{display:flex;flex:none;justify-content:flex-end;gap:.55rem;margin-top:1rem;padding-top:.8rem;border-top:1px solid var(--tori-border)}
  .checked-model{display:block}
  .simulated-check{display:inline-block;margin-inline-start:.45rem;color:var(--tori-muted-ink);font-size:.75rem}
  .select-value{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .setting-input :global([data-select-trigger]){display:flex;justify-content:space-between;align-items:center;gap:.65rem}
  .setting-input :global([data-select-trigger] svg){flex:none;color:var(--tori-muted-ink)}
  .default-summary strong,.connection-heading strong{font-weight:600}
  .entry-step-title{font-size:.875rem;font-weight:600;outline:none}
  .entry-options{display:grid;gap:.45rem}
  .entry-options :global(.entry-choice){width:100%;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.7rem;text-align:left;white-space:normal;min-height:3.25rem;padding:.55rem .7rem;box-shadow:none}
  :global(.entry-choice) strong,:global(.entry-choice) small{display:block}
  :global(.entry-choice) small{margin-top:.15rem;color:var(--tori-muted-ink);line-height:1.3;font-weight:400}
  .dialog-head{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
  .providers :global(.provider-row:hover){background:var(--tori-selected)}
  input{background:var(--tori-canvas);color:var(--tori-ink)}
  @media (hover:hover) and (pointer:fine) and (min-width:701px) {
    .providers :global(.provider-row){min-height:3.1rem;padding-block:.55rem}
    .setting-row{gap:.75rem;padding-top:.75rem}
  }
</style>
