<script lang="ts">
  import {Button} from '@victframework/ui-svelte/catalog/button';
  import type {SkillInventoryPort} from './skill-inventory-port';

  let {port,active}:{port:SkillInventoryPort;active:boolean}=$props();
  let revision=$state<number>();
  let skills=$state.raw<Awaited<ReturnType<SkillInventoryPort['read']>>['skills']>([]);
  let profiles=$state.raw<Awaited<ReturnType<SkillInventoryPort['read']>>['profiles']>([]);
  let modelDispatch=$state<'unavailable'|'governed'>('unavailable');
  let document=$state('');
  let references=$state.raw<readonly {path:string;text:string}[]>([]);
  let reviewed=$state.raw<{bundle:{skillMd:string;references:readonly {path:string;text:string}[]};
    review:Awaited<ReturnType<SkillInventoryPort['preview']>>['preview'];revision:number}>();
  let busy=$state(false);
  let notice=$state('');
  let error=$state('');
  let lifecycle=0;

  function apply(value:Awaited<ReturnType<SkillInventoryPort['read']>>){
    revision=value.revision;skills=value.skills;profiles=value.profiles;modelDispatch=value.modelDispatch;
  }
  async function refresh(){
    if(!active||busy)return;
    const token=lifecycle;busy=true;error='';
    try{const next=await port.read();if(token===lifecycle)apply(next);}
    catch{if(token===lifecycle)error='The local skill inventory could not be loaded.';}
    finally{if(token===lifecycle)busy=false;}
  }
  function changed(){reviewed=undefined;notice='';error='';}
  async function text(file:File){
    if(file.size===0||file.size>128*1024)throw Error('size');
    return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  }
  async function pick(event:Event,skill:boolean){
    if(!active||busy)return;
    const control=event.currentTarget as HTMLInputElement;
    const selection=[...(control.files??[])];
    if(!selection.length)return;
    const token=lifecycle;busy=true;changed();
    try{
      if(skill){
        if(selection.length!==1||selection[0]!.name.toLowerCase()!=='skill.md')throw Error('filename');
        const contents=await text(selection[0]!);
        if(token===lifecycle)document=contents;
      }else{
        if(selection.some(file=>!/[.](txt|md)$/iu.test(file.name))||
          selection.reduce((bytes,file)=>bytes+file.size,0)>256*1024)throw Error('size');
        const next=await Promise.all(selection.map(async file=>({path:file.name,text:await text(file)})));
        if(token===lifecycle)references=next;
      }
    }catch{if(token===lifecycle)error='Choose bounded UTF-8 SKILL.md or Markdown/text references.';}
    finally{if(token===lifecycle)busy=false;control.value='';}
  }
  async function preview(){
    if(!active||busy||revision===undefined||!document.length)return;
    const token=lifecycle,expected=revision;
    const bundle={skillMd:document,references:references.map(x=>({...x}))};
    busy=true;changed();
    try{const result=await port.preview(bundle);if(token===lifecycle)reviewed={bundle,review:result.preview,revision:expected};}
    catch{if(token===lifecycle)error='The bundle could not be reviewed. Check its front matter, file names and text limits.';}
    finally{if(token===lifecycle)busy=false;}
  }
  async function save(){
    if(!active||busy||!reviewed)return;
    const candidate=reviewed,token=lifecycle;busy=true;error='';
    try{
      const next=await port.save(candidate.bundle,candidate.review.digest,candidate.revision);
      if(token===lifecycle){apply(next);reviewed=undefined;notice='Reviewed skill saved locally.';}
    }catch{
      if(token===lifecycle){
        reviewed=undefined;
        error='The inventory changed or the bundle was refused. Refresh and review it again.';
      }
    }finally{if(token===lifecycle)busy=false;}
  }
  async function setPolicy(skill:typeof skills[number],enabled:boolean,profileId?:string){
    if(!active||busy||revision===undefined)return;
    const token=lifecycle,expectedRevision=revision;
    busy=true;changed();
    const base={name:skill.name,digest:skill.digest,expectedRevision,enabled};
    try{
      const value=await port.changePolicy(profileId===undefined?
        {...base,operation:'set-enabled'}:{...base,operation:'set-assignment',profileId});
      if(token===lifecycle){apply(value);notice=profileId===undefined?(enabled?'Skill enabled.':'Skill disabled.'):(enabled?'Agent assigned.':'Assignment revoked.');}
    }catch{if(token===lifecycle)error='The setting was not saved. Refresh the inventory and try again.';}
    finally{if(token===lifecycle)busy=false;}
  }
  $effect(()=>{
    active;port;lifecycle++;
    busy=false;changed();revision=undefined;skills=[];profiles=[];modelDispatch='unavailable';document='';references=[];
    if(active)queueMicrotask(()=>{void refresh();});
    return()=>{lifecycle++;};
  });
</script>

<section class="inventory" aria-label="Local skill inventory" aria-busy={busy}>
  <h2>Local skill inventory</h2>
  <p>Review and save text bundles. Assignments never grant tools. {modelDispatch==='governed'
    ? 'An eligible route and separate tool permissions are required to load a skill.'
    : 'Model loading is unavailable in this workspace; these settings are local only.'}</p>
  <Button.Root type="button" variant="outline" disabled={busy} onclick={refresh}>Refresh skills</Button.Root>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if skills.length}
    <ul>{#each skills as skill (skill.name)}
      <li>
        <strong>{skill.name}</strong> {skill.description}<small>{skill.digest}</small>
        <Button.Root type="button" variant="outline" disabled={busy||revision===undefined}
          aria-label={(skill.enabled?'Disable ':'Enable ')+skill.name} onclick={()=>void setPolicy(skill,!skill.enabled)}>
          {skill.enabled?'Disable':'Enable'}
        </Button.Root>
        {#each profiles as profile (profile.id)}
          {@const assigned=skill.assignedProfiles.includes(profile.id)}
          <Button.Root type="button" variant="outline"
            disabled={busy||revision===undefined||(!assigned&&!profile.available)}
            aria-label={(assigned?'Revoke ':'Assign ')+profile.title+' for '+skill.name}
            onclick={()=>void setPolicy(skill,!assigned,profile.id)}>
            {assigned?'Revoke':'Assign'} {profile.title}
          </Button.Root>
        {/each}
      </li>
    {/each}</ul>
  {:else}<p>No saved skills.</p>{/if}
  <label>Choose SKILL.md <input type="file" accept=".md" disabled={busy} onchange={event=>pick(event,true)} /></label>
  <label for="skill-inventory-document">SKILL.md text</label>
  <textarea id="skill-inventory-document" rows="8" bind:value={document} disabled={busy} oninput={changed}></textarea>
  <label>Choose Markdown or text references <input type="file" accept=".md,.txt" multiple disabled={busy} onchange={event=>pick(event,false)} /></label>
  {#if references.length}<p>{references.length} selected references <button type="button" disabled={busy} onclick={()=>{references=[];changed();}}>Clear references</button></p>{/if}
  <Button.Root type="button" variant="outline" disabled={busy||revision===undefined||!document.length} onclick={preview}>Review bundle</Button.Root>
  {#if reviewed}
    <div aria-label="Reviewed skill bundle">
      <p><strong>{reviewed.review.name}</strong> · {reviewed.bundle.references.length} references</p>
      <small>{reviewed.review.digest}</small>
      <Button.Root type="button" disabled={busy} onclick={save}>Save reviewed bundle locally</Button.Root>
    </div>
  {/if}
</section>
<style>
  .inventory{display:grid;gap:.65rem;min-width:0}
  h2,p{margin:0} small{display:block;overflow-wrap:anywhere}
  textarea{box-sizing:border-box;width:100%;padding:.65rem;background:var(--background);color:var(--foreground);border:1px solid var(--border);border-radius:.4rem;resize:vertical}
</style>
