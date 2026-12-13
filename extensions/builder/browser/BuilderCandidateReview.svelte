<script lang="ts">
  import { onDestroy } from 'svelte';
  import { Button, VitApp, type ActionResult } from '@victframework/ui-svelte';
  import NativeRecordList from '../../../src/browser/NativeRecordList.svelte';
  import { createComponentRegistry } from '@victframework/application/renderer';
  import { extensionSurfaceEndpoint, parseExtensionActivation, sameExtensionActivation,
    type WorkspaceExtensionSurface,type NativeFormSurfaceView,type NativeFormResponse,type NativeFormProjection } from '../../../src/extensions/ui-contract';
  import type { BuilderReviewView } from '../../../src/stage04/builder/handoff';
  import { stage04ReviewFragment, parseStage04ReviewId } from '../../../src/stage04/operator/owner-port';

  let {surface,sessionId,initialArtifactId}:{surface:WorkspaceExtensionSurface;sessionId:string;initialArtifactId?:string}=$props();
  let review=$state.raw<BuilderReviewView>();
  let chatModelHint=$state<string>();
  let loading=$state(true);
  let failed=$state(false);
  let refresh=$state(0);
  const stock=createComponentRegistry('tori.builder.preview.stock-only','1');
  const refuse=async()=>({ok:false,code:'READ_ONLY_PREVIEW'});
  const stay=()=>{};
  type Trial={owner:WorkspaceExtensionSurface;candidateId:string;previewId:string;expiresAt:number;form:NativeFormSurfaceView};
  let trial=$state.raw<Trial>();
  let trying=$state(false);
  let trialMessage=$state('');
  let records=$state.raw<NativeFormProjection>();
  let previousCursors=$state<string[]>([]);
  let readingRecords=$state(false);
  let recordsMessage=$state('');
  let readSequence=0;
  let active=true;
  async function action(target:WorkspaceExtensionSurface,command:unknown,keepalive=false){
    return fetch(extensionSurfaceEndpoint(target),{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
      keepalive,headers:{'Content-Type':'application/json'},body:JSON.stringify({activation:target.activation,command})});
  }
  async function startTrial(){
    const selected=surface,candidateId=review?.candidateId;
    if(!review?.canTry||!candidateId||trying||trial)return;
    trying=true;trialMessage='';
    try{
      const response=await action(selected,{kind:'try-form',candidateId});
      const body=await response.json();
      if(!response.ok||!body.form||!parseStage04ReviewId(body.previewId)||!Number.isFinite(body.expiresAt))
        throw Error('Trial unavailable');
      if(!active||surface.id!==selected.id||!sameExtensionActivation(surface.activation,selected.activation)){
        await action(selected,{kind:'close-form',candidateId,previewId:body.previewId},true);return;
      }
      const opened:Trial={owner:selected,candidateId,previewId:body.previewId,expiresAt:body.expiresAt,form:body.form};
      trial=opened;
      void readRecords(opened,[]);
    }catch{if(active)trialMessage='Could not open the isolated test form.';}
    finally{if(active)trying=false;}
  }
  async function closeTrial(){
    const t=trial;trial=undefined;
    resetRecords();
    if(!t)return;
    try{await action(t.owner,{kind:'close-form',candidateId:t.candidateId,previewId:t.previewId},true);}
    catch{/* The host expiry or workspace close also discards every trial. */}
  }
  function resetRecords(message=''){
    readSequence++;
    records=undefined;
    previousCursors=[];
    readingRecords=false;
    recordsMessage=message;
  }
  const recordsExpired='This trial expired. Start a fresh test form to view new test saves.';
  async function readRecords(t:Trial,cursors:string[]){
    if(trial!==t)return;
    if(Date.now()>=t.expiresAt){resetRecords(recordsExpired);return;}
    const serial=++readSequence;
    const cursor=cursors.at(-1);
    readingRecords=true;
    recordsMessage='';
    try{
      const response=await action(t.owner,{kind:'read-records',candidateId:t.candidateId,previewId:t.previewId,
        ...(cursor===undefined?{}:{cursor})});
      const body=await response.json() as {ok?:boolean;projection?:NativeFormProjection};
      if(trial!==t||serial!==readSequence)return;
      if(Date.now()>=t.expiresAt){resetRecords(recordsExpired);return;}
      if(!response.ok||!body.ok||!body.projection)throw Error('Test records unavailable');
      records=body.projection;
      previousCursors=cursors;
    }catch{
      if(trial===t&&serial===readSequence)resetRecords('Test saves are unavailable. Try loading them again.');
    }finally{
      if(trial===t&&serial===readSequence)readingRecords=false;
    }
  }
  $effect(()=>{
    const t=trial;
    if(!t)return;
    const timer=setTimeout(()=>{if(trial===t)resetRecords(recordsExpired);},Math.max(0,t.expiresAt-Date.now()));
    return ()=>clearTimeout(timer);
  });
  const expired:ActionResult={ok:false,code:'BUILDER_PREVIEW_EXPIRED',
    message:'This test form expired. Your draft is still here. Copy it before closing the form, then choose Try form again.'};
  async function saveTrial(actionId:string,input:unknown):Promise<ActionResult>{
    const t=trial;
    if(!t)return {ok:false};
    if(Date.now()>=t.expiresAt){resetRecords(recordsExpired);return expired;}
    try{
      const r=await action(t.owner,{kind:'save-form',candidateId:t.candidateId,previewId:t.previewId,requestId:crypto.randomUUID(),actionId,input});
      const reply=await r.json() as NativeFormResponse;
      if(trial!==t)return {ok:false};
      if(r.ok&&reply.ok===true){void readRecords(t,[]);return {ok:true};}
      if(Date.now()>=t.expiresAt){resetRecords(recordsExpired);return expired;}
      if(r.status===422&&reply.code==='CONTRACT_REJECTED')
        return {ok:false,code:'CONTRACT_REJECTED',fieldErrors:reply.fieldErrors};
      if(r.status===409&&reply.code==='BUILDER_PREVIEW_STALE')return {ok:false,code:reply.code,
        message:'This test form is no longer active. Your draft is still here. Copy it before closing the form, then choose Try form again.'};
    }catch{/* Do not claim a save after losing the detached session. */}
    return Date.now()>=t.expiresAt?expired:{ok:false};
  }
  onDestroy(()=>{active=false;void closeTrial();});

  $effect(()=>{
    const selected=surface, id=initialArtifactId;
    void sessionId; void refresh;
    const ctl=new AbortController();
    review=undefined;loading=true;failed=false;
    void (async()=>{
      try{
        const tail=id?'?'+new URLSearchParams({candidate:id}).toString():'';
        const response=await fetch(extensionSurfaceEndpoint(selected,tail),
          {credentials:'same-origin',cache:'no-store',redirect:'error',signal:ctl.signal});
        if(!response.ok)throw Error('Candidate unavailable');
        const data=await response.json() as {activation:unknown;review:BuilderReviewView|null;chatModelHint?:string};
        if(!sameExtensionActivation(selected.activation,parseExtensionActivation(data.activation))||
          (id&&data.review?.candidateId!==id))throw Error('Candidate selection changed');
        if(!ctl.signal.aborted){
          review=data.review??undefined;
          chatModelHint=typeof data.chatModelHint==='string'?data.chatModelHint:undefined;
        }
      }catch{if(!ctl.signal.aborted)failed=true;}
      finally{if(!ctl.signal.aborted)loading=false;}
    })();
    return ()=>ctl.abort();
  });
</script>
{#if loading}
  <p role="status">Opening the candidate…</p>
{:else if failed}
  <p role="status">This candidate is unavailable in the current chat.</p>
{:else if review}
  <section class="builder-review" aria-label="Extension candidate">
    <h2>{review.title}</h2>
    <p>{review.description}</p>
    <p><strong>Prepared candidate</strong></p>
    <dl>
      <dt>Requested access</dt><dd>{review.requestedAccess.join(', ') || 'None'}</dd>
      <dt>Based on</dt><dd>Selection {review.base.occurrence} · <code>{review.base.release}</code></dd>
      <dt>Candidate</dt><dd>Revision {review.revision} · <code>{review.treeDigest}</code></dd>
    </dl>
    {#if parseStage04ReviewId(review.reviewId)}
      <p><a href={stage04ReviewFragment+review.reviewId} onclick={()=>void closeTrial()}>Open installation review in Settings</a></p>
    {:else}
      <p role="status">Installation review is not ready for this candidate.</p>
      <Button label="Refresh review status" variant="secondary" onclick={()=>refresh++} />
    {/if}
    <details><summary>Inspect the generated declaration</summary><pre>{review.declaration}</pre></details>
    {#if trialMessage}<p role="status">{trialMessage}</p>{/if}
    {#if trial}
      <section aria-label="Interactive isolated form">
        <h3>Test form</h3>
        <p>Use fictional entries. Test saves stay here and are never installed or moved into the real log.</p>
        <Button label="Close test form" variant="secondary" onclick={()=>void closeTrial()} />
        <VitApp plan={trial.form.plan} path={trial.form.path} registry={stock} dispatch={saveTrial} navigate={stay} />
        {#if records}
          <NativeRecordList projection={records} hasPrevious={previousCursors.length>0} loadingPage={readingRecords}
            previous={()=>{if(trial)void readRecords(trial,previousCursors.slice(0,-1));}}
            next={()=>{if(trial&&records?.nextCursor)void readRecords(trial,[...previousCursors,records.nextCursor]);}} />
        {:else if recordsMessage}
          <p role="status">{recordsMessage}</p>
          {#if recordsMessage!==recordsExpired}
            <Button label="Reload test saves" variant="secondary" onclick={()=>{if(trial)void readRecords(trial,[]);}} />
          {/if}
        {:else if readingRecords}
          <p role="status">Loading test saves…</p>
        {/if}
      </section>
    {:else}
      <section aria-label="Read-only stock preview">
        <h3>Stock preview</h3>
        <p>Inspect the generated form here. This view cannot save or install anything.</p>
        {#if review.canTry}
          <Button label={trying?'Opening test form…':'Try form'} variant="secondary" disabled={trying} onclick={()=>void startTrial()} />
        {/if}
        <VitApp plan={review.preview.plan} path={review.preview.path} registry={stock} dispatch={refuse} navigate={stay} />
      </section>
    {/if}
  </section>
{:else}
  <p>No prepared candidate in this chat yet.</p>
  {#if chatModelHint}<p>{chatModelHint}</p>{/if}
{/if}
<style>
  .builder-review{display:grid;gap:1rem;overflow-wrap:anywhere;}
  dl{display:grid;gap:.25rem;margin:0;}
  dd{margin:0 0 .45rem;}
  dt,p{color:var(--tori-muted-ink);}
  h2,h3,p{margin:0;}
  pre{overflow:auto;white-space:pre-wrap;max-width:100%;}
</style>
