<script lang="ts">
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import {pdfDownloadUrl,type ConversationDocumentsPort,type PdfFileView} from './conversation-documents-port';
  import type {FileAttachmentChoice,DraftFileAttachment} from './port';
  let {port,active,sessionId,choice,selection,blocked,onToggle}:{
    port:ConversationDocumentsPort;active:boolean;sessionId:string;choice?:FileAttachmentChoice;
    selection?:DraftFileAttachment;blocked?:boolean;onToggle:(file:DraftFileAttachment,selected:boolean,choice:FileAttachmentChoice)=>void;
  }=$props();
  let documents=$state.raw<readonly PdfFileView[]>([]);
  let busy=$state(false),error=$state(''),controller=$state.raw<AbortController>();
  const clean=(signal:AbortSignal)=>active&&controller?.signal===signal&&!signal.aborted;
  async function refresh(signal:AbortSignal){
    const rows=await port.list(sessionId,signal);
    if(clean(signal))documents=rows;
  }
  async function run(action:(signal:AbortSignal)=>Promise<void>){
    if(busy||!controller||!active)return;
    const signal=controller.signal;busy=true;error='';
    try{await action(signal);}catch(e){
      if(clean(signal))error=e instanceof Error&&e.message==='UNSUPPORTED_PDF'?'Use a supported PDF up to 4 MiB. Some newer PDF formats are not supported yet.':
        'PDF could not be loaded or saved. Try again.';
    }finally{if(clean(signal))busy=false;}
  }
  $effect(()=>{
    const scope=sessionId;scope;active;port;
    documents=[];error='';busy=false;
    if(!active)return;
    const ctl=new AbortController();controller=ctl;
    queueMicrotask(()=>{if(clean(ctl.signal))void run(refresh);});
    return()=>ctl.abort();
  });
</script>

<section aria-label="Conversation PDF documents" class="pdf-files">
  <h2>PDF documents</h2>
  <p>Upload a PDF up to 4 MiB. It stays local until you select it for a reply.</p>
  {#if choice && !blocked}<p>Only the selected PDF goes to {choice.label} when you send your next message. Tools, other attachments, your local note and Thinking are off.</p>
  {:else}<p>Document sharing is unavailable for the current selection. You can still save and download PDF files locally.</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  <label>Upload PDF <input type="file" accept="application/pdf,.pdf" disabled={busy}
    onchange={event=>{
      const field=event.currentTarget,file=field.files?.[0];field.value='';
      if(file)void run(async signal=>{await port.upload(sessionId,file,signal);await refresh(signal);});
    }}/></label>
  {#if documents.length}
    <ul>
      {#each documents as document (document.fileId)}
        <li>
          <a href={pdfDownloadUrl(sessionId,document)} aria-label={'Download '+document.name}>{document.name}</a>
          {#if choice && !blocked}
            <label><input type="checkbox" disabled={busy} checked={selection?.fileId===document.fileId&&selection?.revision===document.revision}
              onchange={event=>{if(choice)onToggle(document,event.currentTarget.checked,choice);}}/>Send {document.name} to OpenAI for the next reply only</label>
          {/if}
          <Button.Root type="button" variant="outline" disabled={busy} aria-label={'Remove '+document.name}
            onclick={()=>void run(async signal=>{await port.remove(sessionId,document,signal);
              if(clean(signal)&&choice&&selection?.fileId===document.fileId)onToggle(document,false,choice);
              await refresh(signal);})}>Remove</Button.Root>
        </li>
      {/each}
    </ul>
  {/if}
</section>
<style>
  .pdf-files{display:grid;gap:.55rem;min-width:0}
  h2,p{margin:0}
  ul{padding:0;margin:0;list-style:none;display:grid;gap:.45rem}
  li{display:flex;gap:.65rem;align-items:center;flex-wrap:wrap;overflow-wrap:anywhere}
  a{text-decoration:underline}
</style>
