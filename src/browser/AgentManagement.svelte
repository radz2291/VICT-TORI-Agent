<script lang="ts">
  import Archive from '@lucide/svelte/icons/archive';
  import Bot from '@lucide/svelte/icons/bot';
  import Plus from '@lucide/svelte/icons/plus';
  import { AlertDialog } from '@victframework/ui-svelte/catalog/alert-dialog';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Dialog } from '@victframework/ui-svelte/catalog/dialog';
  import { tick } from 'svelte';
  import SettingsNotice from './SettingsNotice.svelte';
  import { AgentManagementError, type AgentAction, type AgentManagementPort, type AgentManagementView, type ManagedAgent } from './agent-management-port';

  let { port, active, selectedId, selectProfile, editorDirty, refreshKey }: {
    port: AgentManagementPort; active: boolean; selectedId?: string;
    selectProfile: (profile: ManagedAgent) => void | Promise<void>; editorDirty: boolean; refreshKey?: symbol;
  } = $props();
  let view = $state.raw<AgentManagementView>();
  let busy = $state(false);
  let error = $state('');
  let notice = $state('');
  let edit = $state.raw<'new' | ManagedAgent>();
  let editOpen = $state(false);
  let title = $state('');
  let instructions = $state('');
  let createRequestId = $state('');
  let removing = $state.raw<ManagedAgent>();
  let removeOpen = $state(false);
  let confirmation = $state('');
  let activeAgents = $derived(view?.profiles.filter(profile => profile.status === 'active') ?? []);
  let archivedAgents = $derived(view?.profiles.filter(profile => profile.status === 'archived') ?? []);

  let operation = 0;
  $effect(() => { refreshKey; if (active) void refresh(); });
  async function refresh() {
    const latest = ++operation;
    try {
      const next = await port.read();
      if (latest === operation) view = next;
    } catch {
      if (latest === operation) error = 'Could not load agents. Try again.';
    }
  }
  async function openInstructions(profile: ManagedAgent) {
    await selectProfile(profile);
    await tick();
    document.getElementById('instructions-title')?.focus();
  }
  async function archive(profile: ManagedAgent) {
    if (await mutate({action:'archive',id:profile.id,revision:profile.revision},
      'Agent archived. Past replies were kept.')) {
      if (selectedId === profile.id && activeAgents[0]) void selectProfile(activeAgents[0]);
    }
  }
  function closeEditor(open: boolean) {
    if (!open) { edit = undefined; title = ''; instructions = ''; createRequestId = ''; }
  }
  function closeRemoval(open: boolean) {
    if (!open) { removing = undefined; confirmation = ''; }
  }

  function editProfile(profile: 'new' | ManagedAgent) {
    edit = profile;
    title = profile === 'new' ? '' : profile.title;
    instructions = '';
    createRequestId = profile === 'new' ? crypto.randomUUID() : '';
    error = '';
    editOpen = true;
  }

  function confirmRemoval(profile: ManagedAgent) {
    removing = profile;
    confirmation = '';
    error = '';
    notice = '';
    removeOpen = true;
  }

  function describeFailure(cause: unknown) {
    if (!(cause instanceof AgentManagementError)) return 'The change could not be saved. Try again.';
    if (cause.status === 404) return 'This agent is no longer available. The list has been refreshed.';
    if (cause.status === 409 && /BUSY|RUN/i.test(cause.code))
      return 'Wait for the agent’s current reply to finish, or stop it from chat.';
    if (cause.status === 409) return 'This agent changed elsewhere or has a reply in progress. Close this dialog and try again.';
    if (cause.status === 400 || cause.status === 413) return 'Check the details you entered and try again.';
    return 'The change could not be saved. Try again.';
  }

  async function mutate(action: AgentAction, message: string) {
    if (busy) return false;
    busy = true;
    error = '';
    notice = '';
    try {
      const result = await port.mutate(action);
      ++operation;
      view = result;
      notice = message;
      return true;
    } catch (cause) {
      const failure = describeFailure(cause);
      if (cause instanceof AgentManagementError && [404, 409].includes(cause.status)) await refresh();
      error = failure;
      return false;
    } finally { busy = false; }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const profile = edit;
    const name = title.trim();
    if (!profile || !name || busy) return;
    if (profile === 'new') {
      if (await mutate({ action: 'create', title: name, instructions, requestId:createRequestId }, 'Agent created.')) editOpen = false;
    } else if (await mutate({ action: 'rename', id: profile.id, revision: profile.revision, title: name }, 'Name updated for future replies.')) {
      const updated = view?.profiles.find(item => item.id === profile.id);
      if (updated && selectedId === updated.id && !editorDirty) void selectProfile(updated);
      editOpen = false;
    }
    if (!editOpen) closeEditor(false);
  }

  async function remove(event: SubmitEvent) {
    event.preventDefault();
    const profile = removing;
    if (!profile || confirmation !== profile.title || busy) return;
    if (await mutate({ action: 'delete', id: profile.id, revision: profile.revision, confirmation }, 'Agent permanently deleted. Past replies were kept.')) {
      if (selectedId === profile.id && activeAgents[0]) void selectProfile(activeAgents[0]);
      removeOpen = false;
      closeRemoval(false);
    }
  }
</script>

<section class="agent-settings" aria-labelledby="agents-title">
  <div class="list-header">
    <div>
      <h2 id="agents-title">Agents</h2>
      <p>Choose who can reply in your conversations and what instructions they follow.</p>
    </div>
    <Button.Root type="button" class="agent-primary" disabled={busy} onclick={() => editProfile('new')}>
      <Plus size={15} aria-hidden="true" /> New agent
    </Button.Root>
  </div>

  {#if view}
    <ul class="agent-list" aria-label="Active agents">
      {#each activeAgents as profile (profile.id)}
        <li>
          <div class="agent-label"><Bot size={17} aria-hidden="true" /><div><strong>{profile.title}</strong>{#if profile.builtin}<small>Built-in</small>{/if}</div></div>
          <div class="actions">
            <Button.Root type="button" aria-label={'Edit instructions for ' + profile.title} aria-pressed={selectedId === profile.id} disabled={busy || editorDirty} onclick={() => openInstructions(profile)}>Instructions</Button.Root>
            {#if !profile.builtin}
              <Button.Root type="button" aria-label={'Rename ' + profile.title} disabled={busy} onclick={() => editProfile(profile)}>Rename</Button.Root>
              <Button.Root type="button" aria-label={'Archive ' + profile.title} disabled={busy || (selectedId === profile.id && editorDirty)} onclick={() => archive(profile)}>Archive</Button.Root>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    <section class="archived" aria-labelledby="agent-archive">
      <h3 id="agent-archive"><Archive size={16} aria-hidden="true" /> Archived</h3>
      {#if archivedAgents.length}
        <ul class="agent-list" aria-label="Archived agents">
          {#each archivedAgents as profile (profile.id)}
            <li>
              <div class="agent-label"><Bot size={17} aria-hidden="true" /><strong>{profile.title}</strong></div>
              <div class="actions">
                <Button.Root type="button" aria-label={'Edit instructions for ' + profile.title} aria-pressed={selectedId === profile.id} disabled={busy || editorDirty} onclick={() => openInstructions(profile)}>Instructions</Button.Root>
                <Button.Root type="button" aria-label={'Rename ' + profile.title} disabled={busy} onclick={() => editProfile(profile)}>Rename</Button.Root>
                <Button.Root type="button" aria-label={'Restore ' + profile.title} disabled={busy} onclick={() => mutate({action:'restore',id:profile.id,revision:profile.revision}, 'Agent restored.')}>Restore</Button.Root>
                <Button.Root type="button" class="agent-danger" aria-label={'Delete ' + profile.title} disabled={busy || (selectedId === profile.id && editorDirty)} onclick={() => confirmRemoval(profile)}>Delete</Button.Root>
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <p>No archived agents.</p>
      {/if}
    </section>
  {:else if !error}
    <p role="status">Loading agents.</p>
  {:else}
    <Button.Root type="button" onclick={refresh}>Reload agents</Button.Root>
  {/if}

  {#if error && !editOpen && !removeOpen}<p role="alert">{error}</p>{/if}
  <SettingsNotice message={notice} dismiss={() => notice = ''} />
</section>

<Dialog.Root bind:open={editOpen} onOpenChange={closeEditor}>
  <Dialog.Portal>
    <Dialog.Overlay />
    <Dialog.Content class="agent-dialog">
      <Dialog.Title>{edit === 'new' ? 'New agent' : 'Rename agent'}</Dialog.Title>
      <Dialog.Description>{edit === 'new' ? 'Give this agent a name and instructions for future replies.' : 'The new name appears on future replies. Past replies keep the name they had.'}</Dialog.Description>
      <form onsubmit={save}>
        <label for="new-agent-name">Name</label>
        <input id="new-agent-name" bind:value={title} required readonly={busy} />
        {#if edit === 'new'}
          <label for="new-agent-instructions">Instructions</label>
          <textarea id="new-agent-instructions" bind:value={instructions} rows="5" readonly={busy} placeholder="For example: Review decisions and flag gaps."></textarea>
        {/if}
        {#if error}<p role="alert">{error}</p>{/if}
        <div class="dialog-actions"><Dialog.Close disabled={busy}>Cancel</Dialog.Close><Button.Root type="submit" class="agent-primary" disabled={busy || !title.trim()}>{edit === 'new' ? 'Create agent' : 'Save name'}</Button.Root></div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<AlertDialog.Root bind:open={removeOpen} onOpenChange={closeRemoval}>
  <AlertDialog.Portal>
    <AlertDialog.Overlay />
    <AlertDialog.Content class="agent-dialog">
      <AlertDialog.Title>Delete {removing?.title ?? 'agent'}?</AlertDialog.Title>
      <AlertDialog.Description>This permanently removes the agent and its instructions from Tori. You can’t restore it. Past conversations and reply labels stay.</AlertDialog.Description>
      <form onsubmit={remove}>
        <label for="delete-agent-confirmation">Type <strong>{removing?.title}</strong> to confirm</label>
        <input id="delete-agent-confirmation" bind:value={confirmation} autocomplete="off" spellcheck={false} required readonly={busy} />
        {#if error}<p role="alert">{error}</p>{/if}
        <div class="dialog-actions"><AlertDialog.Cancel disabled={busy}>Cancel</AlertDialog.Cancel><Button.Root type="submit" class="agent-danger-solid" disabled={busy || confirmation !== removing?.title}>Delete permanently</Button.Root></div>
      </form>
    </AlertDialog.Content>
  </AlertDialog.Portal>
</AlertDialog.Root>

<style>
  .agent-settings{border:1px solid #e4e5df;border-radius:.85rem;background:#fff;padding:1rem 1.15rem;min-width:0}
  .list-header{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:.7rem;margin-bottom:.85rem}
  h2,h3,p{margin:0}
  h2{font-size:1.05rem;letter-spacing:-.025em}
  .list-header p,.archived p{margin-top:.3rem;color:#4b5753;font-size:.82rem;line-height:1.4}
  h3{display:flex;align-items:center;gap:.4rem;font-size:.9rem}
  .agent-list{list-style:none;padding:0;margin:.65rem 0 0;border:1px solid #e4e5df;border-radius:.65rem;overflow:hidden}
  li{display:flex;align-items:center;justify-content:space-between;gap:.65rem;padding:.65rem .7rem;flex-wrap:wrap}
  li+li{border-top:1px solid #e4e5df}
  .agent-label,.actions,.dialog-actions{display:flex;align-items:center;gap:.4rem}
  .agent-label{min-width:0;color:#34453a;font-size:.88rem;overflow-wrap:anywhere}
  .agent-label :global(svg){flex:none}
  .agent-label small{display:block;color:#58635b;font-size:.72rem;margin-top:.1rem}
  .actions{flex-wrap:wrap}
  .actions :global(button){min-height:2.2rem;font-size:.76rem;padding-inline:.55rem}
  .actions :global([aria-pressed="true"]){background:#e8eee7;color:#26362b}
  .archived{margin-top:1rem;padding-top:.85rem;border-top:1px solid #e4e5df}
  :global(.agent-primary){background:#26362b!important;border-color:#26362b!important;color:#fff!important}
  :global(.agent-danger){color:#862f24!important}
  :global(.agent-danger-solid){background:#992d21!important;border-color:#992d21!important;color:#fff!important}
  :global(.agent-dialog){width:min(30rem,calc(100vw - 1.5rem));max-height:calc(100dvh - 1.5rem);overflow:auto;box-sizing:border-box}
  form{display:grid;gap:.55rem;margin-top:.65rem}
  form label{font-size:.85rem;font-weight:600;overflow-wrap:anywhere}
  form input,form textarea{box-sizing:border-box;width:100%;border:1px solid #cbd2c7;border-radius:.55rem;background:#fafbf8;color:#212526;padding:.6rem .65rem;font:inherit}
  form textarea{resize:vertical}
  form input:focus-visible,form textarea:focus-visible{outline:2px solid #37584d;outline-offset:2px}
  .dialog-actions{margin-top:.45rem;justify-content:flex-end;flex-wrap:wrap}
  [role="alert"]{color:#8a250c;font-size:.84rem;margin-top:.5rem}
</style>
