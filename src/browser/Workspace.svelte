<script lang="ts">
  import ConversationFiles from './ConversationFiles.svelte';
  import ConversationPdfFiles from './ConversationPdfFiles.svelte';
  import ConversationPngFiles from './ConversationPngFiles.svelte';
  import type {DraftFileAttachment,FileAttachmentChoice} from './port';
  import ArchiveIcon from '@lucide/svelte/icons/archive';
  import { AlertDialog } from '@victframework/ui-svelte/catalog/alert-dialog';
  import type { ArchivedDeleteSelection } from './archived-delete-port';
  import { Dialog } from '@victframework/ui-svelte/catalog/dialog';
  import ChatActions from './ChatActions.svelte';
  import type { ChatMetadataMutation } from '../workspace/store';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import { onMount, tick, type Snippet } from 'svelte';
  import { Conversation } from '@victframework/ui-ai-svelte';
  import { PromptInput, Reasoning, Tool } from '@victframework/ui-ai-svelte/patterns';
  import { ControlScope } from '@victframework/ui-svelte';
  import { Select } from '@victframework/ui-svelte/catalog/select';
  import { Button } from '@victframework/ui-svelte/catalog/button';
  import NativeConversation from './NativeConversation.svelte';
  import {traceEvents} from './turn-trace-view';
  import ActivityIcon from '@lucide/svelte/icons/activity';
  import Stage02Activity from './Stage02Activity.svelte';
  import Environment from './Environment.svelte';
  import { acceptReasoning, reconcileReasoning, replyThinkingOf, thinkingText, type ReasoningView, type ReplyThinking } from './reasoning-view';
  import { sameExtensionActivation, type WorkspaceExtensionSurface } from '../extensions/ui-contract';
  import type { NativeConversationDispatch, OneMessageModelChoice, WorkspacePort, WorkspaceView } from './port';

  let { port, extensionSurface }: {
    port?: WorkspacePort;
    extensionSurface?: Snippet<[surface: WorkspaceExtensionSurface, sessionId: string, initialArtifactId?: string]>;
  } = $props();
  let view = $state.raw<WorkspaceView>();
  let error = $state('');
  let fileDialogOpen = $state(false);
  let fileDialogSession = $state<string>();
  let fileDialogFrom:HTMLElement|undefined;
  $effect(()=>{if(fileDialogOpen&&view?.sessionId!==fileDialogSession)fileDialogOpen=false;});

  let nativeConversationRequired = $state(false);
  let disconnected = $state(false);
  let draft = $state('');
  const nativeDrafts = new Map<string, string>();
  function rememberDraft(sessionId: string, text: string) {
    if (text.length) nativeDrafts.set(sessionId, text);
    else nativeDrafts.delete(sessionId);
  }
  let oneMessageChoice = $state<OneMessageModelChoice>();
  let pending = $state(false);
  let archiveOpen = $state(false);
  let archiveFrom:HTMLElement|undefined;
  let archiveError=$state('');
  let restoring=$state<string>();
  let deleteEligible=$state.raw<readonly ArchivedDeleteSelection[]>([]);
  let deleteTarget=$state<{scope:ArchivedDeleteSelection;receiptId:string;title:string}>();
  let deleteBusy=$state(false);
  let deleteMessage=$state('');
  let eligibilityVersion=0;
  async function refreshDeleteEligibility(){
    const version=++eligibilityVersion;
    const available=await port?.archivedDeletion?.eligible().catch(()=>[])??[];
    if(version===eligibilityVersion&&archiveOpen)deleteEligible=available;
  }
  function canDelete(id:string,revision:number){
    return deleteEligible.some(x=>x.chatId===id&&x.archiveRevision===revision);
  }
  async function prepareDelete(chatId:string,archiveRevision:number){
    if(deleteBusy||!port?.archivedDeletion||!canDelete(chatId,archiveRevision))return;
    deleteBusy=true;archiveError='';deleteMessage='';
    const scope={chatId,archiveRevision};
    try{
      const outcome=await port.archivedDeletion.request({operation:'prepare',...scope});
      if(outcome.status!=='confirmation-required'){archiveError='This chat is not available for deletion.';return;}
      if(!archiveOpen||!canDelete(chatId,archiveRevision)){
        await port.archivedDeletion.request({operation:'cancel',...scope,receiptId:outcome.receiptId});return;
      }
      deleteTarget={scope,receiptId:outcome.receiptId,title:outcome.title};
    }catch{archiveError='Could not prepare deletion. No deletion was requested.';}
    finally{deleteBusy=false;}
  }
  async function cancelDelete(){
    const target=deleteTarget;
    if(!target||deleteBusy)return;
    deleteTarget=undefined;
    try{await port?.archivedDeletion?.request({operation:'cancel',...target.scope,receiptId:target.receiptId});}
    catch{/* No confirmation was issued. The receipt expires. */}
  }
  async function confirmDelete(){
    const target=deleteTarget;
    if(!target||deleteBusy||!port?.archivedDeletion)return;
    deleteBusy=true;archiveError='';
    try{
      const result=await port.archivedDeletion.request({operation:'confirm',...target.scope,receiptId:target.receiptId});
      if(result.status==='deleted')deleteMessage='Chat deleted.';
      else if(result.status==='deleting')deleteMessage='Deletion started. Restart this workspace to finish.';
      else if(result.status==='refused')archiveError='This chat changed. Deletion was refused.';
      else archiveError='Could not verify deletion. Reopen Archived chats to check.';
    }catch{archiveError='Could not verify deletion. Reopen Archived chats to check.';}
    finally{deleteTarget=undefined;deleteBusy=false;void refreshDeleteEligibility();}
  }
  let chatMetadata=$derived(view?.chatManagement);
  let archivedChats=$derived(chatMetadata?.filter(chat=>chat.archived)??[]);
  let currentChat=$derived(chatMetadata?.find(chat=>chat.id===session?.id));
  const chatAction=(input:ChatMetadataMutation)=>{
    if(!port?.manageConversation)throw new Error('Chat action unavailable');
    return port.manageConversation(input);
  };
  function openArchived(event:MouseEvent){
    archiveFrom=event.currentTarget instanceof HTMLElement?event.currentTarget:undefined;
    archiveError='';deleteMessage='';deleteEligible=[];archiveOpen=true;void refreshDeleteEligibility();
  }
  function chatActionFallback(){
    const el=document.querySelector<HTMLElement>('.sidebar [aria-current="page"]') ??
      document.querySelector<HTMLElement>('.sidebar .archived-chats');
    if(el?.getClientRects().length)el.focus();
    else document.querySelector<HTMLElement>('.topbar .archived-chats')?.focus();
  }
  async function restoreChat(id:string,revision:number){
    if(restoring)return;
    restoring=id;archiveError='';
    try{await chatAction({operation:'restore',sessionId:id,expectedRevision:revision});}
    catch{archiveError='This chat changed elsewhere. Try again.';}
    finally{restoring=undefined;void refreshDeleteEligibility();}
  }
  let reasoning = $state.raw<ReasoningView>();
  let thinkingByChat = $state.raw<ReadonlyMap<string,ReadonlyMap<string,ReplyThinking>>>(new Map());
  const emptyThinking:ReadonlyMap<string,ReplyThinking>=new Map();
  let visibleThinking=$derived.by(()=>{
    const ephemeral=view?.sessionId?thinkingByChat.get(view.sessionId):undefined;
    if(!view?.savedThinking?.length)return ephemeral??emptyThinking;
    const combined=new Map(ephemeral);
    for(const {replyId,displayKind,text,ordered} of view.savedThinking)
      if(displayKind!=='trace'&&!ordered?.length)combined.set(replyId,{displayKind,text});
    return combined;
  });
  let orderedRows=$derived.by(()=>{
    const rows=new Map<string,ReturnType<typeof traceEvents>>();
    for(const item of view?.savedThinking??[]){
      const turn=view?.messages.find(row=>row.id===item.replyId)?.replyToRun;
      if(turn&&item.ordered?.length)rows.set(turn+':assistant',traceEvents(item.ordered));
    }
    if(view?.liveTrace){
      const current=reasoning?.turnId===view.run?.id?reasoning:undefined;
      rows.set(view.liveTrace.id,traceEvents(view.liveTrace.parts,ids=>current?.unavailable?'Earlier Thinking is unavailable while this reply is still streaming.':thinkingText(current,ids)));
    }
    return rows;
  });
  let stoppedReasoningTurn: string|undefined;
  let pendingSend: {sessionId:string;requestId:string;text:string}|undefined;
  let showEnvironment = $state(typeof window!=='undefined'&&window.location.hash==='#environment');
  let openedEnvironment = $state(typeof window!=='undefined'&&window.location.hash==='#environment');
  let showActivity = $state(false);
  type ExtensionSelection = {
    surface: WorkspaceExtensionSurface;
    sessionId: string;
    artifactId?: string;
  };
  const extensionHashPrefix = '#extension/';
  let extensionSelection = $state.raw<ExtensionSelection>();
  let extensionNotice = $state('');
  let refreshExtensionReferences: (() => Promise<void>) | undefined;
  let activationSettled: (() => void) | undefined;
  let extensionSurfaces = $derived(extensionSurface ? view?.extensionSurfaces ?? [] : []);
  const mountedSurface = (next: WorkspaceView, selected: ExtensionSelection) => next.extensionSurfaces?.find(item =>
    item.id === selected.surface.id && item.revision === selected.surface.revision &&
    sameExtensionActivation(selected.surface.activation, item.activation));
  let activeExtension = $derived(view && extensionSelection?.sessionId === view.sessionId && extensionSelection
    ? mountedSurface(view, extensionSelection) : undefined);
  let linkedExtensions = $derived((view?.extensionReferences ?? []).flatMap(reference => {
    const surface = extensionSurfaces.find(item => item.id === reference.surfaceId);
    return surface ? [{ reference, surface }] : [];
  }));
  let stage02 = $derived(view?.stage02 ? port?.stage02 : undefined);
  let activityVisible = $derived(!!stage02 && showActivity);
  let showSecondary = $derived(showEnvironment || activityVisible || !!activeExtension);
  let workspaceHeading = $state<HTMLHeadingElement>();
  function setExtensionFragment(fragment: string) {
    const url = new URL(window.location.href);
    if (url.hash === fragment) return;
    url.hash = fragment;
    window.history.replaceState(window.history.state, '', url);
  }
  function leaveExtension() {
    extensionSelection = undefined;
    if (window.location.hash.startsWith(extensionHashPrefix)) setExtensionFragment('');
  }
  function applyInitialExtension(next: WorkspaceView) {
    const hash = window.location.hash;
    if (!hash.startsWith(extensionHashPrefix) || !extensionSurface) return;
    const [id, occurrence, epoch, ...rest] = hash.slice(extensionHashPrefix.length).split('/');
    const selected = !rest.length && next.sessionId && next.extensionSurfaces?.find(item =>
      encodeURIComponent(item.id) === id && String(item.activation.selectionOccurrence) === occurrence &&
      String(item.activation.epoch) === epoch);
    if (!selected || !next.sessionId) {
      setExtensionFragment('');
      extensionNotice = 'That extension view is no longer available. You can choose an enabled extension from the workspace.';
      return;
    }
    extensionSelection = { surface: selected, sessionId: next.sessionId };
  }
  async function openExtension(surface: WorkspaceExtensionSurface, artifactId?: string) {
    const sessionId = view?.sessionId;
    if (!extensionSurface || !sessionId || !view || !mountedSurface(view, { surface, sessionId })) return;
    if (artifactId && !view.extensionReferences?.some(reference => reference.surfaceId === surface.id && reference.artifactId === artifactId)) return;
    showEnvironment = false;
    showActivity = false;
    extensionNotice = '';
    extensionSelection = { surface, sessionId, artifactId };
    const { selectionOccurrence, epoch } = surface.activation;
    setExtensionFragment(extensionHashPrefix + encodeURIComponent(surface.id) + '/' + selectionOccurrence + '/' + epoch);
    await tick();
    if (activeExtension) workspaceHeading?.focus();
  }
  async function restoreAfterExtensionChange(selected: ExtensionSelection, next: WorkspaceView, removed: boolean) {
    leaveExtension();
    showEnvironment = false;
    showActivity = false;
    if (removed) extensionNotice = selected.surface.title + ' was turned off. Your saved work is still available when you turn it back on.';
    if (removed && next.sessionId !== selected.sessionId && next.sessions.some(item => item.id === selected.sessionId)) {
      await request(async () => { await port?.selectSession(selected.sessionId); }, 'Could not reopen the original chat. You can choose it from Conversations.');
    }
    await tick();
    if (!showEnvironment && !activeExtension && !activityVisible) workspaceHeading?.focus();
  }
  async function reopenChat() {
    backToChat();
    await tick();
    workspaceHeading?.focus();
    await refreshExtensionReferences?.();
  }
  async function openActivity() {
    leaveExtension();
    extensionNotice = '';
    showEnvironment = false;
    showActivity = true;
    await tick();
    if (activityVisible) workspaceHeading?.focus();
  }
  function backToChat() {
    leaveExtension();
    extensionNotice = '';
    showEnvironment = false;
    showActivity = false;
  }
  async function closeEnvironment() {
    showEnvironment = false;
    await tick();
    workspaceHeading?.focus();
  }
  function openEnvironment() {
    extensionNotice = '';
    showActivity = false;
    openedEnvironment = true;
    showEnvironment = true;
  }
  let session = $derived(view?.sessions.find(item => item.id === view?.sessionId));
  let agent = $derived(view?.agents.find(item => item.id === view?.agentId));
  let agentUnavailable = $derived(view?.responderRevision !== undefined && !agent);
  let running = $derived(view?.run?.phase === 'running');

  onMount(() => {
    if (!port) return;
    let mounted = true;
    let checkedRoute = false;
    const accept = (next: WorkspaceView) => {
      const beforeEpoch=view?.stage02Epoch??0, nextEpoch=next.stage02Epoch??0;
      if (!mounted || disconnected || nextEpoch<beforeEpoch ||
          (view && nextEpoch===beforeEpoch && next.revision <= view.revision)) return;
      if (view?.sessionId !== next.sessionId) { draft = ''; oneMessageChoice=undefined; }
      else if(view?.agentId!==next.agentId) oneMessageChoice=undefined;
      const sameSession=view?.sessionId===next.sessionId;
      const oldRelease=view?.nativeConversation?.release;
      const newRelease=next.nativeConversation?.release;
      const releaseChanged=!!oldRelease&&(!newRelease||oldRelease.selectionOccurrence!==newRelease.selectionOccurrence);
      if(releaseChanged)thinkingByChat=new Map();
      const captured=reconcileReasoning(reasoning,sameSession&&!releaseChanged,next.run);
      const finishedThinking=replyThinkingOf(captured);
      if(next.sessionId&&next.run?.phase==='completed'&&captured&&finishedThinking){
        const replies=next.messages.filter(message=>message.role==='assistant'&&message.replyToRun===captured.turnId);
        if(replies.length===1){
          const id=replies[0]!.id;
          const existing=thinkingByChat.get(next.sessionId)??emptyThinking;
          if(!existing.has(id))thinkingByChat=new Map(thinkingByChat).set(next.sessionId,new Map(existing).set(id,finishedThinking));
        }
      }
      reasoning=next.run?.phase==='running'?captured:undefined;
      if (next.nativeConversation !== undefined) nativeConversationRequired = true;
      const selected = extensionSelection;
      view = next;
      if (!checkedRoute) {
        checkedRoute = true;
        applyInitialExtension(next);
      } else if (selected) {
        const removed = !mountedSurface(next, selected);
        if (removed || next.sessionId !== selected.sessionId) void restoreAfterExtensionChange(selected, next, removed);
      }
    };
    refreshExtensionReferences = async () => {
      const sessionId = view?.sessionId;
      if (!sessionId) return;
      try {
        const next = await port.read();
        if (!mounted || disconnected || !view || next.sessionId !== sessionId || view.sessionId !== sessionId) return;
        if (next.revision === view.revision && (next.stage02Epoch ?? 0) === (view.stage02Epoch ?? 0)) {
          // The workspace and brief revisions are independent. Copy only the
          // freshly scoped reference when the workspace snapshot itself did not change.
          view = { ...view, extensionReferences: next.extensionReferences };
        } else accept(next);
      } catch { /* Chat remains available through the existing subscribed projection. */ }
    };
    activationSettled = () => { void port.read().then(accept, () => { /* Next subscription snapshot will retry. */ }); };
    const fail = () => { if (mounted && !disconnected && !view) error = 'Could not open your private workspace.'; };
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = port.subscribe(accept, () => {
        leaveExtension(); nativeDrafts.clear();
        disconnected = true; view = undefined; draft = ''; error = ''; reasoning=undefined; thinkingByChat=new Map(); pendingSend=undefined;
      }, frame=>{
        const run=view?.run;
        if(!mounted||disconnected||run?.phase!=='running'||run.id===stoppedReasoningTurn)return;
        if(frame===null){
          if(reasoning)reasoning={turnId:run.id,unavailable:true};
          return;
        }
        reasoning=acceptReasoning(reasoning,run.id,frame);
      });
      void port.read().then(accept, fail);
    } catch { fail(); }
    return () => { mounted = false; refreshExtensionReferences = undefined; activationSettled = undefined; nativeDrafts.clear(); unsubscribe?.(); };
  });
  async function request(action: () => Promise<void>, failure: string) {
    if (pending) return;
    error = '';
    pending = true;
    try { await action(); } catch { if (!disconnected) error = failure; } finally { pending = false; }
  }
  function select(kind: 'agent' | 'session', id: string) {
    const host = port;
    if (!host || !id) return;
    const context=view?.sessionId&&view.responderRevision!==undefined
      ? {sessionId:view.sessionId,responderRevision:view.responderRevision}:undefined;
    void request(() => kind === 'agent' ? host.selectAgent(id,context) : host.selectSession(id), 'Could not change the selection.');
  }
  function chooseComposerModel(choice:OneMessageModelChoice|undefined){
    if(!view?.conversationModel){ oneMessageChoice=choice;return; }
    const snapshot=view;
    const id=choice?.id??null;
    if(!snapshot.sessionId||!snapshot.oneMessageModels||!port?.selectConversationModel||
       id===snapshot.conversationModel?.id || (choice && choice.settingsRevision!==snapshot.oneMessageModels.revision)) return;
    const select=port.selectConversationModel;
    const sessionId=snapshot.sessionId;
    const settingsRevision=snapshot.oneMessageModels.revision;
    void request(()=>select({id,sessionId,settingsRevision,projectionRevision:snapshot.revision}),
      'Could not change the model for this chat. Check the available models and try again.');
  }
  function startChat() {
    const host = port;
    if (host?.createConversation) void request(async () => { await host.createConversation?.(); backToChat(); }, 'Could not start a new chat.');
  }
  function send(text: string) {
    const host = port;
    if (!host || !session || !agent || running) return;
    const sessionId = session.id;
    const attempt = pendingSend?.sessionId===sessionId && pendingSend.text===text
      ? pendingSend : {sessionId,requestId:crypto.randomUUID(),text};
    pendingSend = attempt;
    void request(async () => {
      await host.send(text,{sessionId,requestId:attempt.requestId});
      if(pendingSend===attempt)pendingSend=undefined;
      if (view?.sessionId === sessionId && draft.trim() === text) draft = '';
    }, 'I couldn’t confirm your message was sent. Retry to check without sending it twice.');
  }
  function clearReasoningForStop(turnId: string) {
    if (view?.run?.phase !== 'running' || view.run.id !== turnId) return;
    stoppedReasoningTurn=turnId;
    reasoning=undefined;
  }
  let fileDraft=$state.raw<{choice:FileAttachmentChoice;files:readonly DraftFileAttachment[]}>();
  let noteDraft=$state.raw<{sessionId:string;ticket:string;label:string}>();
  const noteChoice=$derived(view?.nativeConversation?.projection?.workingMemoryChoice);
  const visibleNoteDraft=$derived(noteDraft?.sessionId===view?.sessionId?noteDraft:undefined);
  const noteBlocked=$derived(!!visibleNoteDraft&&(!!oneMessageChoice||!!visibleFileDraft||noteChoice?.ticket!==visibleNoteDraft.ticket));
  $effect(()=>{const id=view?.sessionId;if(noteDraft&&noteDraft.sessionId!==id)noteDraft=undefined;});
  const fileChoice=$derived(view?.nativeConversation?.projection?.fileAttachmentChoice);
  const pdfChoice=$derived(view?.nativeConversation?.projection?.pdfAttachmentChoice);
  const pngChoice=$derived(fileChoice?.pngAvailable?{...fileChoice,mode:'image-only' as const}:undefined);
  const visibleFileDraft=$derived(fileDraft?.choice.sessionId===view?.sessionId?fileDraft:undefined);
  $effect(()=>{const id=view?.sessionId;if(fileDraft&&fileDraft.choice.sessionId!==id)fileDraft=undefined;});
  const sameFileChoice=(a:FileAttachmentChoice,b:FileAttachmentChoice|undefined)=>!!b&&
    a.sessionId===b.sessionId&&a.connectionId===b.connectionId&&a.modelId===b.modelId&&a.settingsRevision===b.settingsRevision&&
    (a.mode==='document-only'?b.mode==='document-only'&&a.confirmationId===b.confirmationId:a.mode==='file-only'||b.pngAvailable===true);
  let attachmentBlocked=$derived(!!visibleFileDraft&&(!sameFileChoice(visibleFileDraft.choice,visibleFileDraft.choice.mode==='document-only'?pdfChoice:fileChoice)||!!oneMessageChoice));
  function toggleAttached(file:DraftFileAttachment,selected:boolean,choice:FileAttachmentChoice){
    if(!sameFileChoice(choice,choice.mode==='document-only'?pdfChoice:fileChoice)||choice.sessionId!==view?.sessionId||oneMessageChoice||visibleNoteDraft)return;
    if(visibleFileDraft&&visibleFileDraft.choice.mode!==choice.mode)return;
    const previous=visibleFileDraft&&sameFileChoice(visibleFileDraft.choice,choice)?visibleFileDraft.files:[];
    const others=previous.filter(item=>item.fileId!==file.fileId);
    const files=selected?[...(choice.mode!=='file-only'?[]:others),{fileId:file.fileId,revision:file.revision,name:file.name}]:others;
    fileDraft=files.length?{choice,files}:undefined;
  }
  const dispatchNative: NativeConversationDispatch = async intent => {
    const dispatch=port?.dispatchNativeConversation;
    if (!dispatch) return {ok:false};
    if (intent.actionId==='tori.conversation.stop') clearReasoningForStop(intent.runId);
    if(intent.actionId==='tori.conversation.send'&&visibleFileDraft){
      const draft=visibleFileDraft;
      if(attachmentBlocked||intent.modelChoice||intent.sessionId!==draft.choice.sessionId)return {ok:false};
      const {mode,connectionId,modelId,settingsRevision,confirmationId}=draft.choice;
      const result=await dispatch({...intent,fileSend:{attachmentConsent:{mode,connectionId,modelId,settingsRevision,...(confirmationId?{confirmationId}:{})},
        attachments:draft.files.map(({fileId,revision})=>({fileId,revision}))}});
      if(result.ok&&fileDraft===draft)fileDraft=undefined;
      return result;
    }
    if(intent.actionId==='tori.conversation.send'&&visibleNoteDraft){
      const draft=visibleNoteDraft;
      if(noteBlocked||intent.modelChoice||intent.sessionId!==draft.sessionId)return {ok:false};
      const result=await dispatch({...intent,workingMemoryTicket:draft.ticket});
      if(result.ok&&noteDraft===draft)noteDraft=undefined;
      return result;
    }
    return dispatch(intent);
  };
  function stop() {
    const host = port;
    const run = view?.run;
    if (host && run?.phase==='running') {
      clearReasoningForStop(run.id);
      void request(() => host.stop(), 'Could not stop the response. Try again.');
    }
  }
  let hasSettings = $derived(!!(port?.instructions || port?.providerConnections || view?.modelSelection || stage02));
  let setupRequired = $derived(nativeConversationRequired && hasSettings && !running && !view?.run && !view?.conversationModel?.id &&
    !view?.messages.length && !!view?.nativeConversation?.projection &&
    !view.nativeConversation.projection.canSend && !view.nativeConversation.projection.canChooseModel);
  let defaultModel = $derived(view?.oneMessageModels?.models.find(item => item.id === view?.oneMessageModels?.selectedModelId));
  let chosenModel = $derived(oneMessageChoice?.settingsRevision === view?.oneMessageModels?.revision
    ? view?.oneMessageModels?.models.find(item => item.id === oneMessageChoice?.id)
    : undefined);
</script>

<ControlScope>
  <div class="tori-shell">
    <aside class="sidebar" aria-label="Tori workspace">
      <div class="brand"><span class="brand-mark" aria-hidden="true">T</span><span>Tori</span></div>
      {#if view}
        <nav class="conversation-nav" aria-label="Conversations">
          {#if (view.conversationModel || chatMetadata) && port?.createConversation}
            <Button.Root type="button" class="conversation-new" disabled={pending} onclick={startChat}>
              <PenLine size={16} aria-hidden="true" /> <span>New chat</span>
            </Button.Root>
          {/if}
          <p class="eyebrow">Conversations</p>
          {#each view.sessions as item (item.id)}
            {@const metadata=chatMetadata?.find(chat=>chat.id===item.id)}
            <div class="conversation-row">
              <Button.Root type="button" class="conversation-link" aria-current={!showSecondary && item.id === session?.id ? 'page' : undefined}
                disabled={pending} onclick={() => {backToChat(); if(item.id !== session?.id) select('session',item.id);}}>
                <span>{item.title}</span>
              </Button.Root>
              {#if metadata}<ChatActions chat={metadata} disabled={pending||metadata.busy} manage={chatAction} fallback={chatActionFallback} />{/if}
            </div>
          {/each}
          {#if chatMetadata}<Button.Root type="button" class="conversation-new archived-chats" onclick={openArchived}><ArchiveIcon size={15} aria-hidden="true" /> Archived chats</Button.Root>{/if}
        </nav>
      {/if}
      <div class="sidebar-bottom">
        {#if view?.sessionId && extensionSurfaces.length}
          <nav class="workspace-extensions" aria-label="Workspace extensions">
            {#each extensionSurfaces as item (item.id)}
              <Button.Root type="button" class="settings-link" aria-current={!showEnvironment && activeExtension?.id === item.id ? 'page' : undefined} onclick={() => openExtension(item)}>{item.title}</Button.Root>
            {/each}
          </nav>
        {/if}
        {#if stage02}<Button.Root type="button" class="settings-link" aria-pressed={activityVisible} onclick={openActivity}><ActivityIcon size={16} aria-hidden="true" /> Activity</Button.Root>{/if}
        {#if hasSettings}<Button.Root type="button" class="settings-link" aria-pressed={showEnvironment} onclick={openEnvironment}><SettingsIcon size={16} aria-hidden="true" /> Settings</Button.Root>{/if}
        {#if view?.qualificationMode}<small>Local preview</small>{/if}
      </div>
    </aside>

    <main class="surface">
      <header class="topbar">
        <div class="heading">
          <span class="mobile-brand" aria-hidden="true">T</span>
          <h1 tabindex="-1" bind:this={workspaceHeading}>{showEnvironment && view ? 'Settings' : activityVisible ? 'Activity' : activeExtension?.title ?? session?.title ?? 'Tori'}</h1>
          {#if !showSecondary && view?.conversationModel && view.qualificationMode==='synthetic'}<small class="chat-preview-label">Isolated preview · Simulated replies</small>{/if}
        </div>
        {#if view}
          <div class="quick-controls">
            {#if (view.conversationModel || chatMetadata) && port?.createConversation && !showSecondary}
              <Button.Root type="button" class="top-settings only-mobile" aria-label="New chat" title="New chat" disabled={pending} onclick={startChat}>
                <PenLine size={16} aria-hidden="true" />
              </Button.Root>
            {/if}
            {#if view.sessions.length > 1 && !showSecondary}
              <div class="mobile-switcher">
                <Select.Root type="single" value={session?.id ?? ''} onValueChange={(id) => select('session',id)} disabled={pending}>
                  <Select.Trigger aria-label="Switch conversation">Chats <ChevronDown size={14} aria-hidden="true" /></Select.Trigger>
                  <Select.Portal><Select.Content>{#each view.sessions as item (item.id)}<Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>{/each}</Select.Content></Select.Portal>
                </Select.Root>
              </div>
            {/if}
            {#if chatMetadata && !showSecondary}
              <div class="mobile-chat-management">{#if currentChat}<ChatActions chat={currentChat} disabled={pending||currentChat.busy} manage={chatAction} fallback={chatActionFallback} />{/if}</div>
              <Button.Root type="button" class="top-settings only-mobile archived-chats" aria-label="Archived chats" title="Archived chats" onclick={openArchived}><ArchiveIcon size={16} aria-hidden="true" /></Button.Root>
            {/if}
            {#if view.sessionId && extensionSurfaces.length && !showEnvironment && !activeExtension}
              <div class="mobile-switcher">
                <Select.Root type="single" value="" onValueChange={id => { const item = extensionSurfaces.find(surface => surface.id === id); if (item) void openExtension(item); }}>
                  <Select.Trigger aria-label="Open extension workspace">Extensions <ChevronDown size={14} aria-hidden="true" /></Select.Trigger>
                  <Select.Portal><Select.Content>{#each extensionSurfaces as item (item.id)}<Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>{/each}</Select.Content></Select.Portal>
                </Select.Root>
              </div>
            {/if}
            {#if stage02 && !activityVisible && !activeExtension}
              <Button.Root type="button" class="top-settings only-mobile" aria-label="Open activity" title="Activity" onclick={openActivity}><ActivityIcon size={16} aria-hidden="true" /></Button.Root>
            {/if}
            {#if activeExtension && !showEnvironment}
              <Button.Root type="button" class="top-settings" onclick={reopenChat}><ArrowLeft size={16} aria-hidden="true" /> Back to chat</Button.Root>
              {#if hasSettings}<Button.Root type="button" class="top-settings only-mobile" aria-label="Open settings" onclick={openEnvironment}><SettingsIcon size={17} aria-hidden="true" /></Button.Root>{/if}
            {:else if activityVisible}
              <Button.Root type="button" class="top-settings" onclick={backToChat}><ArrowLeft size={16} aria-hidden="true" /> Back to chat</Button.Root>
            {:else if hasSettings}
              <Button.Root type="button" class={showEnvironment ? "top-settings" : "top-settings only-mobile"} aria-label={showEnvironment ? undefined : "Open settings"} title={showEnvironment ? undefined : "Settings"} onclick={() => showEnvironment ? closeEnvironment() : openEnvironment()}>
                {#if showEnvironment}<ArrowLeft size={16} aria-hidden="true" /> {activeExtension ? "Back to extension" : "Back to chat"}{:else}<SettingsIcon size={17} aria-hidden="true" />{/if}
              </Button.Root>
            {/if}
          </div>
        {/if}
      </header>

      {#if error}<p class="workspace-error" role="alert">{error}</p>{/if}
      {#if extensionNotice}<p class="extension-notice" role="status">{extensionNotice}</p>{/if}
      {#if !port || disconnected}
        <div class="workspace-message"><h2>Workspace not connected</h2><p>Open Tori from its local host to return to your conversations.</p></div>
      {:else if view}
        {#if hasSettings && openedEnvironment}
          <div class="settings-page" hidden={!showEnvironment}>
            <Environment {stage02} active={showEnvironment} onExtensionActivation={() => activationSettled?.()} providerConnections={port.providerConnections} port={port.instructions}
              toolSettings={view.qualificationMode?undefined:port.toolSettings}
              skillInventory={view.qualificationMode?undefined:port.skillInventory}
              workingMemory={view.qualificationMode||!view.sessionId||!view.agentId?undefined:port.workingMemory} memorySession={view.sessionId??undefined} memoryAgent={view.agentId??undefined}
              agentProfiles={view.responderRevision===undefined?undefined:view.agents}
              agentInstructions={view.responderRevision===undefined?undefined:port.agentInstructions}
              agentManagement={view.responderRevision===undefined?undefined:port.agentManagement}
              modelSelection={view.modelSelection} selectModel={port.selectModel} simulated={view.qualificationMode === 'synthetic'}
              blockAccountSignIn={!!view.conversationModel && view.qualificationMode==='synthetic'} />
            {#if view.qualificationMode}<p class="preview-note">{view.qualificationMode === 'synthetic' ? 'Local test workspace. Replies use a simulated provider.' : 'Local test workspace. Connections and chats belong to this preview.'}</p>{/if}
          </div>
        {/if}
        {#if stage02 && activityVisible}
          <div class="settings-page"><Stage02Activity port={stage02} /></div>
        {/if}
        {#if extensionSurface && activeExtension && extensionSelection}
          <section class="extension-surface" aria-label={activeExtension.title} data-extension-surface={activeExtension.id} hidden={showEnvironment || activityVisible}>
            {#key extensionSelection}
              {@render extensionSurface(activeExtension, extensionSelection.sessionId, extensionSelection.artifactId)}
            {/key}
          </section>
        {:else}
        <div class="chat-page" class:setup-required={setupRequired} class:chat-empty={!view.messages.length} hidden={showSecondary}>
          {#if port?.conversationFiles && view.sessionId && !view.qualificationMode && !showSecondary}
            <div class="chat-extension-links"><Button.Root type="button" variant="outline" aria-label="Open conversation files"
              onclick={event=>{fileDialogFrom=event.currentTarget;fileDialogSession=view?.sessionId??undefined;fileDialogOpen=!!fileDialogSession;}}>Files</Button.Root></div>
          {/if}

          {#if linkedExtensions.length && !showSecondary}
            <div class="chat-extension-links" aria-label="Linked workspace items">
              {#each linkedExtensions as item (item.surface.id + ':' + item.reference.artifactId)}
                <Button.Root type="button" onclick={() => openExtension(item.surface, item.reference.artifactId)}>{item.reference.label}</Button.Root>
              {/each}
            </div>
          {/if}
          {#if !nativeConversationRequired && (view.agents.length > 1 || agentUnavailable)}
            <div class="agent-controls">
              <Select.Root type="single" value={agent?.id ?? ''} onValueChange={(id) => select('agent', id)} disabled={pending || (view.responderRevision!==undefined && running)}>
                <Select.Trigger aria-label="Agent" class="chat-picker">
                  <span class="picker-meta">Agent</span><span class="picker-value">{agent?.title ?? (agentUnavailable ? 'Choose another agent' : 'Choose agent')}</span>
                  <ChevronDown size={14} aria-hidden="true" />
                </Select.Trigger>
                <Select.Portal><Select.Content align="start">{#each view.agents as item (item.id)}<Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>{/each}</Select.Content></Select.Portal>
              </Select.Root>
              {#if agentUnavailable}<p class="responder-unavailable" role="status">This agent is no longer available. Choose another to continue. Your draft stays here.</p>{/if}
            </div>
          {/if}
          {#if nativeConversationRequired && agentUnavailable}
            <p class="responder-unavailable native-responder-unavailable" role="status">This agent is no longer available. Choose another in Chat options. Your draft stays here.</p>
          {/if}
          {#if setupRequired}
            <div class="first-use" aria-labelledby="tori-first-use-title">
              <h2 id="tori-first-use-title">Set up your first model</h2>
              <p>Connect a provider to start chatting with Tori.</p>
              <Button.Root type="button" class="first-use-action" onclick={openEnvironment}>Set up a model</Button.Root>
            </div>
          {/if}
          {#snippet responseTail()}
          {#if view?.run}
            {@const phase = view.run.phase}
            <div class="response-status" aria-label="Latest response">
              <p class:quiet-complete={phase==='completed'} role="status">{({running:'Responding',completed:'Response complete',cancelled:'Response stopped',failed:'Response failed',interrupted:'Response interrupted'})[phase]}</p>
              {#if running && !view.liveTrace && reasoning?.turnId === view.run.id}
                {#if reasoning.unavailable}<p role="status">Earlier reasoning isn't replayed after reconnecting.</p>{/if}
                {#if reasoning.segment}
                  <!-- The active summary moves into the transcript on successful completion. -->
                  {#key reasoning.turnId}
                    <section class="vict-ai" aria-label={reasoning.segment.title}><Reasoning text={thinkingText(reasoning)} title={reasoning.segment.title} running={running} open={true} markdown={false} /></section>
                  {/key}
                  {#if reasoning.segment.interrupted}<p role="status">This reasoning was interrupted and is incomplete.</p>{/if}
                {/if}
              {/if}
              {#if !view.liveTrace && !view.savedThinking?.some(r=>r.ordered?.length&&view.messages.some(m=>m.id===r.replyId&&m.replyToRun===view?.run?.id)) && (view.run.activity.length || view.run.tools.length)}
                <details class="response-details">
                  <summary>Response details</summary>
                  {#if view.run.activity.length}<ul>{#each view.run.activity as item (item.id)}<li>{item.label}</li>{/each}</ul>{/if}
                  {#each view.run.tools as item (item.id)}<div class="vict-ai"><Tool title={item.label + ' · ' + item.state} state={item.state} /></div>{/each}
                </details>
              {/if}
            </div>
          {/if}
          {/snippet}
          <div class="thread" class:show-authors={!!view.conversationModel}>
            {#if chatMetadata && !session}
              <div class="workspace-message"><h2>No active chats</h2><p>Start a new chat or restore one from Archived.</p></div>
            {:else if nativeConversationRequired}
              {@const native = view.nativeConversation}
              {@const projection = native?.mode === 'required' &&
                native.projection?.revision === view.revision &&
                native.projection.sessionId === view.sessionId &&
                native.projection.activeRunId === (running ? view.run?.id : null)
                ? native.projection : undefined}
              {@const draftSessionId = view.sessionId}
              {#if visibleFileDraft}
                <p class="workspace-message" role="status">
                  {#if attachmentBlocked}The file choice is no longer available. Clear it or select the file again before sending.
                  {:else}Next reply only: {visibleFileDraft.files.map(file=>file.name).join(', ')} will be shared with {visibleFileDraft.choice.label}.{/if}
                  <button type="button" onclick={()=>{fileDraft=undefined;}}>Clear file selection</button>
                </p>
              {/if}
              {#if noteChoice||visibleNoteDraft}
                <div class="workspace-message">
                  <label>
                    <input type="checkbox" checked={!!visibleNoteDraft}
                      disabled={!visibleNoteDraft&&(!noteChoice||!!visibleFileDraft||!!oneMessageChoice)}
                      onchange={event=>{noteDraft=event.currentTarget.checked&&noteChoice?{...noteChoice}:undefined;}} />
                    Share my local note for this reply only
                  </label>
                  {#if noteBlocked}
                    <p role="status">The note choice changed. Clear it and select it again before sending.</p>
                  {:else if visibleNoteDraft}
                    <p role="status">The note will be sent to {visibleNoteDraft.label}, without tools, files or Thinking.</p>
                  {/if}
                </div>
              {/if}
              <NativeConversation initialDraft={draftSessionId ? nativeDrafts.get(draftSessionId) : undefined}
                onDraftChange={text => { if (draftSessionId) rememberDraft(draftSessionId, text); }}
                onChatExtensionAnswer={port.chatExtensionAnswer} feedTail={responseTail} onInlineVersion={port.inlineVersion} release={native?.release} document={native?.document} {projection}
                replyThinking={visibleThinking} {orderedRows} agents={view.agents} onAgentChoice={id=>select('agent',id)}
                agentId={agentUnavailable?null:view.agentId} attachmentBlocked={attachmentBlocked||noteBlocked} fileAttemptKey={visibleFileDraft?JSON.stringify(visibleFileDraft):visibleNoteDraft?.ticket} hostDispatch={port.dispatchNativeConversation ? dispatchNative : undefined} modelChoice={oneMessageChoice}
                oneMessageModels={view.oneMessageModels} onModelChoice={chooseComposerModel} {setupRequired}
                conversationModel={view.conversationModel} modelChanging={pending}
                onModelUsed={choice=>{if(oneMessageChoice?.id===choice.id&&oneMessageChoice.settingsRevision===choice.settingsRevision)oneMessageChoice=undefined;}} />
            {:else}
              <Conversation messages={view.messages} busy={running} emptyMessage={session ? 'How can I help?' : 'Choose a conversation to begin.'}>
                {#snippet composer()}
                  {#if session && agent}
                    <PromptInput bind:value={draft} busy={running || pending} onSend={send} onStop={running && !pending ? stop : undefined} />
                  {/if}
                {/snippet}
              </Conversation>
            {/if}
          </div>
          {#if !nativeConversationRequired}{@render responseTail()}{/if}
          {#if !setupRequired && (view.modelSelection || (!nativeConversationRequired && (view.oneMessageModels?.models.length || oneMessageChoice)))}
            <div class="composer-controls" aria-label="Message options">
              {#if !nativeConversationRequired && (view.oneMessageModels?.models.length || oneMessageChoice)}
                <Select.Root type="single" value={oneMessageChoice ? (chosenModel?.id ?? '') : 'default'} disabled={running}
                  onValueChange={id=>{const models=view?.oneMessageModels;
                    oneMessageChoice=id&&id!=='default'&&models?.models.some(option=>option.id===id)
                      ? {id,settingsRevision:models.revision}:undefined;}}>
                  <Select.Trigger aria-label="Model for this message" class="chat-picker model-picker" title={chosenModel?.title ?? (!oneMessageChoice ? defaultModel?.title : undefined)}>
                    <span class="picker-meta" class:temporal={!!oneMessageChoice}>{oneMessageChoice ? 'This message only' : defaultModel ? 'Default' : 'Model'}</span>
                    <span class="picker-value">{oneMessageChoice ? chosenModel?.title ?? 'Choose model again' : defaultModel?.title ?? 'Choose a model'}</span>
                    <ChevronDown size={14} aria-hidden="true" />
                  </Select.Trigger>
                  <Select.Portal><Select.Content align="start" side="top" sideOffset={6}>
                    <Select.Item value="default" label="Use workspace default">Use workspace default</Select.Item>
                    {#if view.oneMessageModels?.models.length}
                      <Select.Group>
                        <Select.GroupHeading class="message-choice-heading">This message only</Select.GroupHeading>
                        {#each view.oneMessageModels.models as item (item.id)}
                          <Select.Item value={item.id} label={item.title}>{item.title}</Select.Item>
                        {/each}
                      </Select.Group>
                    {/if}
                  </Select.Content></Select.Portal>
                </Select.Root>
              {/if}
              {#if view.modelSelection}<Button.Root type="button" class="model-link" onclick={openEnvironment}>{view.modelSelection.models.find(item=>item.id===view?.modelSelection?.selectedModelId)?.title ?? 'Choose model'}</Button.Root>{/if}
            </div>
          {/if}
        </div>
        {/if}
      {:else if !error}
        <p class="workspace-message" role="status">Opening Tori…</p>
      {/if}
    </main>
  </div>
  {#if port?.conversationFiles && fileDialogSession && !view?.qualificationMode}
    <Dialog.Root bind:open={fileDialogOpen}>
      <Dialog.Portal><Dialog.Overlay />
        <Dialog.Content class="archived-chats-dialog" onCloseAutoFocus={event=>{event.preventDefault();fileDialogFrom?.focus();}}>
          <Dialog.Title>Conversation files</Dialog.Title>
          <Dialog.Description>Files stay local unless you choose to share a revision for the next reply.</Dialog.Description>
          <ConversationFiles port={port.conversationFiles} sessionId={fileDialogSession} active={fileDialogOpen}
            attachmentChoice={fileChoice} selectedFiles={visibleFileDraft?.choice.mode==='file-only'?visibleFileDraft.files:undefined}
            attachmentBlocked={!!oneMessageChoice||!!visibleNoteDraft||(!!visibleFileDraft&&visibleFileDraft.choice.mode!=='file-only')} onToggleAttachment={toggleAttached} />
          {#if port.conversationImages}
            <ConversationPngFiles port={port.conversationImages} sessionId={fileDialogSession} active={fileDialogOpen} choice={pngChoice}
              selection={visibleFileDraft?.choice.mode==='image-only'?visibleFileDraft.files[0]:undefined}
              blocked={!!oneMessageChoice||!!visibleNoteDraft||(!!visibleFileDraft&&visibleFileDraft.choice.mode!=='image-only')} onToggle={toggleAttached} />
          {/if}
          {#if port.conversationDocuments}
            <ConversationPdfFiles port={port.conversationDocuments} sessionId={fileDialogSession} active={fileDialogOpen} choice={pdfChoice}
              selection={visibleFileDraft?.choice.mode==='document-only'?visibleFileDraft.files[0]:undefined}
              blocked={!!oneMessageChoice||!!visibleNoteDraft||(!!visibleFileDraft&&visibleFileDraft.choice.mode!=='document-only')} onToggle={toggleAttached} />
          {/if}
          <div class="archived-footer"><Dialog.Close>Done</Dialog.Close></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  {/if}
  <Dialog.Root bind:open={archiveOpen}>
    <Dialog.Portal><Dialog.Overlay />
      <Dialog.Content class="archived-chats-dialog" onCloseAutoFocus={(event)=>{event.preventDefault();archiveFrom?.focus();}}>
        <Dialog.Title>Archived chats</Dialog.Title>
        <Dialog.Description>Restore a chat to bring it back to the conversation list.</Dialog.Description>
        {#if archiveError}<p role="alert">{archiveError}</p>{/if}
        {#if deleteMessage}<p role="status">{deleteMessage}</p>
        {:else if view?.archiveDeletionRecovered}<p role="status">{view.archiveDeletionRecovered===1?'Chat deleted after restart.':'Pending chat deletions finished after restart.'}</p>{/if}
        {#if archivedChats.length}
          <ul class="archived-list">
            {#each archivedChats as chat (chat.id)}
              <li><span>{chat.title}</span><div class="archived-actions"><Button.Root type="button" disabled={!!restoring||chat.busy} aria-label={'Restore '+chat.title}
                onclick={()=>restoreChat(chat.id,chat.revision)}>{restoring===chat.id?'Restoring…':'Restore'}</Button.Root>
                {#if canDelete(chat.id,chat.revision)}
                  <Button.Root type="button" disabled={!!restoring||chat.busy||deleteBusy} aria-label={'Delete '+chat.title}
                    onclick={()=>prepareDelete(chat.id,chat.revision)}>Delete</Button.Root>
                {/if}</div></li>
            {/each}
          </ul>
        {:else}<p class="archived-empty" role="status">No archived chats.</p>{/if}
        <div class="archived-footer"><Dialog.Close>Done</Dialog.Close></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
  <AlertDialog.Root open={!!deleteTarget} onOpenChange={(open)=>{if(!open)void cancelDelete();}}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay />
      <AlertDialog.Content class="archived-chats-dialog">
        <AlertDialog.Title>Delete {deleteTarget?.title??'this chat'}?</AlertDialog.Title>
        <AlertDialog.Description>This permanently deletes this chat and its messages. You cannot restore it.</AlertDialog.Description>
        <div class="archived-actions">
          <AlertDialog.Cancel disabled={deleteBusy}>Cancel</AlertDialog.Cancel>
          <Button.Root type="button" variant="destructive" onclick={confirmDelete} disabled={deleteBusy||!deleteTarget}>
            {deleteBusy?'Deleting…':'Delete permanently'}
          </Button.Root>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>
</ControlScope>

<style>
  .chat-extension-links { display: flex; flex-wrap: wrap; gap: .4rem; padding: .45rem .9rem 0; }
  .workspace-extensions { display: grid; gap: .2rem; }
  .extension-notice { font-size: .86rem; color: var(--tori-muted-ink); margin: .5rem 1rem; }
  .extension-surface { min-height: 0; overflow: auto; }
  .extension-surface[hidden] { display: none; }
  .archived-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:.35rem}
  .conversation-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:.2rem}
  .conversation-row :global(.chat-actions-trigger){margin-inline-end:.15rem}
  .mobile-chat-management{display:none}
  .archived-list{display:grid;gap:0;list-style:none;padding:0;margin:0;max-height:min(55dvh,22rem);overflow:auto}
  .archived-list li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:.75rem;padding:.45rem 0;border-bottom:1px solid var(--vict-color-border)}
  .archived-list li span{overflow-wrap:anywhere;min-width:0}
  .archived-empty{font-size:.85rem;color:var(--vict-color-textMuted);margin:.25rem 0}
  .archived-footer{display:flex;justify-content:flex-end}
  @media(max-width:700px){.mobile-chat-management{display:block}.quick-controls{gap:.2rem}.topbar{padding-inline:.55rem}}
  :global([hidden]){display:none!important}
  .tori-shell{--rule:var(--tori-border);--ink:var(--tori-ink);--muted:var(--tori-muted-ink);--paper:var(--tori-surface);display:grid;grid-template-columns:minmax(12rem,16rem) minmax(0,1fr);min-height:100dvh}
  .sidebar{box-sizing:border-box;display:flex;flex-direction:column;gap:2.2rem;background:var(--tori-sidebar);border-right:1px solid var(--rule);padding:1.25rem 1rem;position:sticky;top:0;height:100dvh;overflow:auto}
  .brand,.heading{display:flex;align-items:center;gap:.65rem;min-width:0}
  .brand{font:600 1.125rem/1.2 var(--tori-font-body);letter-spacing:-.02em;padding:.125rem .4rem}
  .brand-mark,.mobile-brand{display:grid;place-items:center;width:2rem;height:2rem;border-radius:var(--tori-radius);background:var(--tori-primary);color:var(--tori-on-primary);font:600 1rem var(--tori-font-body)}
  .mobile-brand,.mobile-switcher{display:none}
  .sidebar :global(.conversation-new){display:flex;justify-content:flex-start;align-items:center;gap:.55rem;min-height:2.45rem;padding:.45rem .55rem;border:0;background:var(--tori-muted);box-shadow:none;color:var(--tori-ink);font-size:.875rem;font-weight:600}
  .sidebar :global(.conversation-new:hover){background:var(--tori-selected)}
  .conversation-nav .eyebrow{margin-top:1rem}
  .native-responder-unavailable{padding-inline:.6rem}
  .chat-preview-label{font-size:.72rem;font-weight:500;color:var(--tori-muted-ink);margin-inline-start:.55rem;white-space:nowrap;}
  .eyebrow{margin:0 .55rem .55rem;color:var(--muted);font-size:.72rem;font-weight:600;letter-spacing:.07em;text-transform:uppercase}
  .conversation-nav{display:grid;gap:.25rem}
  .sidebar :global(.conversation-link),.sidebar :global(.settings-link){display:flex;justify-content:flex-start;min-width:0;width:100%;min-height:2.55rem;padding:.45rem .55rem;background:transparent;border:1px solid transparent;border-radius:var(--tori-radius);color:var(--ink);font-size:.875rem;box-shadow:none;text-align:left}
  .sidebar :global(.conversation-link span){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sidebar :global(.conversation-link:hover),.sidebar :global(.settings-link:hover){background:var(--tori-muted)}
  .sidebar :global([aria-current="page"]),.sidebar :global([aria-pressed="true"]){background:var(--tori-selected);border-color:var(--tori-border);font-weight:600}
  .sidebar-bottom{margin-top:auto;display:grid;gap:.55rem}
  .sidebar-bottom small{padding-inline:.55rem;color:var(--muted);font-size:.75rem}
  .surface{box-sizing:border-box;display:flex;flex-direction:column;min-width:0;min-height:100dvh}
  .topbar{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:.7rem;min-height:3.85rem;padding:.65rem clamp(.85rem,3vw,2rem);border-bottom:1px solid var(--rule);background:var(--tori-canvas)}
  h1{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 1.075rem/1.25 var(--tori-font-heading);letter-spacing:-.014em}
  .quick-controls,.agent-controls,.composer-controls{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}
  .topbar :global(.top-settings),.composer-controls :global(.model-link){background:transparent;color:var(--ink);border:1px solid var(--rule);box-shadow:none;border-radius:var(--tori-radius);min-height:2.35rem;font-size:.8rem;padding-inline:.7rem}
  .topbar :global(.top-settings),.sidebar :global(.settings-link){gap:.45rem;align-items:center}.topbar :global(.only-mobile){display:none;min-width:2.4rem;padding:0;justify-content:center}
  .chat-page{display:flex;flex-direction:column;box-sizing:border-box;gap:.6rem;width:100%;height:calc(100dvh - 3.85rem);min-height:25rem;margin-inline:auto;padding:.85rem 0 1rem}
  .agent-controls,.composer-controls{flex:none;min-width:0;align-self:start}
  .agent-controls{padding-inline:.6rem}
  .responder-unavailable{font-size:.8rem;margin:.2rem 0;color:var(--tori-warning);line-height:1.35}
  .composer-controls{padding-inline:.6rem}
  .chat-page :global(.chat-picker){width:auto;max-width:100%;min-width:0;min-height:2.15rem;justify-content:start;gap:.45rem;padding-inline:.55rem;border-color:transparent;background:transparent;color:var(--ink);box-shadow:none;font-size:.8rem}
  .chat-page :global(.chat-picker:hover:not([disabled])),.chat-page :global(.chat-picker[data-state="open"]){background:var(--tori-muted);border-color:var(--rule)}
  .chat-page :global(.chat-picker svg){flex:none;color:var(--tori-muted-ink)}
  .picker-meta{flex:none;color:var(--tori-muted-ink);font-size:.72rem;font-weight:500}
  .picker-meta.temporal{border-radius:.35rem;background:var(--tori-selected);padding:.14rem .35rem;color:var(--tori-selected-ink)}
  .picker-value{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  :global(.message-choice-heading){margin-top:.1rem;border-top:1px solid var(--tori-border);padding:.45rem .55rem .2rem;color:var(--tori-muted-ink);font-size:.73rem;font-weight:600}
  .thread{flex:1;min-height:0;min-width:0}
  /* The native document wraps the transcript, so do not assume direct grid children.
     Give the installed VICT conversation the full thread height; its stock
     column layout then keeps the composer below the single scrollable feed. */
  .thread :global(section[aria-label="Conversation"]:has(.vict-ai-conversation)),
  .thread :global(.vict-ai:has(>.vict-ai-conversation)){height:100%;min-height:0}
  .thread :global(.vict-ai-conversation){color:var(--ink);font:.9375rem/1.6 var(--tori-font-body)}
  /* The stock transcript already renders each supplied author in its accessible
     label. Make that same true label visible for multi-agent conversations. */
  .show-authors :global([data-participant="assistant"] .vict-ai-sr:first-child){
    position:static;width:auto;height:auto;padding:0;margin:0;overflow:visible;
    clip:auto;clip-path:none;white-space:normal;font-size:.75rem;font-weight:600;color:var(--tori-muted-ink);
  }
  .thread :global(.vict-ai-empty){margin:clamp(1rem,14vh,8rem) auto 0;padding:.75rem;color:var(--ink);font:600 clamp(1.5rem,3.5vw,1.9rem)/1.2 var(--tori-font-body);letter-spacing:-.025em}
  .thread :global(.vict-ai-composer){border-color:var(--tori-border);border-radius:calc(var(--tori-radius) * 1.5);background:var(--paper);box-shadow:var(--tori-shadow)}
  .thread :global(.tori-inline-model){min-width:0;max-width:100%}
  .thread :global(.tori-inline-model button[data-ui-part="model-trigger"]){
    display:block;position:relative;max-width:min(28rem,calc(100vw - 6.5rem));overflow:hidden;text-align:start;
    text-overflow:ellipsis;white-space:nowrap;padding-inline-end:1.85rem
  }
  .thread :global(.tori-inline-model button[data-ui-part="model-trigger"] svg){position:absolute;inset-inline-end:.57rem;top:50%;transform:translateY(-50%)}
  :global([data-ui-node="model-selector"][data-ui-part="model-menu"]){
    box-sizing:border-box;
    inline-size:min(22rem,calc(100vw - 2rem))!important;
    min-inline-size:min(22rem,calc(100vw - 2rem))!important;
    max-inline-size:calc(100vw - 2rem)
  }
  :global([data-ui-node="model-selector"][data-ui-part="model-menu"] [data-dropdown-menu-radio-item]::before){display:none}
  .first-use{display:grid;justify-items:center;align-content:center;gap:.6rem;text-align:center;padding:.7rem}
  .first-use h2{margin:0;font-size:clamp(1.25rem,4vw,1.6rem);font-weight:600;letter-spacing:-.025em}
  .first-use p,.response-status p{margin:0}
  .first-use p{max-width:28rem;color:var(--muted);font-size:.88rem}
  .first-use :global(.first-use-action){margin-top:.28rem;background:var(--tori-primary);border-color:var(--tori-primary);color:var(--tori-on-primary)}
  .setup-required .thread :global(.vict-ai-empty),
  .chat-empty .thread :global(button[aria-label="Scroll to latest message"]){display:none}
  .response-status{flex:none;color:var(--muted);font-size:.8rem;padding-inline:.75rem;overflow-wrap:anywhere}
  .thread :global(.vict-ai-messages){width:min(100%,52rem);margin-inline:auto;box-sizing:border-box;padding-inline:clamp(.75rem,3vw,1.5rem)}
  .thread :global(.vict-ai-conversation > :is(.vict-ai-composer,:has(.vict-ai-composer))){width:min(calc(100% - 2rem),49rem);margin-inline:auto;box-sizing:border-box}
  .thread :global([data-event-id$=':thinking'] .tool-evidence){max-height:none;overflow:visible;overscroll-behavior:auto}
  .response-details summary{color:var(--tori-muted-ink);cursor:pointer;padding:.25rem 0;font-size:.8rem}
  .quiet-complete{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .settings-page{box-sizing:border-box;width:min(100%,52rem);margin-inline:auto;padding:clamp(.8rem,3vw,1.75rem)}
  .preview-note,.workspace-message,.workspace-error{color:var(--muted);font-size:.88rem}
  .workspace-message,.workspace-error{margin:1rem 1.5rem}
  .tori-shell :global(:focus-visible){outline:2px solid var(--tori-focus);outline-offset:2px}
  /* A wrapped mobile header can be taller than its minimum. Let the actual
     header consume space and give the transcript the only chat scrollport. */
  @media(min-height:28rem){
    .surface:has(>.chat-page:not([hidden])){height:100dvh;min-height:0}
    .surface:has(>.chat-page:not([hidden])) .topbar{flex:none}
    .chat-page{flex:1;min-height:0;height:auto}
  }
  @media (hover:hover) and (pointer:fine) and (min-width:701px) {
    .tori-shell{grid-template-columns:14rem minmax(0,1fr)}
    .sidebar{gap:1.65rem;padding:1rem .85rem}
    .sidebar :global(.conversation-link),.sidebar :global(.settings-link){min-height:2.3rem}
    .topbar{min-height:3.35rem;padding-block:.45rem}
    .chat-page{padding-block:.65rem .85rem}
    .settings-page{padding-block:1.15rem}
    .thread :global(.vict-ai-messages){gap:1rem;padding-block:.85rem}
    .thread :global(textarea.vict-conversation-textarea){min-height:3.15rem}
  }
  @media(max-width:700px){
    .tori-shell{grid-template-columns:minmax(0,1fr)}
    .sidebar{display:none}
    .topbar :global(.only-mobile){display:inline-flex}
    .mobile-brand,.mobile-switcher{display:grid}
    .topbar{min-height:3.85rem}
    .mobile-brand{flex:none}
    .heading{flex:1;display:grid;grid-template-columns:2rem minmax(0,1fr);gap:.05rem .4rem}
    .heading .mobile-brand{grid-row:1 / span 2}
    .heading h1{grid-column:2;font-size:.975rem}
    .chat-preview-label{grid-column:2;margin:0;font-size:.66rem;white-space:normal;overflow-wrap:anywhere;line-height:1.25}
    .topbar .quick-controls{gap:.3rem}
    .mobile-switcher :global(button){gap:.3rem;min-height:2.35rem;padding-inline:.45rem}
    .quick-controls{flex:0 1 auto;max-width:56%;justify-content:flex-end}
    .chat-page{padding:.55rem 0 .6rem}
    .agent-controls,.composer-controls{padding-inline:.3rem}
    .thread :global(.vict-ai-messages){padding-inline:.65rem}
  }
</style>
