<script lang="ts">
  import {Button} from '@victframework/ui-svelte/catalog/button';
  import type {ToolSettingsPort} from './tool-settings-port';

  let {port,active}:{port:ToolSettingsPort;active:boolean}=$props();
  let catalog=$state.raw<Awaited<ReturnType<ToolSettingsPort['read']>>>();
  let busy=$state(false),loaded=$state(false),notice=$state(''),error=$state('');
  let lifecycle=0;

  async function refresh(){
    if(!active||busy)return;
    const token=lifecycle;busy=true;error='';notice='';
    try{const result=await port.read();if(token===lifecycle){catalog=result;loaded=true;}}
    catch{if(token===lifecycle){catalog=undefined;loaded=false;error='Tool permissions could not be loaded. Refresh to try again.';}}
    finally{if(token===lifecycle)busy=false;}
  }
  async function change(toolId:string,toolRevision:string,profileId:string,enabled:boolean){
    if(!active||busy||!catalog)return;
    const revision=catalog.revision,token=lifecycle;busy=true;error='';notice='';
    try{
      const next=await port.change({revision,toolId,toolRevision,profileId,enabled});
      if(token===lifecycle){catalog=next;notice=enabled?'Tool access granted.':'Tool access revoked.';}
    }catch{
      if(token===lifecycle){catalog=undefined;loaded=false;error='The change could not be confirmed. Refresh permissions before trying again.';}
    }finally{if(token===lifecycle)busy=false;}
  }
  $effect(()=>{
    active;port;lifecycle++;
    catalog=undefined;busy=false;loaded=false;notice='';error='';
    if(active)queueMicrotask(()=>{void refresh();});
    return()=>{lifecycle++;};
  });
</script>

<section class="tool-settings" aria-label="Tool permissions" aria-busy={busy}>
  <h2>Tool permissions</h2>
  <p>Tools are off for each agent until you grant access. Grants apply only to the listed tool.</p>
  <div><Button.Root type="button" variant="outline" onclick={refresh} disabled={busy}>Refresh tool permissions</Button.Root></div>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if catalog?.tools.length}
    {#each catalog.tools as tool (tool.id)}
      <article>
        <h3>{tool.title}</h3>
        <p>{tool.description}</p>
        <p>{tool.source} · Read-only {tool.available?'':'· Extension disabled'}</p>
        <details><summary>Input schema</summary><pre>{JSON.stringify(tool.inputSchema,null,2)}</pre></details>
        {#each catalog.profiles.filter(profile=>!tool.profileIds||tool.profileIds.includes(profile.id)) as profile (profile.id)}
          {@const granted=tool.grantedProfileIds.includes(profile.id)}
          <div class="tool-agent">
            <span>{profile.title} · {granted?(tool.available?'Granted':'Granted, unavailable while disabled'):'Not granted'}</span>
            <Button.Root type="button" variant="outline" disabled={busy||(!granted&&!tool.available)}
              aria-label={granted?'Revoke '+tool.title+' from '+profile.title:'Grant '+tool.title+' to '+profile.title}
              onclick={()=>{void change(tool.id,tool.revision,profile.id,!granted);}}>{granted?'Revoke':'Grant'}</Button.Root>
          </div>
        {/each}
      </article>
    {/each}
  {:else if loaded}
    <p>No tools are available in this workspace. Enable an extension that declares a tool to manage access here.</p>
  {/if}
</section>

<style>
  .tool-settings,article{display:grid;gap:.65rem;min-width:0}
  h2,h3,p{margin:0}
  article{padding:1rem;border:1px solid var(--border);border-radius:.5rem}
  .tool-agent{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:space-between;align-items:center}
  pre{white-space:pre-wrap;overflow-wrap:anywhere}
</style>
