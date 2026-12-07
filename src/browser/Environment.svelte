<script lang="ts">
  import { Tabs } from '@victframework/ui-svelte/catalog/tabs';
  import Bot from '@lucide/svelte/icons/bot';
  import Plug from '@lucide/svelte/icons/plug';
  import ProviderConnections from './ProviderConnections.svelte';
  import type { ProviderConnectionsPort } from './provider-connections-port';
  import { onMount } from 'svelte';
  import { ControlScope } from '@victframework/ui-svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import type { ModelSelectionView } from './port';
  import type { InstructionsDraft, InstructionsPort } from './instructions-port';

  interface Props {
    readonly port?: InstructionsPort;
    readonly providerConnections?: ProviderConnectionsPort;
    readonly active?: boolean;
    readonly modelSelection?: ModelSelectionView;
    readonly selectModel?: (id: string, revision: number) => Promise<void>;
  }
  let { port, modelSelection, selectModel, providerConnections, active }: Props = $props();
  let section = $state('models');
  $effect(() => { if(!providerConnections && !modelSelection && port) section='instructions'; });
  let savingModel = $state(false);
  let modelError = $state('');
  let currentModel = $derived(modelSelection?.models.find(model => model.id === modelSelection.selectedModelId));

  async function chooseModel(id: string) {
    const selection = modelSelection;
    const choose = selectModel;
    if (!selection || !choose || savingModel || !id || id === selection.selectedModelId ||
      !selection.models.some(model => model.id === id)) return;
    savingModel = true;
    modelError = '';
    try {
      await choose(id, selection.revision);
    } catch {
      if (mounted) modelError = 'Could not change the model. Check the current selection and try again.';
    } finally {
      if (mounted) savingModel = false;
    }
  }
  let saved = $state.raw<InstructionsDraft>();
  let draft = $state('');
  let busy = $state(false);
  let applying = $state(false);
  let conflict = $state(false);
  let notice = $state('');
  let error = $state('');
  let mounted = true;
  let dirty = $derived(saved !== undefined && saved.instructions !== draft);

  onMount(() => {
    mounted = true;
    if (port) void reload();
    return () => { mounted = false; };
  });

  async function reload() {
    if (!port || busy) return;
    busy = true;
    notice = '';
    error = '';
    try {
      const next = await port.read();
      if (!mounted) return;
      saved = next;
      draft = next.instructions;
      conflict = false;
    } catch {
      if (mounted) error = 'Could not load the saved draft. Try again.';
    } finally {
      if (mounted) busy = false;
    }
  }

  async function apply() {
    if (!port?.apply || !saved?.canApply || busy || conflict || dirty) return;
    const revision = saved.revision;
    busy = true;
    applying = true;
    notice = '';
    error = '';
    try {
      const result = await port.apply(revision);
      if (!mounted) return;
      if (result.state === 'conflict') {
        conflict = true;
        error = 'The saved draft changed elsewhere. Reload it before applying.';
      } else {
        saved = result.draft;
        draft = result.draft.instructions;
        notice = 'Saved instructions applied. The next turn uses them.';
      }
    } catch {
      if (mounted) error = 'Could not apply the saved instructions. Try again.';
    } finally {
      if (mounted) { applying = false; busy = false; }
    }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!port || !saved || busy || conflict || !dirty) return;
    busy = true;
    notice = '';
    error = '';
    try {
      const result = await port.save({ revision: saved.revision, instructions: draft });
      if (!mounted) return;
      if (result.state === 'conflict') {
        conflict = true;
        error = 'The saved draft changed elsewhere. Your edits are still here. Copy them before loading the saved draft.';
      } else {
        saved = result.draft;
        draft = result.draft.instructions;
        notice = 'Draft saved.';
      }
    } catch {
      if (mounted) error = 'Could not save the draft. Your edits are still here.';
    } finally {
      if (mounted) busy = false;
    }
  }
</script>

<ControlScope>
  <section class="settings" aria-label="Workspace settings">
    <div class="settings-intro">
      <h2>Workspace settings</h2>
      <p>Choose the models Tori can use and how it should work with you.</p>
    </div>
    <Tabs.Root bind:value={section}>
      <Tabs.List aria-label="Settings sections" class="settings-tabs">
        {#if providerConnections || modelSelection}
          <Tabs.Trigger value="models"><Plug size={16} aria-hidden="true" /> Models &amp; providers</Tabs.Trigger>
        {/if}
        {#if port}
          <Tabs.Trigger value="instructions"><Bot size={16} aria-hidden="true" /> Agent instructions</Tabs.Trigger>
        {/if}
      </Tabs.List>
      {#if providerConnections || modelSelection}
        <Tabs.Content value="models" forceMount hidden={section !== 'models'} class="settings-panel">
          {#if providerConnections}<ProviderConnections port={providerConnections} active={!!active && section==='models'} />{/if}
    {#if modelSelection}
      <div class="model-setting">
        <label for="environment-model">Model</label>
        <Select.Root type="single" value={currentModel?.id ?? ''} onValueChange={chooseModel}
          disabled={savingModel || !selectModel || !modelSelection.models.length}>
          <Select.Trigger id="environment-model" aria-describedby="environment-model-help">
            {currentModel?.title ?? 'Choose a model'}
          </Select.Trigger>
          <Select.Portal>
            <Select.Content>
              {#each modelSelection.models as model (model.id)}
                <Select.Item value={model.id} label={model.title}>{model.title}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Portal>
        </Select.Root>
        <p id="environment-model-help">Applies to the next message. A response already running keeps its model.</p>
        {#if savingModel}<p role="status">Changing model.</p>{/if}
        {#if modelError}<p role="alert">{modelError}</p>{/if}
      </div>
    {/if}
        </Tabs.Content>
      {/if}
      {#if port}
        <Tabs.Content value="instructions" forceMount hidden={section !== 'instructions'} class="settings-panel">
    <section class="instructions-card" aria-labelledby="instructions-title"><h2 id="instructions-title">Agent instructions</h2>
    <p id="draft-scope">
      {saved?.canApply ? 'Save edits as a draft. Apply the saved draft to use it on the next turn.' :
        "Instructions are saved locally as a draft. They aren't applied to a live model yet."}
    </p>
    {#if saved}
      <form onsubmit={save}>
        <label for="agent-instructions">Tori instructions</label>
        <textarea id="agent-instructions" aria-describedby="draft-scope" bind:value={draft} maxlength={32768} rows="9" readonly={busy}></textarea>
        <div class="actions">
          <Button.Root type="submit" disabled={busy || conflict || !dirty}>{busy && !conflict ? 'Saving…' : 'Save draft'}</Button.Root>
          {#if saved.canApply && port.apply}
            <Button.Root type="button" onclick={apply} disabled={busy || conflict || dirty}>
              {applying ? 'Applying.' : 'Apply saved instructions'}
            </Button.Root>
          {/if}
          {#if conflict}
            <Button.Root type="button" onclick={reload} disabled={busy}>Discard edits and load saved draft</Button.Root>
          {/if}
        </div>
      </form>
    {:else if busy}
      <p role="status">Loading instructions…</p>
    {:else}
      <Button.Root type="button" onclick={reload}>Try again</Button.Root>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
    </section>
        </Tabs.Content>
      {/if}
    </Tabs.Root>
  </section>
</ControlScope>

<style>
    .settings{display:grid;gap:1.15rem}
  .settings-intro h2{font-size:clamp(1.55rem,4vw,2rem);letter-spacing:-.05em;font-weight:650}
  .settings-intro p{margin:.35rem 0 0;color:#62675f;font-size:.9rem;line-height:1.45}
  .settings :global(.settings-tabs){display:flex;gap:.35rem;border-bottom:1px solid #e2e5dd;margin-bottom:1rem;overflow-x:auto;background:transparent;padding:0}
  .settings :global(.settings-tabs [data-tabs-trigger]){display:inline-flex;gap:.45rem;align-items:center;justify-content:center;min-height:2.6rem;width:auto;flex:none;padding:.55rem .75rem;border:0;border-radius:.45rem .45rem 0 0;background:transparent;box-shadow:none;color:#646961;font-size:.84rem;white-space:nowrap}
  .settings :global(.settings-tabs [data-state="active"]){box-shadow:inset 0 -2px #34483a;color:#243127;font-weight:650}
  .settings :global(.settings-panel:not([hidden])){display:grid;gap:.8rem;min-width:0}
  @media(max-width:420px){.settings-intro p{max-width:34ch}.settings :global(.settings-tabs [data-tabs-trigger]){font-size:.8rem;padding-inline:.55rem}}
  .instructions-card,.model-setting{box-sizing:border-box;border:1px solid #e4e5df;border-radius:.85rem;background:#fff;padding:1rem 1.15rem;min-width:0}
  h2{margin:0;font-size:1rem;letter-spacing:-.015em}
  #draft-scope{color:#4b5753;margin:.45rem 0 1.3rem}
  .model-setting{display:grid;justify-items:start;gap:.5rem;padding-block:.85rem}
  .model-setting p{margin:0;color:#4b5753}
  form{display:grid;gap:.65rem}
  label{font-weight:600}
  textarea{box-sizing:border-box;width:100%;min-height:9rem;resize:vertical;padding:.8rem;border:1px solid #727973;border-radius:.45rem;background:#fff;color:#212526;font:inherit}
  textarea:focus-visible{outline:2px solid #37584d;outline-offset:2px}
  .actions{display:flex;flex-wrap:wrap;gap:.5rem}
  [role="alert"]{color:#8a250c}
</style>
