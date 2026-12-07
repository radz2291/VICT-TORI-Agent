<script lang="ts">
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

    {#if providerConnections}<ProviderConnections port={providerConnections} {active} />{/if}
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
    {#if port}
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
    {/if}
  </section>
</ControlScope>

<style>
  .settings{display:grid;gap:1rem}.instructions-card,.model-setting{box-sizing:border-box;border:1px solid #e4e5df;border-radius:.85rem;background:#fff;padding:1rem 1.15rem;min-width:0}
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
