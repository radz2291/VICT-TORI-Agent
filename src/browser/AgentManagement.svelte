<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Archive from '@lucide/svelte/icons/archive';
  import Bot from '@lucide/svelte/icons/bot';
  import Plus from '@lucide/svelte/icons/plus';
  import { AlertDialog } from '@victframework/ui-svelte/catalog/alert-dialog';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Dialog } from '@victframework/ui-svelte/catalog/dialog';
  import { tick, type Snippet } from 'svelte';
  import SettingsNotice from './SettingsNotice.svelte';
  import { AgentManagementError, type AgentAction, type AgentManagementPort, type AgentManagementView, type ManagedAgent } from './agent-management-port';

  let { port, active, selectedId, selectProfile, closeProfile, editor, editorDirty, editorBusy, refreshKey }: {
    port: AgentManagementPort; active: boolean; selectedId?:string; closeProfile:()=>void; editor:Snippet;
    selectProfile: (profile: ManagedAgent) => void | Promise<void>; editorDirty: boolean; editorBusy:boolean; refreshKey?: symbol;
  } = $props();
  let selected=$derived(view?.profiles.find(profile=>profile.id===selectedId));
  let discardOpen=$state(false);
  let heading=$state<HTMLHeadingElement>();
  let listRoot=$state<HTMLElement>();
  let backButton=$state<HTMLButtonElement|null>(null);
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
    error=''; notice='';
    const loading=selectProfile(profile);
    await tick();
    heading?.focus();
    await loading;
  }
  async function returnToList() {
    const id=selectedId;
    closeProfile(); discardOpen=false; error='';
    await tick();
    (listRoot?.querySelector<HTMLElement>('[data-agent="'+CSS.escape(id??'')+'"]') ??
      listRoot?.querySelector<HTMLElement>('#agents-title'))?.focus();
  }
  function back(){
    if(editorBusy||busy)return;
    if(editorDirty){discardOpen=true;return;}
    void returnToList();
  }
  async function changeStatus(profile: ManagedAgent) {
    const archive=profile.status==='active';
    if (await mutate({action:archive?'archive':'restore',id:profile.id,revision:profile.revision},
      archive?'Agent archived. Past replies were kept.':'Agent restored.')) {
      const next=view?.profiles.find(item=>item.id===profile.id);
      if(next)await selectProfile(next);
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
      removeOpen = false;
      closeRemoval(false);
      await returnToList();
    }
  }
</script>

{#snippet rows(profiles:ManagedAgent[], label:string)}
  <ul class="agent-list" aria-label={label}>
    {#each profiles as item (item.id)}
      <li>
        <Button.Root type="button" class="agent-row" data-agent={item.id} onclick={() => openInstructions(item)} disabled={busy||editorBusy}>
          <span class="agent-label"><Bot size={16} aria-hidden="true" /><span><strong>{item.title}</strong><small>{item.builtin?'Built-in agent':'Custom agent'}</small></span></span>
          <span class="row-trailing"><span class="agent-badge" class:enabled={item.status==='active'}>{item.status==='active'?'Active':'Archived'}</span><ChevronRight size={16} aria-hidden="true" /></span>
        </Button.Root>
      </li>
    {/each}
  </ul>
{/snippet}

{#if selectedId}
  <section class="agent-settings agent-detail" aria-label="Agent details">
    <Button.Root type="button" bind:ref={backButton} class="agent-back" onclick={back} disabled={busy||editorBusy}>
      <ArrowLeft size={16} aria-hidden="true" /> Back to agents
    </Button.Root>
    <div class="detail-header">
      <div>
        <h2 tabindex="-1" bind:this={heading}>{selected?.title ?? 'Agent unavailable'}</h2>
        {#if selected}<p>{selected.builtin?'Built-in agent':'Custom agent'} <span aria-hidden="true">·</span> {selected.status==='active'?'Active':'Archived'}</p>{/if}
      </div>
      {#if selected&&!selected.builtin}
        <div class="actions">
          <Button.Root type="button" onclick={()=>editProfile(selected!)} disabled={busy||editorBusy||editorDirty}>Rename</Button.Root>
          <Button.Root type="button" onclick={()=>changeStatus(selected!)} disabled={busy||editorBusy||editorDirty}>{selected.status==='active'?'Archive':'Restore'}</Button.Root>
          {#if selected.status==='archived'}
            <Button.Root type="button" class="agent-danger" onclick={()=>confirmRemoval(selected!)} disabled={busy||editorBusy||editorDirty}>Delete</Button.Root>
          {/if}
        </div>
      {/if}
    </div>
    {#if selected}{@render editor()}
    {:else}<p role="status">This agent is no longer available.</p>{/if}
    {#if error && !editOpen && !removeOpen}<p role="alert">{error}</p>{/if}
    <SettingsNotice message={notice} dismiss={() => notice = ''} />
  </section>
{:else}
  <section class="agent-settings" aria-labelledby="agents-title" bind:this={listRoot}>
    <div class="list-header">
      <div>
        <h2 id="agents-title" tabindex="-1">Agents</h2>
        <p>Choose who can reply in your conversations and what instructions they follow.</p>
      </div>
      <Button.Root type="button" class="agent-primary" disabled={busy} onclick={() => editProfile('new')}>
        <Plus size={15} aria-hidden="true" /> New agent
      </Button.Root>
    </div>
    {#if view}
      {@render rows(activeAgents,'Active agents')}
      <section class="archived" aria-labelledby="agent-archive">
        <h3 id="agent-archive"><Archive size={16} aria-hidden="true" /> Archived</h3>
        {#if archivedAgents.length}{@render rows(archivedAgents,'Archived agents')}
        {:else}<p>No archived agents.</p>{/if}
      </section>
    {:else if !error}
      <p role="status">Loading agents.</p>
    {:else}
      <Button.Root type="button" onclick={refresh}>Reload agents</Button.Root>
    {/if}
    {#if error && !editOpen}<p role="alert">{error}</p>{/if}
    <SettingsNotice message={notice} dismiss={() => notice = ''} />
  </section>
{/if}

<AlertDialog.Root bind:open={discardOpen}>
  <AlertDialog.Portal>
    <AlertDialog.Overlay />
    <AlertDialog.Content class="agent-dialog" onCloseAutoFocus={(event)=>{event.preventDefault(); backButton?.focus();}}>
      <AlertDialog.Title>Discard unsaved instructions?</AlertDialog.Title>
      <AlertDialog.Description>Your saved instructions will stay. Changes you typed after the last save will be discarded.</AlertDialog.Description>
      <div class="dialog-actions">
        <AlertDialog.Cancel>Keep editing</AlertDialog.Cancel>
        <Button.Root type="button" class="agent-danger-solid" onclick={()=>returnToList()}>Discard draft</Button.Root>
      </div>
    </AlertDialog.Content>
  </AlertDialog.Portal>
</AlertDialog.Root>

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
  .agent-settings{border:1px solid var(--tori-border);border-radius:var(--tori-radius);background:var(--tori-surface);padding:1rem 1.15rem;min-width:0}
  .list-header{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:.7rem;margin-bottom:.85rem}
  h2,h3,p{margin:0}
  h2{font-size:1.05rem;letter-spacing:-.025em}
  .list-header p,.archived p{margin-top:.3rem;color:var(--tori-muted-ink);font-size:.82rem;line-height:1.4}
  h3{display:flex;align-items:center;gap:.4rem;font-size:.9rem}
  .agent-list{list-style:none;padding:0;margin:.65rem 0 0;border:1px solid var(--tori-border);border-radius:var(--tori-radius);overflow:hidden}
  li+li{border-top:1px solid var(--tori-border)}
  .agent-label,.row-trailing,.actions,.dialog-actions{display:flex;align-items:center;gap:.4rem}
  .agent-label{min-width:0;color:var(--tori-selected-ink);font-size:.88rem;overflow-wrap:anywhere}
  .agent-label :global(svg){flex:none}
  .agent-label small{display:block;color:var(--tori-muted-ink);font-size:.72rem;margin-top:.1rem}
  .actions{flex-wrap:wrap}
  .actions :global(button){min-height:2.2rem;font-size:.76rem;padding-inline:.55rem}
  .actions :global([aria-pressed="true"]){background:var(--tori-selected);color:var(--tori-primary)}
  .agent-settings :global(.agent-row){display:flex;justify-content:space-between;gap:.6rem;min-height:3.5rem;width:100%;padding:.6rem .75rem;box-shadow:none;border:0;border-radius:0;background:var(--tori-surface);color:var(--tori-ink);text-align:left}
  .agent-settings :global(.agent-row:hover){background:var(--tori-muted)}
  .agent-settings :global(.agent-row:focus-visible){outline-offset:-3px}
  .row-trailing{flex:none;color:var(--tori-muted-ink)}
  .agent-badge{background:var(--tori-muted);color:var(--tori-selected-ink);font-size:.72rem;line-height:1.25;border-radius:1rem;padding:.15rem .45rem}
  .agent-badge.enabled{background:var(--tori-selected);color:var(--tori-selected-ink)}
  .agent-detail{display:grid;gap:.9rem}
  .agent-detail :global(.agent-back){justify-self:start;gap:.45rem;font-size:.82rem}
  .detail-header{display:flex;align-items:flex-start;justify-content:space-between;gap:.65rem;flex-wrap:wrap;padding-block:.25rem .85rem;border-bottom:1px solid var(--tori-border)}
  .detail-header h2{font-size:1.25rem;overflow-wrap:anywhere}
  .detail-header p{margin-top:.2rem;font-size:.8rem;color:var(--tori-muted-ink)}
  #agents-title:focus,.detail-header h2:focus{outline:none}
  .archived{margin-top:1rem;padding-top:.85rem;border-top:1px solid var(--tori-border)}
  :global(.agent-primary){background:var(--tori-primary)!important;border-color:var(--tori-primary)!important;color:var(--tori-on-primary)!important}
  :global(.agent-danger){color:var(--tori-danger-ink)!important}
  :global(.agent-danger-solid){background:var(--tori-danger)!important;border-color:var(--tori-danger)!important;color:var(--tori-on-primary)!important}
  :global(.agent-dialog){width:min(30rem,calc(100vw - 1.5rem));max-height:calc(100dvh - 1.5rem);overflow:auto;box-sizing:border-box}
  form{display:grid;gap:.55rem;margin-top:.65rem}
  form label{font-size:.85rem;font-weight:600;overflow-wrap:anywhere}
  form input,form textarea{box-sizing:border-box;width:100%;border:1px solid var(--tori-field-border);border-radius:var(--tori-radius);background:var(--tori-muted);color:var(--tori-ink);padding:.6rem .65rem;font:inherit}
  form textarea{resize:vertical}
  form input:focus-visible,form textarea:focus-visible{outline:2px solid var(--tori-focus);outline-offset:2px}
  .dialog-actions{margin-top:.45rem;justify-content:flex-end;flex-wrap:wrap}
  [role="alert"]{color:var(--tori-danger-ink);font-size:.84rem;margin-top:.5rem}
  @media (hover:hover) and (pointer:fine) and (min-width:701px) {
    .agent-settings{padding:.9rem 1rem}
    .agent-settings :global(.agent-row){min-height:3rem;padding-block:.45rem}
  }
</style>
