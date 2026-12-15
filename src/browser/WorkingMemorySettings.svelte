<script lang="ts">
  import {Button} from '@victframework/ui-svelte/catalog/button';
  import {WorkingMemoryBrowserError,type WorkingMemoryPort,type WorkingMemoryView,type WorkingMemoryIntent} from './working-memory-port';
  let {port,sessionId,active,agent}:{
    port:WorkingMemoryPort;sessionId:string;active:boolean;agent:string;
  }=$props();
  let view=$state.raw<WorkingMemoryView>();
  let draft=$state('');
  let error=$state('');
  let result=$state('');
  let busy=$state(false);
  let stale=$state(false);
  let confirming=$state(false);
  let lifetime=0;
  function apply(next:WorkingMemoryView){
    if(next.agentId!==agent){stale=true;error='The active agent changed. Refresh before editing.';return;}
    view=next;draft=next.text??'';stale=false;confirming=false;
  }
  function fail(cause:unknown){
    result='';
    if(cause instanceof WorkingMemoryBrowserError&&cause.kind==='stale'){
      stale=true;error='Memory changed. Refresh to see the latest version before editing.';
    }else if(cause instanceof WorkingMemoryBrowserError&&cause.kind==='invalid')error='This note could not be saved. Check its size or text.';
    else error='Local working memory is unavailable for this conversation and agent.';
  }
  async function refresh(){
    if(!active||!sessionId||busy)return;
    const epoch=lifetime;busy=true;error='';result='';
    try{const next=await port.read(sessionId);if(lifetime===epoch)apply(next);}
    catch(cause){if(lifetime===epoch)fail(cause);}
    finally{if(lifetime===epoch)busy=false;}
  }
  async function submit(intent:Omit<Extract<WorkingMemoryIntent,{action:'set-enabled'}>,'revision'>|
    Omit<Extract<WorkingMemoryIntent,{action:'replace'}>,'revision'>|{action:'delete'}){
    if(!active||!view||busy||stale)return;
    const epoch=lifetime;busy=true;error='';result='';
    try{
      const next=await port.change(sessionId,{...intent,revision:view.revision});
      if(lifetime===epoch){apply(next);if(!stale)result=intent.action==='delete'?'Local note cleared.':
        intent.action==='replace'?'Local note saved.':next.enabled?'Local working memory is on.':'Local working memory is off.';}
    }catch(cause){if(lifetime===epoch)fail(cause);}
    finally{if(lifetime===epoch)busy=false;}
  }
  $effect(()=>{
    sessionId;agent;active;
    lifetime++;view=undefined;draft='';error='';result='';busy=false;stale=false;confirming=false;
    if(active)queueMicrotask(()=>{void refresh();});
    return()=>{lifetime++;};
  });
</script>
<section class="memory-settings" aria-labelledby="memory-heading" aria-busy={busy}>
  <div class="heading"><h2 id="memory-heading">Working memory for this chat</h2>
    <Button.Root type="button" variant="outline" disabled={busy} onclick={refresh}>Refresh memory</Button.Root>
  </div>
  <p>This note stays local to this conversation and its active agent unless you explicitly share it for one reply.</p>
  <div class="automatic" aria-labelledby="automatic-memory-heading">
    <h3 id="automatic-memory-heading">Automatic memory</h3>
    {#if view?.automaticMemory?.reason==='local-memory-authority-not-qualified'}
      <p>Unavailable in this local workspace. Observer, Reflector, and semantic recall stay off.</p>
    {:else}
      <p>Automatic memory is off. No automatic memory permission has been verified.</p>
    {/if}
    <p>The local note below is separate. Turning it on does not enable automatic memory.</p>
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if result}<p role="status">{result}</p>{/if}
  {#if view}
    <div class="actions">
      <Button.Root type="button" variant="outline" disabled={busy||stale} onclick={()=>submit({action:'set-enabled',enabled:!view?.enabled})}>
        {view.enabled?'Turn off local working memory':'Turn on local working memory'}
      </Button.Root>
    </div>
    {#if view.enabled}
      <label for="local-working-memory">Local working-memory note</label>
      <textarea id="local-working-memory" rows="7" bind:value={draft} disabled={busy||stale}></textarea>
      <div class="actions">
        <Button.Root type="button" disabled={busy||stale||!draft.length||draft===view.text} onclick={()=>submit({action:'replace',text:draft})}>Save note</Button.Root>
      </div>
    {:else}
      <p>Turning memory off hides the stored note. It does not erase it.</p>
    {/if}
    {#if view.text!==null||view.hasStoredText}
      {#if confirming}
        <div role="group" aria-label="Confirm clearing the local note">
          <p>This clears the current note, not the original chat or backups.</p>
          <div class="actions">
            <Button.Root type="button" disabled={busy||stale} onclick={()=>submit({action:'delete'})}>Confirm clear note</Button.Root>
            <Button.Root type="button" variant="outline" disabled={busy} onclick={()=>confirming=false}>Cancel</Button.Root>
          </div>
        </div>
      {:else}
        <div class="actions"><Button.Root type="button" variant="outline" disabled={busy||stale} onclick={()=>confirming=true}>Clear stored note</Button.Root></div>
      {/if}
    {/if}
  {/if}
</section>
<style>
  .memory-settings{display:grid;gap:.8rem;min-width:0}
  .heading,.actions{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap}
  .actions{justify-content:flex-start}
  .automatic{display:grid;gap:.3rem}
  h2,h3,p{margin:0;overflow-wrap:anywhere}
  h2{font-size:1rem}
  h3{font-size:.9rem}
  p,label{font-size:.85rem;line-height:1.5}
  textarea{box-sizing:border-box;width:100%;max-width:100%;min-width:0;padding:.6rem;border:1px solid var(--border);border-radius:.45rem;background:var(--background);color:var(--foreground);resize:vertical}
  [role=alert]{color:var(--destructive)}
</style>
