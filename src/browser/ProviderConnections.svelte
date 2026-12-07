<script lang="ts">
  import { untrack } from 'svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import { Checkbox } from '@victframework/ui-svelte/catalog/checkbox';
  import type { ProviderConnectionAction, ProviderConnectionsPort, ProviderConnectionsView, Thinking, Capability } from './provider-connections-port';

  let { port, active = true }: {port: ProviderConnectionsPort; active?: boolean} = $props();
  let view = $state.raw<ProviderConnectionsView>();
  let available = $state<boolean>();
  let busy = $state(false);
  let notice = $state('');
  let error = $state('');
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
    testModel = '';
    const chosen = from?.defaultSelection?.connectionId === id ? from?.defaultSelection : undefined;
    defaultModel = chosen?.modelId ?? '';
    modeId = chosen?.modeId ?? '';
    thinking = chosen?.thinking ?? '';
    tools = [...(chosen?.tools ?? [])];
    confirmRemove = '';
  }

  async function load() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const next = await port.read();
      view = next;
      available = !!next;
      if (next) selectConnection(selectedId || next.defaultSelection?.connectionId || '', next);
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
    const viewBefore = new Set(view.connections.map(item=>item.id));
    busy = true;
    notice = '';
    error = '';
    try {
      const result = await port.mutate(revision, action);
      view = result.view;
      const added = action.action==='add' ? result.view.connections.find(item=>!viewBefore.has(item.id)) : undefined;
      selectConnection(added?.id ?? selectedId, result.view);
      if (action.action === 'add') { addLabel = ''; addRouteId = ''; addModels = []; }
      notice = result.check ? ({
        passed: 'Connection test passed.',
        'invalid-credential': 'The provider did not accept this credential.',
        unsupported: 'This connection does not support a test for that model.',
        unavailable: 'The provider could not be reached for testing.',
      })[result.check] : result.cleanup === 'pending'
        ? 'Connection removed. Credential cleanup is pending.'
        : 'Provider settings updated.';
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
  <section aria-labelledby="provider-connections-title">
    <h2 id="provider-connections-title">Provider connections</h2>
    <p>Connect a model for your next message. A response already running keeps its settings.</p>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <div><Button.Root type="button" onclick={load} disabled={busy}>Reload connections</Button.Root></div>
    {#if view.canSignIn && port.beginSignIn}
      <div><Button.Root type="button" onclick={signIn} disabled={busy}>Connect ChatGPT plan</Button.Root></div>
    {/if}
    {#if manualRoutes.length}
      <details>
        <summary>Add a provider connection</summary>
        <form onsubmit={add}>
          <label for="provider-label">Connection name</label>
          <input id="provider-label" bind:value={addLabel} required />
          <label for="provider-route">Provider route</label>
          <Select.Root type="single" value={addRouteId} onValueChange={(id) => { addRouteId=id; addModels=[]; }} disabled={busy}>
            <Select.Trigger id="provider-route">{addRoute ? providerLabel(addRoute.id) : 'Choose a provider route'}</Select.Trigger>
            <Select.Portal><Select.Content>{#each manualRoutes as route (route.id)}
              <Select.Item value={route.id} label={providerLabel(route.id)}>{providerLabel(route.id)}</Select.Item>
            {/each}</Select.Content></Select.Portal>
          </Select.Root>
          {#if addRoute}
            <label for="provider-add-models">Allowed models</label>
            <Select.Root type="multiple" bind:value={addModels} disabled={busy}>
              <Select.Trigger id="provider-add-models">{addModels.join(', ') || 'Choose models'}</Select.Trigger>
              <Select.Portal><Select.Content>{#each addRoute.models as model (model.id)}
                <Select.Item value={model.id} label={model.id}>{model.id}</Select.Item>
              {/each}</Select.Content></Select.Portal>
            </Select.Root>
          {/if}
          <label for="provider-secret">{addRoute?.id==='openai-api'?'API key':'Provider credential'}</label>
          <input id="provider-secret" bind:this={addSecret} type="password" autocomplete="new-password" spellcheck="false" required />
          <Button.Root type="submit" disabled={busy || !addRoute || !addModels.length}>Add connection</Button.Root>
        </form>
      </details>
    {/if}
    {#if view.connections.length}
      <label for="provider-connection">Manage connection</label>
      <Select.Root type="single" value={selectedId} onValueChange={id => selectConnection(id)} disabled={busy}>
        <Select.Trigger id="provider-connection">{connection?.label ?? 'Choose a connection'}</Select.Trigger>
        <Select.Portal><Select.Content>{#each view.connections as item (item.id)}
          <Select.Item value={item.id} label={item.label}>{item.label}{item.enabled ? '' : ' (disabled)'}</Select.Item>
        {/each}</Select.Content></Select.Portal>
      </Select.Root>
      {#if connection}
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
        <details>
          <summary>Models, credential and test</summary>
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
        </details>
        {#if connection.enabled && view.modes.length}
          <details>
            <summary>Default for new turns</summary>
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
          </details>
        {/if}
      {/if}
    {/if}
  </section>
{:else if active && available !== false && error}
  <p role="alert">{error}</p>
  <Button.Root type="button" onclick={load} disabled={busy}>Retry provider settings</Button.Root>
{/if}

<style>
  section,details,form,fieldset{display:grid;gap:.65rem}
  section{min-width:0;border:1px solid #e4e5df;border-radius:.85rem;background:#fff;padding:1rem 1.15rem}
  h2{font-size:1rem;letter-spacing:-.015em}section>p:not([role]){font-size:.88rem;color:#666962}summary{cursor:pointer;width:fit-content;font-weight:600;padding-block:.35rem}
  details[open] > summary{margin-block-end:.65rem}
  details > :global(:not(summary)){margin-block-end:.35rem}
  h2,p{margin:0}
  .row{display:flex;align-items:center;flex-wrap:wrap;gap:.5rem}
  input{box-sizing:border-box;width:100%;padding:.55rem;border:1px solid #727973;border-radius:.35rem;font:inherit}
  [role="alert"]{color:#8a250c}
</style>