<script lang="ts">
  import { tick } from 'svelte';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Archive from '@lucide/svelte/icons/archive';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import { Dialog } from '@victframework/ui-svelte/catalog/dialog';
  import { DropdownMenu } from '@victframework/ui-svelte/catalog/dropdown-menu';
  import type { ChatMetadata,ChatMetadataMutation } from '../workspace/store';
  let {chat,disabled=false,manage,fallback}:{
    chat:ChatMetadata;disabled?:boolean;manage:(command:ChatMetadataMutation)=>Promise<void>;fallback?:()=>void;
  }=$props();
  let trigger:HTMLButtonElement|null=$state(null);
  let renameOpen=$state(false);
  let pending=$state(false);
  let title=$state('');
  let expectedRevision=$state(0);
  let error=$state('');
  function openRename(){
    title=chat.title;expectedRevision=chat.revision;error='';renameOpen=true;
  }
  async function act(operation:'rename'|'archive',event?:SubmitEvent){
    event?.preventDefault();
    if(disabled||pending||(operation==='rename'&&(!title.trim()||title.trim()===chat.title)))return;
    pending=true;error='';
    try{
      const sessionId=chat.id;
      await manage(operation==='rename'?{operation,sessionId,expectedRevision,title}:{operation,sessionId,expectedRevision:chat.revision});
      if(operation==='rename')renameOpen=false;
      else {await tick();fallback?.();}
    }catch{error='This chat changed elsewhere or has a reply in progress. Try again.';}
    finally{pending=false;}
  }
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger bind:ref={trigger} class="chat-actions-trigger" aria-label={'Actions for '+chat.title}
    title="Chat actions" disabled={disabled||pending}><Ellipsis size={16} aria-hidden="true" /></DropdownMenu.Trigger>
  <DropdownMenu.Portal>
    <DropdownMenu.Content align="end" class="chat-actions-menu">
      <DropdownMenu.Item onSelect={openRename}><Pencil size={14} aria-hidden="true" /> Rename</DropdownMenu.Item>
      <DropdownMenu.Item onSelect={()=>void act('archive')}><Archive size={14} aria-hidden="true" /> Archive</DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
{#if error&&!renameOpen}<span class="chat-action-error" role="alert">{error}</span>{/if}
<Dialog.Root bind:open={renameOpen}>
  <Dialog.Portal>
    <Dialog.Overlay />
    <Dialog.Content class="rename-chat-dialog" onCloseAutoFocus={(event)=>{event.preventDefault();trigger?.focus();}}>
      <Dialog.Title>Rename chat</Dialog.Title>
      <Dialog.Description>This changes the title, not the conversation.</Dialog.Description>
      <form onsubmit={event=>void act('rename',event)}>
        <label for={'rename-'+chat.id}>Chat name</label>
        <input id={'rename-'+chat.id} aria-label="Chat name" bind:value={title} required maxlength="120" readonly={pending} />
        {#if error}<p role="alert">{error}</p>{/if}
        <div class="chat-dialog-actions">
          <Dialog.Close disabled={pending}>Cancel</Dialog.Close>
          <Button.Root type="submit" disabled={pending||disabled||!title.trim()||title.trim()===chat.title}>Save name</Button.Root>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  :global(.chat-actions-trigger){box-sizing:border-box;display:inline-grid;place-items:center;width:34px;height:34px;flex:none;padding:0;background:transparent;border-color:transparent;box-shadow:none;color:var(--muted,#586556)}
  :global(.chat-actions-trigger:hover){background:var(--vict-control-selected,#e8ebe3);color:var(--ink,#252722)}
  :global(.chat-actions-menu){min-width:145px}
  :global(.rename-chat-dialog){max-width:min(26rem,calc(100vw - 1.5rem))}
  form{display:grid;gap:.55rem}
  label{font-size:.85rem;font-weight:600}
  input{min-width:0;width:100%;box-sizing:border-box;padding:.55rem .7rem;font:inherit;color:var(--vict-color-text);background:var(--vict-color-surface);border:1px solid var(--vict-color-border);border-radius:.5rem}
  .chat-dialog-actions{display:flex;justify-content:flex-end;gap:.5rem;margin-top:.5rem}
  .chat-action-error{font-size:.78rem;color:#925d45;grid-column:1/-1}
</style>