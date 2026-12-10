<script lang="ts">
  import { b1CatalogDescriptors,b1CatalogImplementations,DocumentHost } from '@victframework/ui-svelte';
  import type { UiValue } from '@victframework/ui';
  import type { ChatExtensionAnswer,ChatExtensionCardView } from '../host/chat-extension-cards';

  let { card,answer }:{card:ChatExtensionCardView;answer?:(input:ChatExtensionAnswer)=>Promise<boolean>}=$props();
  const allowed=new Set(['vict.catalog.button@1','vict.catalog.radio-group@1']);
  const descriptors=b1CatalogDescriptors.filter(({id,revision})=>allowed.has(id+'@'+revision));
  const implementations=b1CatalogImplementations.filter(({extensionId,revision})=>allowed.has(extensionId+'@'+revision));
  let choice=$state('');
  let busy=$state(false);
  let error=$state(false);
  let attempt: {option:string;revision:number;key:string}|undefined;
  const trusted=$derived(card.document?.plan.schema==='vict.ui-render-plan@1'&&
    !!card.document.plan.sourceDigest&&card.document.plan.diagnostics.every(x=>x.severity!=='error')&&
    card.document.plan.extensions.every(x=>allowed.has(x.extensionId+'@'+x.revision)));
  const selection=$derived(card.options.find(item=>item.id===card.selected));
  const denied={ok:false,code:'CHAT_EXTENSION_ANSWER_UNAVAILABLE'} as const;
  function onCardStateChange(key:string,value:UiValue){
    if(key==='choice'&&typeof value==='string'&&(!value||card.options.some(option=>option.id===value))){choice=value;error=false;}
  }
  async function dispatch(actionId:string,input:unknown){
    if(!trusted||!answer||busy||card.selected||actionId!==card.answerActionId||!input||typeof input!=='object'||
      Object.keys(input).length!==1||!('optionId' in input)||input.optionId!==choice||
      !card.options.some(option=>option.id===choice))return denied;
    const revision=card.revision;
    if(!attempt||attempt.option!==choice||attempt.revision!==revision)attempt={option:choice,revision,key:crypto.randomUUID()};
    busy=true;error=false;
    try{
      if(!await answer({cardId:card.id,requestId:attempt.key,expectedRevision:revision,optionId:choice})){
        error=true;return denied;
      }
      return {ok:true} as const;
    }catch{error=true;return denied;}
    finally{busy=false;}
  }
</script>

<div class="tori-chat-extension-card" data-chat-extension-card={card.id}>
  {#if card.document && trusted && answer && !card.selected}
    <DocumentHost plan={card.document.plan} localState={card.document.localState} view={{options:card.options.map(({id,label})=>({value:id,label}))}}
      extensionDescriptors={descriptors} extensionImplementations={implementations}
      stateValues={{prompt:card.prompt,choice,busy,answered:false,answerEnabled:!!choice&&!busy}}
      onStateChange={onCardStateChange} {dispatch} navigate={()=>{}} as="section" ariaLabel={card.prompt}/>
    {#if error}<p role="alert">That answer could not be saved. Refresh or try again.</p>{/if}
  {:else if selection}
    <p>{card.prompt}</p>
    <p role="status">Selected: {selection.label}</p>
  {:else}
    <p>{card.prompt}</p>
    {#if card.historical}<p role="status">This choice is no longer available.</p>{/if}
  {/if}
</div>

<style>
  .tori-chat-extension-card{padding:.75rem 1rem;border:1px solid var(--tori-border);border-radius:var(--tori-radius);max-inline-size:34rem;}
  p{margin:.35rem 0;color:var(--tori-muted-ink);}
</style>

