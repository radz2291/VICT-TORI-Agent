<script lang="ts">
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import {pngDownloadUrl,type ConversationImagesPort,type PngFileView} from './conversation-images-port';
  import type {FileAttachmentChoice,DraftFileAttachment} from './port';
  let {port,active,sessionId,choice,selection,blocked,onToggle}:{
    port:ConversationImagesPort;active:boolean;sessionId:string;choice?:FileAttachmentChoice;
    selection?:DraftFileAttachment;blocked?:boolean;onToggle:(file:DraftFileAttachment,selected:boolean,choice:FileAttachmentChoice)=>void;
  }=$props();
  let images=$state.raw<readonly PngFileView[]>([]);
  let busy=$state(false),error=$state(''),controller=$state.raw<AbortController>();
  const clean=(signal:AbortSignal)=>active&&controller?.signal===signal&&!signal.aborted;
  async function refresh(signal:AbortSignal){
    const rows=await port.list(sessionId,signal);
    if(clean(signal))images=rows;
  }
  async function run(action:(signal:AbortSignal)=>Promise<void>){
    if(busy||!controller||!active)return;
    const signal=controller.signal;busy=true;error='';
    try{await action(signal);}catch(e){
      if(clean(signal))error=e instanceof Error&&e.message==='UNSUPPORTED_PNG'?'Use a supported static PNG, up to 4 MiB.':
        'PNG could not be loaded or saved. Try again.';
    }finally{if(clean(signal))busy=false;}
  }
  $effect(()=>{
    const scope=sessionId;scope;active;port;
    images=[];error='';busy=false;
    if(!active)return;
    const ctl=new AbortController();controller=ctl;
    queueMicrotask(()=>{if(clean(ctl.signal))void run(refresh);});
    return()=>ctl.abort();
  });
</script>

<section aria-label="Conversation PNG images" class="png-files">
  <h2>PNG images</h2>
  <p>Upload a static PNG, up to 4 MiB. It stays local until you select it for a reply.</p>
  {#if choice && !blocked}<p>One image can be shared with {choice.label} for the next reply, without tools, text attachments or your local note.</p>
  {:else}<p>Image sharing is unavailable for the current selection. You can still save and download PNG files locally.</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  <label>Upload PNG <input type="file" accept="image/png,.png" disabled={busy}
    onchange={event=>{
      const field=event.currentTarget,file=field.files?.[0];field.value='';
      if(file)void run(async signal=>{await port.upload(sessionId,file,signal);await refresh(signal);});
    }}/></label>
  {#if images.length}
    <ul>
      {#each images as image (image.fileId)}
        <li>
          <a href={pngDownloadUrl(sessionId,image)} aria-label={'Download '+image.name}>{image.name}</a>
          {#if choice && !blocked}
            <label><input type="checkbox" disabled={busy} checked={selection?.fileId===image.fileId&&selection?.revision===image.revision}
              onchange={event=>{if(choice)onToggle(image,event.currentTarget.checked,choice);}}/>Share {image.name} for next reply</label>
          {/if}
          <Button.Root type="button" variant="outline" disabled={busy} aria-label={'Remove '+image.name}
            onclick={()=>void run(async signal=>{await port.remove(sessionId,image,signal);
              if(clean(signal)&&choice&&selection?.fileId===image.fileId)onToggle(image,false,choice);
              await refresh(signal);})}>Remove</Button.Root>
        </li>
      {/each}
    </ul>
  {/if}
</section>
<style>
  .png-files{display:grid;gap:.55rem;min-width:0}
  h2,p{margin:0}
  ul{padding:0;margin:0;list-style:none;display:grid;gap:.45rem}
  li{display:flex;gap:.65rem;align-items:center;flex-wrap:wrap;overflow-wrap:anywhere}
  a{text-decoration:underline}
</style>
