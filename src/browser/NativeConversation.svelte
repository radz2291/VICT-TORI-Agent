<script lang="ts">
  import { setContext,tick,type Snippet } from 'svelte';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import * as Textarea from '@victframework/ui-ai-svelte/components/textarea';
  import * as Bubble from '@victframework/ui-ai-svelte/components/bubble';
  import * as Trace from '@victframework/ui-ai-svelte/components/trace';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Wrench from '@lucide/svelte/icons/wrench';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import type { InlineVersionCommand } from './inline-version-port';
  import ComposerOptions from './ComposerOptions.svelte';
  import TurnTraceThinking from './TurnTraceThinking.svelte';
  import type {ConversationEvent,ConversationActivity} from '@victframework/ui-ai-svelte';
  import { presentTrace } from './turn-trace-view';
  import ChatExtensionCard from './ChatExtensionCard.svelte';
  import { presentChatExtensionCards } from './chat-extension-view';
  import type { ChatExtensionAnswer } from '../host/chat-extension-cards';
  import { presentReplyThinking, type ReplyThinking } from './reasoning-view';
  import { composerOptionsDescriptor } from '../host/composer-options-authoring';
  import { SvelteSet } from 'svelte/reactivity';
  import { DocumentHost } from '@victframework/ui-svelte';
  import { aiAuthoringDescriptors, aiAuthoringImplementations } from '@victframework/ui-ai-svelte/authoring';
  import type { UiValue } from '@victframework/ui';
  import { isPinnedModelSelector } from '../host/model-selector-authoring';
  import type {
    NativeConversationDispatch,
    NativeConversationDocument,
    NativeConversationProjection,
    NativeConversationRelease,
    NativeConversationRequest,
    OneMessageModelChoice,
    ModelSelectionView,
    WorkspaceView,
  } from './port';

  interface Props {
    readonly release?: NativeConversationRelease;
    readonly document?: NativeConversationDocument;
    readonly projection?: NativeConversationProjection;
    readonly agentId?: string | null;
    readonly agents?: readonly { id: string; title: string }[];
    readonly onAgentChoice?: (id: string) => void;
    readonly modelChoice?: OneMessageModelChoice;
    readonly setupRequired?: boolean;
    readonly stage04LiveSendMode?: WorkspaceView['stage04LiveSendMode'];
    readonly oneMessageModels?: ModelSelectionView;
    readonly conversationModel?:Readonly<{id:string|null}>;
    readonly modelChanging?:boolean;
    readonly onModelChoice?: (choice: OneMessageModelChoice | undefined) => void;
    readonly onModelUsed?: (choice:OneMessageModelChoice)=>void;
    readonly hostDispatch?: NativeConversationDispatch;
    readonly feedTail?: Snippet;
    readonly orderedRows?:ReadonlyMap<string,readonly ConversationEvent[]>;
    readonly replyThinking?: ReadonlyMap<string,ReplyThinking>;
    readonly onInlineVersion?: (input:InlineVersionCommand)=>Promise<void>;
    readonly initialDraft?:string;
    readonly onDraftChange?:(value:string)=>void;
    readonly onChatExtensionAnswer?:(input:{sessionId:string;answer:ChatExtensionAnswer})=>Promise<boolean>;
  }

  let { release, document, projection, agentId, agents = [], onAgentChoice, hostDispatch, modelChoice, setupRequired, stage04LiveSendMode, oneMessageModels, conversationModel, modelChanging, onModelChoice, onModelUsed, onInlineVersion, initialDraft='', onDraftChange, onChatExtensionAnswer, feedTail, orderedRows = new Map(), replyThinking = new Map() }: Props = $props();

  const exact = new Set(['vict.ai.transcript@1', 'vict.ai.prompt-input@3', 'vict.ai.model-selector@1','tori.composer-options@1']);
  const descriptors = [...aiAuthoringDescriptors.filter(({ id, revision }) => exact.has(id + '@' + revision)), composerOptionsDescriptor];
  const modelSelectorPinned = isPinnedModelSelector(descriptors.find(item => item.id === 'vict.ai.model-selector'));
  const implementations = [...aiAuthoringImplementations.filter(({ extensionId, revision }) => exact.has(extensionId + '@' + revision)), {
    extensionId: composerOptionsDescriptor.id, revision: composerOptionsDescriptor.revision,
    rendererImplementationId: composerOptionsDescriptor.rendererImplementationId,
    abi: 'vict.ui-component-abi@1' as const, slots: ['model'], component: ComposerOptions,
  }];
  const sameRelease = (left: NativeConversationRelease | undefined, right: NativeConversationRelease) =>
    !!left && left.applicationVersion === right.applicationVersion &&
    left.selectionOccurrence === right.selectionOccurrence &&
    left.conversationSourceDigest === right.conversationSourceDigest;

  let selected = $derived.by(() => {
    if (!modelSelectorPinned || !release?.applicationVersion || !release.selectionOccurrence || !release.conversationSourceDigest ||
        !document || !projection || !sameRelease(release, document.release) || !sameRelease(release, projection.release) ||
        document.plan?.schema !== 'vict.ui-render-plan@1' ||
        !document.localState || !Array.isArray(document.plan.structure) ||
        !Array.isArray(document.plan.diagnostics) || !Array.isArray(document.plan.extensions) ||
        document.plan.documentId !== 'tori.conversation' || document.plan.revision !== '1' ||
        document.plan.sourceDigest !== release.conversationSourceDigest ||
        document.plan.diagnostics.some(({ severity }) => severity === 'error') ||
        document.plan.extensions.length !== exact.size ||
        new Set(document.plan.extensions.map(({ extensionId, revision }) => extensionId + '@' + revision)).size !== exact.size ||
        document.plan.extensions.some(({ extensionId, revision }) => !exact.has(extensionId + '@' + revision))) return undefined;
    return { document, projection };
  });

  const denied = { ok: false, code: 'CONVERSATION_ACTION_UNAVAILABLE' };
  let documentKey = $derived(JSON.stringify([release?.applicationVersion, release?.selectionOccurrence, release?.conversationSourceDigest, projection?.sessionId]));
  let scopeKey = $derived(JSON.stringify([documentKey, agentId]));
  // Scope pending state to this Conversation occurrence. A response from an old
  // scope cannot unlock the current composer.
  const pendingScopes = new SvelteSet<string>();
  let draftText = $state<{sessionId:string;value:string}>();
  let currentDraft = $derived(draftText && draftText.sessionId===projection?.sessionId?draftText.value:initialDraft);
  let conversationRoot = $state<HTMLElement>();
  const cards = $derived(projection?.chatExtensionCards??[]);
  const cardById = $derived(new Map(cards.map(card=>['tori.extension-card:'+card.id,card])));
  $effect.pre(()=>{
    const session=projection?.sessionId;
    const active=globalThis.document?.activeElement;
    const focused=active?.closest<HTMLElement>('[data-chat-extension-card]')?.dataset.chatExtensionCard;
    if(!session||!focused||!conversationRoot?.contains(active)||cardById.has('tori.extension-card:'+focused))return;
    void tick().then(()=>{
      if(projection?.sessionId!==session||active?.isConnected||globalThis.document.activeElement!==globalThis.document.body)return;
      conversationRoot?.querySelector<HTMLElement>('textarea[aria-label="Message"], textarea, button:not(:disabled)')?.focus();
    });
  });
  let modelUnavailableAt = $state<string>();
  let oversizedAt = $state<string>();
  let sendUnavailableAt = $state<string>();
  let resetSignal = $state<symbol>();
  const sendAttempts = new Map<string, string>();

  function onStateChange(key: string, value: UiValue) {
    if (key === 'message' && typeof value === 'string') {
      if(projection?.sessionId&&value!==currentDraft){
        draftText={sessionId:projection.sessionId,value};
        onDraftChange?.(value);
      }
      if(oversizedAt===scopeKey)oversizedAt=undefined;
      if(sendUnavailableAt===scopeKey)sendUnavailableAt=undefined;
    } else if (key === 'agentSelection' && typeof value === 'string' && value !== agentId &&
        !modelChanging && !selected?.projection.activeRunId && agents.some(item => item.id === value)) {
      onAgentChoice?.(value);
    } else if (key === 'modelSelection' && typeof value === 'string' && !projection?.activeRunId) {
      if (value === 'default') onModelChoice?.(undefined);
      else if (oneMessageModels?.models.some(item => item.id === value)) {
        onModelChoice?.({ id:value, settingsRevision:oneMessageModels.revision });
      }
    }
  }
  const defaultTitle = $derived(oneMessageModels?.models.find(item => item.id === oneMessageModels?.selectedModelId)?.title);
  const chosen = $derived(modelChoice?.settingsRevision === oneMessageModels?.revision
    ? oneMessageModels?.models.find(item => item.id === modelChoice?.id) : undefined);
  const conversationChoice = $derived(oneMessageModels?.models.find(item=>item.id===conversationModel?.id));
  const unavailableConversationModel = $derived(!!conversationModel?.id&&!conversationChoice);
  const modelData = $derived(JSON.stringify({ version:1, models:[
    { id:'default', label:conversationModel ? ('Use workspace default'+(defaultTitle?' \u00b7 '+defaultTitle:'')) :
      (defaultTitle?'Default \u00b7 '+defaultTitle:'Use workspace default'),group:'' },
    ...(oneMessageModels?.models.map(item => conversationModel
      ? {id:item.id,label:item.title,group:'Models for this chat'}
      : {id:item.id,label:'This message only \u00b7 '+item.title,group:'This message only'}) ?? []),
  ] }));
  let stateValues = $derived({
    agentData: JSON.stringify(agents.map(item=>({id:item.id,label:item.title}))),
    agentSelection: agentId ?? '',
    agentEnabled: !!(onAgentChoice && !selected?.projection.activeRunId && !modelChanging),
    composerPlaceholder:setupRequired ? 'Draft a message; set up a model to send.' : 'Write a message.',
    modelOptions:modelData,
    modelSelection:conversationModel
      ? (conversationChoice?.id ?? (unavailableConversationModel?'Choose model again':'default'))
      : (modelChoice ? chosen?.id ?? 'Choose model again' : 'default'),
    modelVisible:!!(oneMessageModels?.models.length || modelChoice || unavailableConversationModel),
    modelEnabled:!!(onModelChoice && !selected?.projection.activeRunId && !modelChanging),
    transcriptData: presentChatExtensionCards(presentTrace(presentReplyThinking(selected?.projection.transcriptData ?? '{"version":1,"messages":[]}',replyThinking),orderedRows),cards),
    message:currentDraft,
    running: typeof selected?.projection.activeRunId === 'string' && selected.projection.activeRunId.length > 0,
    sendEnabled: !!(hostDispatch && agentId && selected?.projection.sessionId && !selected.projection.activeRunId &&
      (selected.projection.canSend || (modelChoice && selected.projection.canChooseModel)) && !pendingScopes.has(scopeKey)),
    stopEnabled: !!(hostDispatch && agentId && selected?.projection.sessionId && selected.projection.activeRunId &&
      selected.projection.canStop && !pendingScopes.has(scopeKey)),
  });

  async function dispatch(actionId: string, input?: unknown) {
    const host = hostDispatch;
    const snapshot = selected?.projection;
    const occurrence = scopeKey;
    if (!host || !snapshot?.sessionId || pendingScopes.has(occurrence)) return denied;
    if(actionId==='tori.conversation.send')sendUnavailableAt=undefined;
    const binding = { release: snapshot.release, sessionId: snapshot.sessionId, projectionRevision: snapshot.revision };
    let intent: NativeConversationRequest;
    let attempt: string | undefined;
    if (actionId === 'tori.conversation.send' && stateValues.sendEnabled &&
        input && typeof input === 'object' && Object.keys(input).length === 1 &&
        'text' in input && typeof input.text === 'string' && input.text.trim().length > 0) {
      attempt = JSON.stringify([occurrence, input.text, modelChoice ?? null]);
      const requestId = sendAttempts.get(attempt) ?? crypto.randomUUID();
      sendAttempts.set(attempt, requestId);
      intent = { ...binding, actionId, text: input.text, requestId, ...(modelChoice ? {modelChoice} : {}) };
    } else if (actionId === 'tori.conversation.stop' && stateValues.stopEnabled && snapshot.activeRunId &&
        (input === undefined || (input !== null && typeof input === 'object' && Object.keys(input).length === 0))) {
      intent = { ...binding, actionId, runId: snapshot.activeRunId };
    } else return denied;
    pendingScopes.add(occurrence);
    modelUnavailableAt=undefined;
    try {
      const result = await host(intent);
      if (result?.ok !== true) {
        if(attempt!==undefined&&occurrence===scopeKey&&result?.code==='BODY_TOO_LARGE'){
          // The host rejected the body before admission; don't reset or shorten the draft.
          sendAttempts.delete(attempt);
          oversizedAt=occurrence;
        }
        if(attempt!==undefined&&occurrence===scopeKey&&result?.code==='MODEL_CHOICE_UNAVAILABLE'){
          sendAttempts.delete(attempt);
          modelUnavailableAt=occurrence;
        }else if(attempt!==undefined&&occurrence===scopeKey&&result?.code!=='BODY_TOO_LARGE'){
          sendUnavailableAt=occurrence;
        }
        return denied;
      }
      if (attempt !== undefined) {
        sendAttempts.delete(attempt);
        if (intent.actionId === 'tori.conversation.send' && occurrence === scopeKey && intent.text === currentDraft.trim()) {
          draftText={sessionId:snapshot.sessionId,value:''};
          onDraftChange?.('');
          resetSignal = Symbol('send-admitted');
        }
      }
      if(intent.actionId==='tori.conversation.send' && occurrence===scopeKey && intent.modelChoice)onModelUsed?.(intent.modelChoice);
      return { ok: true };
    } catch {
      if(attempt!==undefined&&occurrence===scopeKey)sendUnavailableAt=occurrence;
      return denied;
    } finally {
      pendingScopes.delete(occurrence);
    }
  }

  let editing=$state<{id:string;sessionId:string;text:string;requestId:string}|undefined>();
  let editError=$state('');
  let editBusy=$state(false);
  const available=$derived(projection?.inlineVersions);
  function editActive(id:string){return editing?.id===id&&editing.sessionId===projection?.sessionId;}
  setContext('vict.ai.transcript.activity-renderer@1',{get render(){return activityBody;},
    accept:(activity:ConversationActivity)=>cardById.has(activity.id)||/:trace:\d+:(?:thinking|tool-call|diagnostics)$/.test(activity.id)});
  setContext('vict.ai.transcript.feed-tail@1',{get content(){return feedTail;}});
  setContext('vict.ai.transcript.user-message@1',{isEditing:editActive, get editor(){return userEditor;},get actions(){return userActions;}});
  async function changeVersion(messageId:string,operation:'save'|'previous'|'next'){
    if(!projection||!onInlineVersion||editBusy||!available?.items.some(row=>row.messageId===messageId))return;
    const common={messageId,sessionId:projection.sessionId,projectionRevision:projection.revision,release:projection.release};
    const intent:InlineVersionCommand|undefined=operation==='save'
      ? (editing&&editActive(messageId)&&editing.text.trim()?{...common,operation,text:editing.text,requestId:editing.requestId}:undefined)
      : {...common,operation};
    if(!intent)return;
    editBusy=true;editError='';
    try {await onInlineVersion(intent);editing=undefined;}
    catch {editError=operation==='save'?'Edit not sent. Your draft is still here. Try again.':'Could not switch versions. Try again.';}
    finally {editBusy=false;}
  }
  function noNavigation() {
    // This leaf declares no navigation authority.
  }
</script>
{#snippet activityBody(activity:ConversationActivity)}
  {@const card=cardById.get(activity.id)}
  {@const sessionId=projection?.sessionId}
  {#if card&&sessionId}
    {#key card.id}
      <ChatExtensionCard {card} answer={onChatExtensionAnswer ? (answer)=>onChatExtensionAnswer!({sessionId,answer}) : undefined}/>
    {/key}
  {:else if activity.id.endsWith(':tool-call')}
    <p class="chat-tool-call"><Wrench size={14} aria-hidden="true" /> <span>{activity.title}</span></p>
  {:else if activity.id.endsWith(':diagnostics')}
    <Trace.Collapsible class="chat-response-details">
      <Trace.CollapsibleTrigger>{activity.title}</Trace.CollapsibleTrigger>
      <Trace.CollapsibleContent><pre>{activity.detail}</pre></Trace.CollapsibleContent>
    </Trace.Collapsible>
  {:else}
    <TurnTraceThinking {activity} active={!!projection?.activeRunId && activity.id.startsWith(projection.activeRunId+':')}/>
  {/if}
{/snippet}

{#if selected}
  {#key documentKey}
    {#if unavailableConversationModel}<p role="alert">The model saved for this chat is unavailable. Choose another model or use the workspace default. Your draft stays here.</p>{/if}
    {#if modelUnavailableAt===scopeKey}<p role="alert">That model is no longer available for this message. Your draft is still here. Choose a model again, or use your default.</p>{/if}
    {#if oversizedAt===scopeKey}<p role="alert">This message is too large to send. Your draft is unchanged. Split it into smaller messages.</p>{/if}
    {#if sendUnavailableAt===scopeKey}
      <p role="alert">{stage04LiveSendMode?'Message not sent. Your draft is still here.':'Message not sent. Your draft is still here. Try again.'}</p>
    {/if}
    {#if stage04LiveSendMode==='review-only'}
      <p role="status">Live sending has ended in this Film Practice Log preview. You can still review any saved candidate.</p>
    {:else if stage04LiveSendMode==='one-shot'}
      <p role="status">This preview sends only one approved Film Practice Log request.</p>
    {/if}
    <div bind:this={conversationRoot} style="display:contents">
    <DocumentHost
      plan={selected.document.plan}
      localState={selected.document.localState}
      {stateValues}
      extensionDescriptors={descriptors}
      extensionImplementations={implementations}
      {dispatch}
      {onStateChange}
      {resetSignal}
      navigate={noNavigation}
      as="section"
      ariaLabel="Conversation"
    />
    </div>
  {/key}
{:else}
  <p role="status">Conversation is unavailable for the current release.</p>
{/if}

{#snippet userEditor(message:{id:string;text:string})}
  {#if editing && editActive(message.id)}
    <div class="tori-edit-message">
      <Bubble.Root align="end" variant="muted" class="tori-edit-bubble">
        <Bubble.Content class="tori-edit-bubble-content">
          <div class="tori-edit-bubble-text">
            <span aria-hidden="true">{editing.text}{editing.text.length===0||editing.text.endsWith('\n')?'\u200b':''}</span>
            <Textarea.Root class="tori-edit-bubble-input" aria-label="Edit message" disabled={editBusy} bind:value={editing.text}/>
          </div>
        </Bubble.Content>
      </Bubble.Root>
      <div class="tori-version-actions">
        <Button.Root variant="ghost" class="tori-edit-control" type="button" disabled={editBusy} onclick={()=>{editing=undefined;editError='';}}>Cancel</Button.Root>
        <Button.Root variant="secondary" class="tori-edit-control" type="button" disabled={editBusy||!editing.text.trim()||editing.text===message.text} onclick={()=>void changeVersion(message.id,'save')}>Save</Button.Root>
      </div>
      {#if editError}<p role="alert">{editError}</p>{/if}
    </div>
  {/if}
{/snippet}
{#snippet userActions(message:{id:string;text:string})}
  {@const item=available?.items.find(row=>row.messageId===message.id)}
  {#if item && projection && onInlineVersion}
    <Button.Root variant="ghost" size="icon" type="button" aria-label="Edit message" disabled={editBusy}
      onclick={async()=>{editing={id:message.id,sessionId:projection!.sessionId,text:message.text,requestId:crypto.randomUUID()};editError='';await tick();document?.plan && globalThis.document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Edit message"]')?.focus();}}>
      <Pencil size={14} aria-hidden="true"/>
    </Button.Root>
    {#if item.total>1}
      <span class="tori-version-actions" aria-label="Message versions">
        <Button.Root variant="ghost" size="icon" aria-label="Previous version" disabled={editBusy||item.number===1}
          onclick={()=>void changeVersion(message.id,'previous')}><ChevronLeft size={14} aria-hidden="true"/></Button.Root>
        <span aria-label={'Version '+item.number+' of '+item.total}>{item.number} / {item.total}</span>
        <Button.Root variant="ghost" size="icon" aria-label="Next version" disabled={editBusy||item.number===item.total}
          onclick={()=>void changeVersion(message.id,'next')}><ChevronRight size={14} aria-hidden="true"/></Button.Root>
      </span>
      {#if editError && !editing}<span role="alert">{editError}</span>{/if}
    {/if}
  {/if}
{/snippet}
<style>
  .chat-tool-call{display:flex;align-items:center;gap:.45rem;color:var(--tori-muted-ink);font-size:.8125rem;overflow-wrap:anywhere}
  .chat-tool-call :global(svg){flex:none}
  :global(.chat-response-details){color:var(--tori-muted-ink);font-size:.8125rem;max-inline-size:100%}
  :global(.chat-response-details) pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:.55rem .7rem;border-radius:var(--tori-radius);background:var(--tori-muted);color:var(--tori-ink)}
  .tori-edit-message{display:flex;flex-direction:column;box-sizing:border-box;inline-size:100%;min-inline-size:0}
  .tori-edit-message :global(.tori-edit-bubble-content:focus-within){border-color:var(--tori-focus)}
  .tori-edit-bubble-text{position:relative;min-inline-size:0;white-space:normal}
  .tori-edit-bubble-text > span{display:block;visibility:hidden;white-space:pre-wrap;overflow-wrap:anywhere}
  .tori-edit-bubble-text :global(textarea.tori-edit-bubble-input){
    position:absolute;inset:0;display:block;box-sizing:border-box;inline-size:100%;block-size:100%;
    min-inline-size:0;min-block-size:0;margin:0;padding:0;border:0;border-radius:0;background:transparent;
    color:inherit;font:inherit;letter-spacing:inherit;white-space:pre-wrap;overflow-wrap:anywhere;
    outline:none;box-shadow:none;resize:none;
  }
  .tori-edit-message :global(.tori-edit-control){min-block-size:2rem;padding-inline:.65rem;border-radius:var(--tori-radius)}
  .tori-edit-message :global(button.tori-edit-control:last-child){background:var(--tori-secondary);color:var(--tori-ink)}
  .tori-edit-message :global(button.tori-edit-control:last-child:hover:not(:disabled)){background:var(--tori-selected)}
  .tori-edit-message :global(button.tori-edit-control:last-child:disabled){color:var(--tori-muted-ink)}
  .tori-edit-bubble-text :global(textarea.tori-edit-bubble-input:focus-visible){border:0;outline:none;box-shadow:none;background:transparent}
  .tori-version-actions{display:inline-flex;align-items:center;gap:.2rem}
  .tori-edit-message .tori-version-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:.35rem;margin-top:.3rem}
</style>
