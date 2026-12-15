<script lang="ts">
  import ToolSettings from './ToolSettings.svelte';
  import type {ToolSettingsPort} from './tool-settings-port';
  import SkillInventorySettings from './SkillInventorySettings.svelte';
  import type {SkillInventoryPort} from './skill-inventory-port';
  import WorkingMemorySettings from './WorkingMemorySettings.svelte';
  import type {WorkingMemoryPort} from './working-memory-port';
  import { Tabs } from '@victframework/ui-svelte/catalog/tabs';
  import Puzzle from '@lucide/svelte/icons/puzzle';
  import Stage02Extensions from './Stage02Extensions.svelte';
  import type { Stage02Port } from './stage02-port';
  import Bot from '@lucide/svelte/icons/bot';
  import Plug from '@lucide/svelte/icons/plug';
  import AgentManagement from './AgentManagement.svelte';
  import type { AgentManagementPort, ManagedAgent } from './agent-management-port';
  import SettingsNotice from './SettingsNotice.svelte';
  import ProviderConnections from './ProviderConnections.svelte';
  import type { ProviderConnectionsPort } from './provider-connections-port';
  import { onMount } from 'svelte';
  import { ControlScope } from '@victframework/ui-svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import type { ModelSelectionView } from './port';
  import NativeDraftSave from './NativeDraftSave.svelte';
  import type { InstructionsDraft, InstructionsPort, NativeDraftDocument } from './instructions-port';

  interface Props {
    readonly port?: InstructionsPort;
    readonly agentProfiles?: readonly {id:string;title:string}[];
    readonly agentInstructions?: (id:string)=>InstructionsPort;
    readonly agentManagement?: AgentManagementPort;
    readonly toolSettings?:ToolSettingsPort;
    readonly skillInventory?:SkillInventoryPort;
    readonly workingMemory?:WorkingMemoryPort;
    readonly memorySession?:string;
    readonly memoryAgent?:string;
    readonly providerConnections?: ProviderConnectionsPort;
    readonly stage02?: Stage02Port;
    readonly onExtensionActivation?: () => void;
    readonly active?: boolean;
    readonly simulated?: boolean;
    readonly blockAccountSignIn?:boolean;
    readonly modelSelection?: ModelSelectionView;
    readonly selectModel?: (id: string, revision: number) => Promise<void>;
  }
  let { port:globalPort, modelSelection, selectModel, providerConnections, active, simulated, blockAccountSignIn, agentProfiles, agentInstructions, agentManagement, toolSettings, skillInventory, workingMemory, memorySession, memoryAgent, stage02, onExtensionActivation }: Props = $props();
  let selectedProfile=$state<string>();
  let agentsRefresh=$state<symbol>();
  let managedProfile=$state.raw<ManagedAgent>();
  let profile=$derived(managedProfile??agentProfiles?.find(agent=>agent.id===selectedProfile)??agentProfiles?.[0]);
  let legacyDraft=$state('');
  let port=$derived(profile&&agentInstructions?agentInstructions(profile.id):globalPort);
  let section = $state('models');
  $effect(() => {
    if (!providerConnections && !modelSelection && section === 'models') {
      if (port) section = 'instructions';
      else if (stage02) section = 'extensions';
    }
  });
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
  let nativeDraft = $state.raw<NativeDraftDocument>();
  let draft = $state('');
  let busy = $state(false);
  let applying = $state(false);
  let conflict = $state(false);
  let notice = $state('');
  let error = $state('');
  let mounted = true;
  let dirty = $derived(saved !== undefined && saved.instructions !== draft);
  // The Settings revision also changes when providers change. Do not infer a
  // different applied draft merely from two unequal revision numbers.
  let confirmedApplied = $state<{revision:number; text:string}>();
  let appliedThisText = $derived(!!saved && saved.appliedInstructionsRevision !== undefined &&
    (saved.draftApplied ?? (saved.revision === saved.appliedInstructionsRevision ||
      (confirmedApplied?.revision === saved.appliedInstructionsRevision &&
        confirmedApplied?.text === saved.instructions))));
  let isBuiltIn = $derived(!managedProfile || managedProfile.builtin);
  let instructionStatus = $derived(dirty ? 'Unsaved changes' :
    appliedThisText ? 'Active' : saved?.appliedInstructionsRevision !== undefined ? 'Applied version active' :
    saved?.instructions ? 'Draft saved' : 'No instructions');

  onMount(() => {
    mounted = true;
    if (port && !agentManagement) void reload();
    if (agentProfiles && globalPort) void globalPort.read().then(value=>{if(mounted)legacyDraft=value.instructions;},()=>undefined);
    return () => { mounted = false; };
  });

  async function selectProfile(id:string){
    if(busy||dirty||profile?.id===id||!agentProfiles?.some(item=>item.id===id))return;
    selectedProfile=id; saved=undefined; nativeDraft=undefined; confirmedApplied=undefined; draft=''; conflict=false;
    await reload();
  }

  async function selectManagedProfile(next: ManagedAgent) {
    if (busy || dirty) return;
    if (next.id === profile?.id && next.revision === saved?.revision) { managedProfile = next; return; }
    managedProfile = next;
    selectedProfile = next.id;
    saved = undefined; nativeDraft=undefined; confirmedApplied = undefined; draft = ''; conflict = false;
    await reload();
  }

  function closeManagedProfile(){
    managedProfile=undefined; selectedProfile=undefined; saved=undefined; nativeDraft=undefined;
    confirmedApplied=undefined; draft=''; conflict=false; notice=''; error='';
  }

  async function useBuiltIn(){
    const editor=port;
    if(!editor?.apply || !saved || busy || dirty || (agentManagement&&!nativeDraft))return;
    busy=true;
    error=''; notice='';
    try{
      const cleared=await editor.save({revision:saved.revision,instructions:''},nativeDraft?.generation);
      if(cleared.state!=='saved'){conflict=true;return;}
      const applied=await editor.apply(cleared.draft.revision);
      if(applied.state!=='saved'){conflict=true;return;}
      saved=applied.draft;draft='';notice='Built-in instructions restored.';
      if(saved.appliedInstructionsRevision!==undefined)
        confirmedApplied={revision:saved.appliedInstructionsRevision,text:''};
    }catch{error='Could not restore the built-in instructions. Reload the saved draft before trying again.';}
    finally{if(mounted)busy=false;}
  }

  async function reload() {
    if (!port || busy) return;
    busy = true;
    notice = '';
    error = '';
    try {
      const next = await port.read();
      if (!mounted) return;
      saved = next;
      nativeDraft = next.nativeDraft;
      if (next.appliedInstructionsRevision !== undefined && (next.draftApplied ?? next.appliedInstructionsRevision === next.revision))
        confirmedApplied = { revision: next.appliedInstructionsRevision, text: next.instructions };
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
        if (result.draft.appliedInstructionsRevision !== undefined)
          confirmedApplied = { revision: result.draft.appliedInstructionsRevision, text: result.draft.instructions };
        draft = result.draft.instructions;
        notice = 'Instructions applied.';
        agentsRefresh = Symbol();
      }
    } catch {
      if (mounted) error = 'Could not apply the saved instructions. Try again.';
    } finally {
      if (mounted) { applying = false; busy = false; }
    }
  }

  function legacySubmit(event:SubmitEvent){
    event.preventDefault();
    if(!agentManagement)void saveDraft();
  }

  async function saveDraft(generation?:string):Promise<boolean> {
    if (!port || !saved || busy || conflict || !dirty ||
        (agentManagement && (!nativeDraft || generation!==nativeDraft.generation))) return false;
    busy = true;
    notice = '';
    error = '';
    try {
      const result = await port.save({ revision: saved.revision, instructions: draft },generation);
      if (!mounted) return false;
      if (result.state === 'conflict') {
        conflict = true;
        error = 'The saved draft changed elsewhere. Your edits are still here. Copy them before loading the saved draft.';
        return false;
      } else {
        saved = result.draft;
        draft = result.draft.instructions;
        notice = 'Draft saved.';
        agentsRefresh = Symbol();
        return true;
      }
    } catch {
      if (mounted) error = 'Could not save the draft. Your edits are still here.';
      return false;
    } finally {
      if (mounted) busy = false;
    }
  }
</script>

<ControlScope>
  <section class="settings" aria-label="Workspace settings">

    <Tabs.Root bind:value={section}>
      <Tabs.List aria-label="Settings sections" class="settings-tabs">
        {#if providerConnections || modelSelection}
          <Tabs.Trigger value="models"><Plug size={16} aria-hidden="true" /> Models &amp; providers</Tabs.Trigger>
        {/if}
        {#if port}
          <Tabs.Trigger value="instructions"><Bot size={16} aria-hidden="true" /> {agentProfiles?'Agents':'Agent instructions'}</Tabs.Trigger>
        {/if}
        {#if stage02}<Tabs.Trigger value="extensions"><Puzzle size={16} aria-hidden="true" /> Extensions</Tabs.Trigger>{/if}
        {#if toolSettings}<Tabs.Trigger value="tools">Tools</Tabs.Trigger>{/if}
        {#if skillInventory}<Tabs.Trigger value="skills">Skills</Tabs.Trigger>{/if}
        {#if workingMemory}<Tabs.Trigger value="memory">Knowledge &amp; memory</Tabs.Trigger>{/if}
      </Tabs.List>
      {#if providerConnections || modelSelection}
        <Tabs.Content value="models" forceMount hidden={section !== 'models'} class="settings-panel">
          {#if providerConnections}<ProviderConnections port={providerConnections} active={!!active && section==='models'} {simulated} {blockAccountSignIn} />{/if}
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
          {#if agentManagement}
            <AgentManagement port={agentManagement} active={!!active && section === 'instructions'}
              selectedId={managedProfile?.id} selectProfile={selectManagedProfile} closeProfile={closeManagedProfile}
              editorDirty={dirty} editorBusy={busy} refreshKey={agentsRefresh}>
              {#snippet editor()}{@render instructionEditor()}{/snippet}
            </AgentManagement>
          {:else}{@render instructionEditor()}{/if}
        </Tabs.Content>
      {/if}
      {#if toolSettings}
        <Tabs.Content value="tools" forceMount hidden={section !== 'tools'} class="settings-panel">
          <ToolSettings port={toolSettings} active={!!active && section === 'tools'} />
        </Tabs.Content>
      {/if}
      {#if skillInventory}
        <Tabs.Content value="skills" forceMount hidden={section !== 'skills'} class="settings-panel">
          <SkillInventorySettings port={skillInventory} active={!!active && section === 'skills'} />
        </Tabs.Content>
      {/if}
      {#if workingMemory && memorySession && memoryAgent}
        <Tabs.Content value="memory" forceMount hidden={section !== 'memory'} class="settings-panel">
          <WorkingMemorySettings port={workingMemory} sessionId={memorySession} agent={memoryAgent} active={!!active && section === 'memory'} />
        </Tabs.Content>
      {/if}
      {#if stage02}
        <Tabs.Content value="extensions" class="settings-panel">
          <Stage02Extensions port={stage02} active={!!active && section === 'extensions'} onActivation={onExtensionActivation} />
        </Tabs.Content>
      {/if}
    </Tabs.Root>
  </section>
</ControlScope>

{#snippet instructionEditor()}
          <section class="instructions-card" class:managed={!!agentManagement} aria-labelledby="instructions-title">
            <div class="instruction-header">
              <div>
                <h2 id="instructions-title">{agentManagement ? 'Instructions' : profile ? profile.title + ' instructions' : 'Agent instructions'}</h2>
                {#if profile && agentProfiles && !agentManagement}
                  <Select.Root type="single" value={profile.id} onValueChange={selectProfile} disabled={busy || dirty}>
                    <Select.Trigger aria-label="Agent to configure">{profile.title}</Select.Trigger>
                    <Select.Portal><Select.Content>
                      {#each agentProfiles as item (item.id)}<Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>{/each}
                    </Select.Content></Select.Portal>
                  </Select.Root>
                {/if}
                <p id="draft-scope">{profile ? 'Applies only to '+profile.title+' in future replies across its chats. '+(managedProfile?.status==='archived'?'Restore this agent to use it in chat.':'Save a draft, then apply it.') : saved?.canApply ? 'Guide how Tori responds. Applied instructions stay in use until you apply a different version.' : 'Save a draft for later. This workspace cannot apply it to replies.'}</p>
              </div>
              {#if saved}<span class="instruction-status" class:instruction-active={appliedThisText && !dirty}>{profile&&isBuiltIn&&appliedThisText&&!saved.instructions?'Built-in':instructionStatus}</span>{/if}
            </div>
            {#if saved}
              <form onsubmit={legacySubmit}>
                <label class="sr-only" for="agent-instructions">{profile?.title??"Tori"} instructions</label>
                <textarea id="agent-instructions" aria-describedby="draft-scope" bind:value={draft} maxlength={32768} rows="8"
                  placeholder="For example: Keep replies concise and explain trade-offs." readonly={busy}></textarea>
                <div class="instruction-footer">
                  <p>{conflict ? 'Your edits are still here.' :
                    dirty ? (saved.appliedInstructionsRevision !== undefined ? 'Your applied instructions are unchanged.' : 'Save this draft before applying it.') :
                    appliedThisText ? 'Used for new replies.' :
                    saved.appliedInstructionsRevision !== undefined ? 'Apply the saved text to replace the active version.' :
                    saved.instructions ? (saved.canApply ? 'The draft does not affect replies until you apply it.' : 'This draft is saved locally.') : 'Write instructions to get started.'}</p>
                  <div class="actions">
                    {#if profile && isBuiltIn && saved.appliedInstructionsRevision!==undefined && !dirty && !conflict &&
                        !(appliedThisText && !saved.instructions)}
                      <Button.Root type="button" onclick={useBuiltIn} disabled={busy||!!agentManagement&&!nativeDraft}>Restore built-in</Button.Root>
                    {/if}
                    {#if conflict}
                      <Button.Root type="button" onclick={reload} disabled={busy}>Discard edits and load saved draft</Button.Root>
                    {:else if dirty}
                      {#if agentManagement}
                        {#if nativeDraft && managedProfile}
                          <NativeDraftSave document={nativeDraft} agentId={managedProfile.id} revision={saved.revision}
                            instructions={draft} {busy} onSave={saveDraft} />
                        {:else}
                          <p role="status">Save is unavailable for this release. Your edits are still here.</p>
                        {/if}
                      {:else}
                        <Button.Root type="submit" class="instruction-primary" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</Button.Root>
                      {/if}
                    {:else if saved.canApply && port?.apply && !appliedThisText && (saved.instructions || saved.appliedInstructionsRevision !== undefined)}
                      <Button.Root type="button" class="instruction-primary" onclick={apply} disabled={busy} aria-label="Apply saved instructions">
                        {applying ? 'Applying…' : 'Apply to future replies'}
                      </Button.Root>
                    {/if}
                  </div>
                </div>
              </form>
            {:else if busy}
              <p role="status">Loading instructions.</p>
            {:else}
              <Button.Root type="button" onclick={reload}>Try again</Button.Root>
            {/if}
            {#if error}<p role="alert">{error}</p>{/if}
            <SettingsNotice message={notice} dismiss={() => notice = ''} />
            {#if profile && legacyDraft}
              <details><summary>Previous shared draft (not active)</summary><pre class="legacy-draft">{legacyDraft}</pre></details>
            {/if}
          </section>
{/snippet}

<style>
    .settings{display:grid;gap:1.15rem}
  .settings :global(.settings-tabs){display:flex;gap:.35rem;border-bottom:1px solid var(--tori-border);margin-bottom:1.4rem;overflow-x:auto;background:transparent;padding:0}
  .settings :global(.settings-tabs [data-tabs-trigger]){display:inline-flex;gap:.45rem;align-items:center;justify-content:center;min-height:2.6rem;width:auto;flex:none;padding:.55rem .75rem;border:0;border-radius:.45rem .45rem 0 0;background:transparent;box-shadow:none;color:var(--tori-muted-ink);font-size:.84rem;white-space:nowrap}
  .settings :global(.settings-tabs [data-state="active"]){box-shadow:inset 0 -2px var(--tori-primary);color:var(--tori-selected-ink);font-weight:600}
  .settings :global(.settings-panel:not([hidden])){display:grid;gap:.8rem;min-width:0}
  @media(max-width:420px){.settings :global(.settings-tabs [data-tabs-trigger]){font-size:.8rem;padding-inline:.55rem}}
  .legacy-draft{white-space:pre-wrap;overflow-wrap:anywhere;}
  .instructions-card,.model-setting{box-sizing:border-box;min-width:0;padding:.5rem 0;background:transparent}
  h2{margin:0;font-size:1rem;letter-spacing:-.015em}
  .instruction-header{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:.55rem 1rem;margin-bottom:.95rem}
  .instructions-card.managed{padding:0;border:0;border-radius:0}
  #draft-scope{color:var(--tori-muted-ink);margin:.35rem 0 0;font-size:.84rem;line-height:1.45}
  .instruction-status{display:inline-flex;align-items:center;min-height:1.45rem;padding:.1rem .5rem;border-radius:1rem;background:var(--tori-muted);color:var(--tori-selected-ink);font-size:.73rem;font-weight:600;white-space:nowrap}
  .instruction-active{background:var(--tori-selected);color:var(--tori-selected-ink)}
  .instruction-footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.55rem 1rem;min-height:2.25rem}
  .instruction-footer p{margin:0;color:var(--tori-muted-ink);font-size:.8rem;line-height:1.4}
  .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .actions :global(.instruction-primary){min-height:2.25rem;background:var(--tori-primary);border-color:var(--tori-primary);color:var(--tori-on-primary);padding-inline:.85rem;font-size:.83rem}
  .model-setting{display:grid;justify-items:start;gap:.5rem;padding-block:.85rem;border-top:1px solid var(--tori-border)}
  .model-setting p{margin:0;color:var(--tori-muted-ink)}
  form{display:grid;gap:.65rem}
  textarea{box-sizing:border-box;width:100%;min-height:9rem;resize:vertical;padding:.8rem;border:1px solid var(--tori-field-border);border-radius:var(--tori-radius);background:var(--tori-muted);color:var(--tori-ink);font:inherit}
  textarea:focus-visible{outline:2px solid var(--tori-focus);outline-offset:2px}
  .actions{display:flex;flex-wrap:wrap;gap:.5rem}
  [role="alert"]{color:var(--tori-danger-ink)}
</style>
