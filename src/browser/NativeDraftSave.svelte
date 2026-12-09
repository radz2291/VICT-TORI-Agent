<script lang="ts">
  import { DocumentHost,b1CatalogDescriptors,b1CatalogImplementations } from '@victframework/ui-svelte';
  import { isPinnedAgentDraftButton } from '../host/agent-draft-authoring';
  import type { NativeDraftDocument } from './instructions-port';

  const action='tori.agent-draft.save';
  const descriptors=b1CatalogDescriptors.filter(entry=>entry.id==='vict.catalog.button'&&entry.revision==='1');
  const implementations=b1CatalogImplementations.filter(entry=>entry.extensionId==='vict.catalog.button'&&entry.revision==='1');
  let {document,agentId,revision,instructions,busy,onSave}:{
    document:NativeDraftDocument;agentId:string;revision:number;instructions:string;
    busy:boolean;onSave:(generation:string)=>Promise<boolean>;
  }=$props();
  const stateValues=$derived({agentId,revision,instructions,disabled:busy,label:busy?'Saving.':'Save draft'});
  async function dispatch(id:string,input?:unknown){
    if(id!==action||busy||!input||typeof input!=='object'||Object.keys(input).length!==3||
      !('agentId' in input)||input.agentId!==agentId||!('revision' in input)||input.revision!==revision||
      !('instructions' in input)||input.instructions!==instructions)return {ok:false};
    return {ok:await onSave(document.generation)};
  }
  function noNavigation(){}
</script>

<div class="native-draft-save">
  {#if isPinnedAgentDraftButton(descriptors[0])}<DocumentHost plan={document.plan} localState={document.localState}
    {stateValues} extensionDescriptors={descriptors} extensionImplementations={implementations}
    {dispatch} navigate={noNavigation} as="div" />
  {:else}<p role="status">Save is unavailable for this release. Your edits are still here.</p>{/if}
</div>

<style>
  .native-draft-save :global([data-testid="catalog-button"] > button){
    min-height:2.25rem;background:var(--tori-primary);border-color:var(--tori-primary);
    color:var(--tori-on-primary);padding-inline:.85rem;font-size:.83rem
  }
  .native-draft-save :global([data-testid="catalog-button"]){margin:0;padding:0}
</style>
