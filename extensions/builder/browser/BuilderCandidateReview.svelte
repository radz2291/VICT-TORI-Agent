<script lang="ts">
  import { Button, VitApp } from '@victframework/ui-svelte';
  import { createComponentRegistry } from '@victframework/application/renderer';
  import { extensionSurfaceEndpoint, parseExtensionActivation, sameExtensionActivation,
    type WorkspaceExtensionSurface } from '../../../src/extensions/ui-contract';
  import type { BuilderReviewView } from '../../../src/stage04/builder/handoff';
  import { stage04ReviewFragment, parseStage04ReviewId } from '../../../src/stage04/operator/owner-port';

  let {surface,sessionId,initialArtifactId}:{surface:WorkspaceExtensionSurface;sessionId:string;initialArtifactId?:string}=$props();
  let review=$state.raw<BuilderReviewView>();
  let loading=$state(true);
  let failed=$state(false);
  let refresh=$state(0);
  const stock=createComponentRegistry('tori.builder.preview.stock-only','1');
  const refuse=async()=>({ok:false,code:'READ_ONLY_PREVIEW'});
  const stay=()=>{};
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
        const data=await response.json() as {activation:unknown;review:BuilderReviewView|null};
        if(!sameExtensionActivation(selected.activation,parseExtensionActivation(data.activation))||
          (id&&data.review?.candidateId!==id))throw Error('Candidate selection changed');
        if(!ctl.signal.aborted)review=data.review??undefined;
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
      <p><a href={stage04ReviewFragment+review.reviewId}>Open installation review in Settings</a></p>
    {:else}
      <p role="status">Installation review is not ready for this candidate.</p>
      <Button label="Refresh review status" variant="secondary" onclick={()=>refresh++} />
    {/if}
    <details><summary>Inspect the generated declaration</summary><pre>{review.declaration}</pre></details>
    <section aria-label="Read-only stock preview">
      <h3>Stock preview</h3>
      <p>Inspect the generated form here. This preview cannot save or install anything.</p>
      <VitApp plan={review.preview.plan} path={review.preview.path} registry={stock} dispatch={refuse} navigate={stay} />
    </section>
  </section>
{:else}
  <p>No prepared candidate in this chat yet.</p>
{/if}
<style>
  .builder-review{display:grid;gap:1rem;overflow-wrap:anywhere;}
  dl{display:grid;gap:.25rem;margin:0;}
  dd{margin:0 0 .45rem;}
  dt,p{color:var(--tori-muted-ink);}
  h2,h3,p{margin:0;}
  pre{overflow:auto;white-space:pre-wrap;max-width:100%;}
</style>
