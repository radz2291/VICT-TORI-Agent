import type { ChatMetadata, ChatMetadataMutation } from '../workspace/store.ts';
import { createHash, randomUUID } from 'node:crypto';
import type { AgentTurnStartResult } from '@victframework/control';
import type { AgentStreamHub, AgentTurnRecord } from '@victframework/runtime';
import type { BuilderPreparationDecision, NativeConversationDocument, NativeConversationRelease, NativeConversationRequest, TurnSendRequest, WorkspaceView } from '../browser/port.ts';
import type { InlineVersionCommand,InlineVersionView } from '../browser/inline-version-port.ts';
import type { LocalWorkspacePort } from './local-http.ts';
import type { AgentReasoningScope } from '@victframework/contracts';
import type { AgentReasoningLiveSubscription } from '@victframework/runtime';

type Message = WorkspaceView['messages'][number];
type RunView = NonNullable<WorkspaceView['run']>;
import type {ChatExtensionAnswer,ChatExtensionCardView} from './chat-extension-cards.ts';

type Tool = RunView['tools'][number];

export interface WorkspaceRuntime {
  builderPreparation?:{
    read(sessionId:string,turnId:string):Promise<NonNullable<WorkspaceView['builderPreparations']>>;
    decide(input:BuilderPreparationDecision,isCurrent:()=>boolean):Promise<boolean>;
  };
  inlineVersions?: {
    active(id:string):string;
    project(id:string, history:readonly Message[]):Promise<{view:InlineVersionView;moves:ReadonlyMap<string,{previous?:string;next?:string}>}>;
    select(id:string,target:string):Promise<void>;
    save(id:string,input:{requestId:string;sourceId:string;anchorId:string;text:string}):Promise<AgentTurnStartResult>;
  };
  sessions(): readonly {id:string;title:string;profileId:string;responderRevision?:number;modelPreferenceId?:string|null}[];
  selectConversationModel?(sessionId:string,id:string|null,revision:number,stillCurrent:()=>boolean):Promise<void>;
  createConversation?():Promise<string>;
  chatMetadata?(): readonly ChatMetadata[];
  selectResponder?(sessionId:string,profileId:string,expectedRevision:number):Promise<void>;
  readTurnAuthor?(sessionId:string,turn:AgentTurnRecord):string|undefined;
  readonly agents:readonly {id:string;title:string}[];
  readonly hub:AgentStreamHub;
  turnAvailable?(sessionId:string):Promise<boolean>;
  history(sessionId:string):Promise<readonly Message[]>;
  readThinking?(id:string,history:readonly Message[]):WorkspaceView['savedThinking'];
  settleThinking?(id:string,turn:AgentTurnRecord):Promise<void>;
  readonly orderedTrace?:ReturnType<typeof import('./ordered-turn-trace.ts').createOrderedTurnTrace>;
  oneMessageModels?(): Promise<NonNullable<WorkspaceView['oneMessageModels']>>;
  start(sessionId:string,text:string,request?:{idempotencyKey:string;expectedSettingsRevision?:string;selectionId?:string}):Promise<AgentTurnStartResult>;
  stop(sessionId:string,turnId:string):Promise<unknown>;
  subscribeReasoning?(turn:AgentTurnRecord,signal:AbortSignal):
    Promise<{scope:AgentReasoningScope;subscription:AgentReasoningLiveSubscription}|undefined>;
}

function phase({status,errorCode}:Pick<AgentTurnRecord,'status'|'errorCode'>):RunView['phase'] {
  if(status==='failed' && (errorCode==='VICT_AGENT_PROVIDER_OUTPUT_LIMIT'||errorCode==='VICT_AGENT_PROVIDER_STREAM_DROPPED'))return 'interrupted';
  if(status==='completed'||status==='cancelled'||status==='failed')return status;
  return status==='blocked'?'interrupted':'running';
}
interface Run {
  turn:AgentTurnRecord;
  baseline:readonly Message[];
  user:Message;
  answer:string;
  author?:string;
  phase:RunView['phase'];
  tools:Map<string,Tool>;
  waitingForToolDecision:Set<string>;
  subscriberId:string;
  request?:{id:string;digest:string};
}
/** The trusted launcher routes this operation through the selected VICT application host. */
export interface InstalledConversationBinding {
  current(): NativeConversationDocument | undefined;
  dispatch(request: NativeConversationRequest, admit: () => Promise<string>): Promise<boolean>;
  manageChat?(command:ChatMetadataMutation):Promise<boolean>;
  dispatchInline?(command:InlineVersionCommand,perform:()=>Promise<void>):Promise<boolean>;
}

function sameRelease(left:NativeConversationRelease,right:NativeConversationRelease) {
  return left.applicationVersion===right.applicationVersion &&
    left.selectionOccurrence===right.selectionOccurrence &&
    left.conversationSourceDigest===right.conversationSourceDigest;
}

/** A trusted server-owned route selection, with public catalog metadata only. */
export interface WorkspaceModelSelection {
  view(): NonNullable<WorkspaceView['modelSelection']>;
  select(id:string,expectedRevision:number):void|Promise<void>;
}

/** Bounded app projection over authoritative VICT run and conversation ports. */
export function createWorkspacePorts(runtime:WorkspaceRuntime, opts:{qualificationMode?:WorkspaceView['qualificationMode'];installedConversation?:InstalledConversationBinding;modelSelection?:WorkspaceModelSelection;
  stage04LiveSendMode?:()=>NonNullable<WorkspaceView['stage04LiveSendMode']>;
  extensionUi?:(sessionId:string)=>Promise<{
    extensionSurfaces:readonly import('../extensions/ui-contract.ts').WorkspaceExtensionSurface[];
    extensionReferences:readonly import('../extensions/ui-contract.ts').WorkspaceExtensionReference[];
  }>;
  chatCards?:{
    read(sessionId:string,history:readonly Message[]):Promise<readonly ChatExtensionCardView[]>;
    answer(sessionId:string,input:ChatExtensionAnswer):Promise<boolean>;
    subscribe(listener:()=>void):()=>void;
  };
}={}){
  const runs=new Map<string,Run>();
  const starting=new Set<string>();
  const managing=new Set<string>();
  const busyChat=(id:string)=>starting.has(id)||managing.has(id)||runs.get(id)?.phase==='running';
  const listeners=new Set<()=>void>();
  let revision=0;
  function changed(){
    revision++;
    for(const notify of listeners){try{notify();}catch{/* Consumer exceptions cannot alter run state. */}}
  }

  runtime.orderedTrace?.subscribe(changed);
  opts.chatCards?.subscribe(changed);
  function createPort(_browserSessionId:string):LocalWorkspacePort {
    let selected=runtime.sessions()[0]?.id??null;
    function currentSessionId():string|null {
      const sessions=runtime.sessions();
      if(runtime.chatMetadata&&!sessions.some(session=>session.id===selected))selected=sessions[0]?.id??null;
      return sessions.find(session=>session.id===selected)?.id??null;
    }
    async function read():Promise<WorkspaceView>{
      const rev=revision;
      const modelSelection=opts.modelSelection?.view();
      const oneMessageModels=await runtime.oneMessageModels?.();
      const sessions=runtime.sessions();
      if(runtime.chatMetadata&&!sessions.some(s=>s.id===selected))selected=sessions[0]?.id??null;
      const session=sessions.find(s=>s.id===selected);
      // Capture selection and active run before awaiting durable history.
      const id=session?.id??null;
      const run=id===null?undefined:runs.get(id);
      const running=run?.phase==='running';
      const history=id===null?[]:running?run.baseline:await runtime.history(id);
      const author=running?(run.author??(id===null?undefined:runtime.readTurnAuthor?.(id,run.turn))):undefined;
      const liveParts=running?runtime.orderedTrace?.live(run.turn):undefined;
      const liveReplyId=running?run.turn.turnId+':assistant':undefined;
      const savedThinking=id!==null?runtime.readThinking?.(id,history):undefined;
      const stableIds=new Map(savedThinking?.filter(r=>r.ordered?.length).map(r=>{
        const reply=history.find(message=>message.id===r.replyId);
        return [r.replyId,reply?.replyToRun?reply.replyToRun+':assistant':r.replyId];
      }));
      const draft = running && (run.answer !== '' || liveParts?.length) ? [{id:liveReplyId!,role:'assistant' as const,text:run.answer,...(author?{author}:{})}] : [];
      const turnAvailable=id!==null&&!busyChat(id)&&(!runtime.turnAvailable||await runtime.turnAvailable(id));
      const messages=running?[...history,run.user,...draft]:history;
      const document=opts.installedConversation?.current();
      const inline=id!==null&&!busyChat(id)&&runtime.inlineVersions&&opts.installedConversation?.dispatchInline?await runtime.inlineVersions.project(id,history):undefined;
      const extensionUi=id!==null&&await opts.extensionUi?.(id);
      const cards=id!==null&&opts.chatCards?await opts.chatCards.read(id,history):undefined;
      const byTurn=new Map(history.map(item=>[item.id,item.replyToRun]));
      const builderPreparations=running&&id!==null&&run.waitingForToolDecision.size
        ?await runtime.builderPreparation?.read(id,run.turn.turnId):undefined;
      const stage04LiveSendMode=opts.stage04LiveSendMode?.();
      const liveSendEnded=stage04LiveSendMode==='review-only';
      return {
        revision:rev,
        ...(extensionUi&&currentSessionId()===id?extensionUi:{}),
        ...(modelSelection?{modelSelection}:{}),
        ...(oneMessageModels?{oneMessageModels}:{}),
        ...(opts.installedConversation?{nativeConversation:{
          mode:'required' as const,
          ...(document&&id!==null?{release:document.release,document,projection:{
            release:document.release,sessionId:id,revision:rev,activeRunId:running?run.turn.turnId:null,
            transcriptData:JSON.stringify({version:1,messages:messages.map(({id,role,text,author,completion})=>({
              id:stableIds.get(id)??(cards?.some(card=>card.turnId===byTurn.get(id))?byTurn.get(id)+':assistant':id),role,text,author,
              ...(role==='assistant'&&(completion==='provider-output-limit'||completion==='provider-stream-dropped')?{events:[
                {id:id+':partial',kind:'text',text},
                {id:id+':cutoff',kind:'summary',text:completion==='provider-stream-dropped'?'Partial reply · Provider connection interrupted':'Partial reply · Provider output limit'},
              ]}:{}),
            }))}),
            ...(inline?{inlineVersions:inline.view}:{}),
            ...(cards&&currentSessionId()===id?{chatExtensionCards:cards}:{}),
            canChooseModel:!liveSendEnded&&!!oneMessageModels?.models.length&&!running&&!starting.has(id),
            canSend:!liveSendEnded&&turnAvailable&&!running&&!starting.has(id)&&(!modelSelection||modelSelection.selectedModelId!==null),canStop:running,
          }}:{}),
        }}:{}),
        ...(opts.qualificationMode===undefined?{}:{qualificationMode:opts.qualificationMode}),
        ...(stage04LiveSendMode?{stage04LiveSendMode}:{}),
        ...(builderPreparations&&selected===id&&runs.get(id!)===run?{builderPreparations}:{}),
        ...(runtime.chatMetadata&&opts.installedConversation?.manageChat?{chatManagement:runtime.chatMetadata().map(item=>({...item,busy:busyChat(item.id)}))}:{}),
        sessions:sessions.map(({id,title})=>({id,title})),agents:runtime.agents,
        sessionId:id,agentId:session?.profileId??null,responderRevision:session?.responderRevision,
        ...(session?.modelPreferenceId===undefined?{}:{conversationModel:{id:session.modelPreferenceId}}),
        messages,
        ...(savedThinking?{savedThinking}:{}),
        ...(liveParts&&liveReplyId?{liveTrace:{id:liveReplyId,parts:liveParts}}:{}),
        run:run?{id:run.turn.turnId,phase:run.phase,activity:[
          {id:run.turn.turnId+':admitted',label:'Admitted by VICT'},
          ...(running?[]:[{id:run.turn.turnId+':closed',label:'Run '+run.phase}]),
        ],tools:[...run.tools.values()]}:null,
      };
    }
    async function sendTurn(id:string|null,text:string,request?:TurnSendRequest & Pick<Extract<NativeConversationRequest,{actionId:'tori.conversation.send'}>,'modelChoice'>,version?:{anchorId:string;sourceId:string}){
        if(id===null||!text.trim()||starting.has(id)||managing.has(id)||
           (request!==undefined&&request.sessionId!==id)) throw new Error('TORI_TURN_UNAVAILABLE');
        const previous=runs.get(id);
        const digest=request?createHash('sha256').update(JSON.stringify([text, request.modelChoice ?? null])).digest('hex'):undefined;
        if(request&&previous?.request?.id===request.requestId){
          if(previous.request.digest!==digest)throw new Error('TORI_TURN_UNAVAILABLE');
          return previous.turn.turnId;
        }
        if(previous?.phase==='running')throw new Error('TORI_TURN_UNAVAILABLE');
        starting.add(id);
        try{
          // The next turn is admitted against the settings that existed at Send,
          // not a later selection racing the durable history read.
          const settingsRevision=request?.modelChoice?.settingsRevision??opts.modelSelection?.view().revision;
          const author=runtime.selectResponder
            ? runtime.agents.find(agent=>agent.id===runtime.sessions().find(session=>session.id===id)?.profileId)?.title
            : undefined;
          const history=await runtime.history(id);
          const index=version?history.findIndex(row=>row.id===version.anchorId&&row.role==='user'):-1;
          if(version&&(index<0||!request||!runtime.inlineVersions))throw new Error('TORI_VERSION_SCOPE_DENIED');
          const baseline=version?history.slice(0,index):history;
          const {turn,outcomePromise}=version?await runtime.inlineVersions!.save(id,{requestId:request!.requestId,sourceId:version.sourceId,anchorId:version.anchorId,text}):await runtime.start(id,text,request?{idempotencyKey:request.requestId,
            ...(request.modelChoice?{selectionId:request.modelChoice.id}:{}),
            ...(settingsRevision===undefined?{}:{expectedSettingsRevision:String(settingsRevision)}),
          }:undefined);
          if(turn.status==='completed'||turn.status==='failed'||turn.status==='cancelled'||turn.status==='blocked'){
            await runtime.settleThinking?.(id,turn).catch(()=>undefined);
            // The durable retry was already settled. Do not replace a newer visible run.
            changed();
            return turn.turnId;
          }
          const run:Run={turn,baseline,user:{id:turn.turnId+':user',role:'user',text},
            answer:'',author:runtime.readTurnAuthor ? runtime.readTurnAuthor(id,turn) : author,phase:'running',tools:new Map(),waitingForToolDecision:new Set(),subscriberId:randomUUID(),
            ...(request&&digest?{request:{id:request.requestId,digest}}:{})};
          runs.set(id,run);changed();
          async function settle(settled:AgentTurnRecord|undefined){
            if(!settled||runs.get(id)!==run)runtime.orderedTrace?.take(turn,false);
            if(runs.get(id)!==run)return;
            if(settled&&runtime.settleThinking){
              try{await runtime.settleThinking(id,settled);}catch{/* Chat settlement remains authoritative if diagnostics are unavailable. */}
            }
            run.phase=settled?phase(settled):'interrupted';
            if(run.phase==='running')run.phase='interrupted';
            // Never retain draft text after VICT settles; the next view reads the real history.
            run.answer='';run.baseline=[];run.user={id:run.user.id,role:'user',text:''};
            runtime.hub.unsubscribe(turn.streamId,run.subscriberId);changed();
          }
          // Snapshot live events from the installed VICT hub; no secondary provider dispatch.
          let subscription:Promise<void>;
          try{
            subscription=runtime.hub.subscribe(turn.streamId,{subscriberId:run.subscriberId,deliver(event){
              if(runs.get(id)!==run||run.phase!=='running'||event.turnId!==turn.turnId||
                 event.streamId!==turn.streamId||event.threadId!==turn.threadId||event.actorId!==turn.actorId)return true;
              if(event.kind==='text.delta')run.answer+=event.delta;
              // The native hub replays approval events as well as live events.
              // Read the durable decision only for a turn that has reached one.
              if(event.kind==='tool.awaiting_approval')run.waitingForToolDecision.add(event.toolCallId);
              if(event.kind==='tool.completed'||event.kind==='tool.failed')run.waitingForToolDecision.delete(event.toolCallId);
              if(event.kind==='tool.requested'||event.kind==='tool.started'||event.kind==='tool.completed'||event.kind==='tool.failed'){
                const state=event.kind==='tool.requested'?'pending':event.kind==='tool.started'?'running':
                  event.kind==='tool.completed'?'completed':'error';
                run.tools.set(event.toolCallId,{id:event.toolCallId,label:event.toolName,state});
              }
              changed();return true;
            }});
          }catch{subscription=Promise.resolve();}
          // Start may settle before replay has attached. Either way, remove the subscription after both.
          void subscription.catch(()=>undefined).then(()=>outcomePromise).then(settle,()=>settle(undefined));
          return turn.turnId;
        }finally{starting.delete(id);}
      }
    async function stopTurn(id:string|null,expected?:string){
        if(id===null)throw new Error('TORI_TURN_UNAVAILABLE');
        const run=runs.get(id);
        if(!run||run.phase!=='running'||(expected!==undefined&&run.turn.turnId!==expected))throw new Error('TORI_TURN_UNAVAILABLE');
        await runtime.stop(id,run.turn.turnId);
        return run.turn.turnId;
      }
    return {
      read,currentSessionId,
      ...(runtime.builderPreparation?{async decideBuilderPreparation(input,authorized=()=>true){
        const current=()=>authorized()&&selected===input.sessionId&&runs.get(input.sessionId)?.phase==='running'&&
          runs.get(input.sessionId)?.turn.turnId===input.turnId;
        if(!current())return false;
        const accepted=await runtime.builderPreparation!.decide(input,current);
        if(accepted)changed();
        return accepted;
      }}:{}),
      ...(opts.chatCards?{async chatExtensionAnswer({sessionId,answer}){
        if(currentSessionId()!==sessionId)return false;
        const history=await runtime.history(sessionId);
        const visible=await opts.chatCards!.read(sessionId,history);
        if(currentSessionId()!==sessionId||!visible.some(row=>row.id===answer.cardId))return false;
        return opts.chatCards!.answer(sessionId,answer);
      }}:{}),
      refreshAfterSettingsChange:changed,
      ...(runtime.inlineVersions&&opts.installedConversation?.dispatchInline?{async inlineVersion(input:InlineVersionCommand){
        const id=selected,binding=opts.installedConversation!;
        const current=()=>{
          const doc=binding.current();
          return !!id&&id===selected&&id===input.sessionId&&input.projectionRevision===revision&&doc&&sameRelease(doc.release,input.release);
        };
        if(!id||!current()||busyChat(id))throw new Error('TORI_VERSION_SCOPE_DENIED');
        const port=runtime.inlineVersions!;
        const acknowledged=await binding.dispatchInline!(input,async()=>{
          if(!current()||busyChat(id))throw new Error('TORI_VERSION_SCOPE_DENIED');
          if(input.operation==='save'){
            await sendTurn(id,input.text,{sessionId:id,requestId:input.requestId},{anchorId:input.messageId,sourceId:port.active(id)});
          }else{
            managing.add(id);
            try{
              const target=(await port.project(id,await runtime.history(id))).moves.get(input.messageId)?.[input.operation];
              if(!target||!current())throw new Error('TORI_VERSION_SCOPE_DENIED');
              await port.select(id,target);runs.delete(id);changed();
            }finally{managing.delete(id);}
          }
        });
        if(!acknowledged)throw new Error('TORI_VERSION_ACTION_DENIED');
      }}:{}),
      ...(runtime.selectConversationModel?{async selectConversationModel(input:{
        sessionId:string;id:string|null;settingsRevision:number;projectionRevision:number;
      }){
        const id=selected;
        const isCurrent=()=>id!==null&&selected===id&&input.sessionId===id&&
          input.projectionRevision===revision&&!starting.has(id)&&runs.get(id)?.phase!=='running';
        if(id===null||!isCurrent())throw new Error('TORI_MODEL_SELECTION_STALE');
        await runtime.selectConversationModel!(id,input.id,input.settingsRevision,isCurrent);
        changed();
      }}:{}),
      ...(opts.modelSelection?{async selectModel(id:string,expectedRevision:number){
        await opts.modelSelection!.select(id,expectedRevision);
        changed();
      }}:{}),
      ...(opts.installedConversation?{async dispatchInstalledConversation(request:NativeConversationRequest){
        const binding=opts.installedConversation!;
        const document=binding.current();
        const id=selected;
        if(!document||id===null||id!==request.sessionId||request.projectionRevision>revision||
           !sameRelease(document.release,request.release)||
           (runtime.selectResponder&&request.actionId==='tori.conversation.send'&&request.projectionRevision!==revision))return false;
        let invoked=false;
        const accepted=await binding.dispatch(request,async()=>{
          const current=binding.current();
          if(invoked||!current||selected!==id||!sameRelease(current.release,request.release)||
             (runtime.selectResponder&&request.actionId==='tori.conversation.send'&&request.projectionRevision!==revision))
            throw new Error('TORI_NATIVE_CONVERSATION_STALE');
          invoked=true;
          // A newer stream delta does not invalidate Stop; the exact active run must still match.
          return request.actionId==='tori.conversation.send' ?
            sendTurn(id,request.text,{sessionId:id,requestId:request.requestId,modelChoice:request.modelChoice}) :
            stopTurn(id,request.runId);
        });
        return invoked&&accepted;
      }}:{}),
      ...(runtime.subscribeReasoning ? {async openReasoning(turnId:string,signal:AbortSignal){
        const id=selected;
        const run=id===null?undefined:runs.get(id);
        if(!run||run.phase!=='running'||run.turn.turnId!==turnId||signal.aborted)return;
        const live=await runtime.subscribeReasoning!(run.turn,signal);
        if(!live)return;
        if(selected!==id||runs.get(id!)!==run||run.phase!=='running'||signal.aborted||
           live.scope.turnId!==turnId||live.scope.actorId!==run.turn.actorId||
           live.scope.threadId!==run.turn.threadId||live.scope.streamId!==run.turn.streamId){
          live.subscription.close();return;
        }
        return live;
      }}:{}),
      subscribe(onView){
        let active=true, queued=false, publishing=false;
        let scheduled:ReturnType<typeof setImmediate>|undefined;
        const publish=()=>{
          queued=true;
          if(publishing||scheduled!==undefined)return;
          // Native delivery and its ordered-trace settlement both invalidate
          // the view. Let those continuations finish before reading a snapshot.
          scheduled=setImmediate(()=>{
            scheduled=undefined;
            if(!active)return;
            publishing=true;
            void (async()=>{
              try{
                while(active&&queued){
                  queued=false;
                  const view=await read();
                  if(active&&!queued)onView(view);
                }
              }catch{/* An unavailable view is retried by the next read/change. */}
              finally{publishing=false;if(active&&queued)publish();}
            })();
          });
        };
        listeners.add(publish);
        publish();
        return ()=>{
          active=false;
          if(scheduled!==undefined)clearImmediate(scheduled);
          listeners.delete(publish);
        };
      },
      ...(runtime.chatMetadata&&opts.installedConversation?.manageChat?{async manageConversation(command:ChatMetadataMutation){
        const id=command.sessionId;
        if(busyChat(id)||!runtime.chatMetadata!().some(item=>item.id===id))
          throw new Error('TORI_CHAT_UNAVAILABLE');
        managing.add(id);
        try{
          if(!await opts.installedConversation!.manageChat!(command))throw new Error('TORI_CHAT_UNAVAILABLE');
          if(command.operation==='archive'){
            runs.delete(id);
            if(selected===id)selected=runtime.sessions()[0]?.id??null;
          }
          changed();
        }finally{managing.delete(id);}
      }}:{}),
      ...(runtime.createConversation?{async createConversation(){
        selected=await runtime.createConversation!();
        changed();
      }}:{}),
      async selectSession(id){
        if(!runtime.sessions().some(s=>s.id===id))throw new Error('TORI_SESSION_UNAVAILABLE');
        selected=id;changed();
      },
      async selectAgent(id,context){
        if(runtime.selectResponder){
          const sessionId=selected;
          if(!context||sessionId===null||context.sessionId!==sessionId||starting.has(sessionId)||
             runs.get(sessionId)?.phase==='running') throw new Error('TORI_RESPONDER_UNAVAILABLE');
          await runtime.selectResponder(sessionId,id,context.responderRevision);
          changed();
          return;
        }
        if(!runtime.agents.some(a=>a.id===id))throw new Error('TORI_AGENT_UNAVAILABLE');
        const session=runtime.sessions().find(s=>s.profileId===id);
        if(!session)throw new Error('TORI_AGENT_UNAVAILABLE');
        selected=session.id;changed();
      },
      async send(text,request){
        if(opts.installedConversation)throw new Error('TORI_NATIVE_CONVERSATION_REQUIRED');
        await sendTurn(selected,text,request);
      },
      async stop(){
        if(opts.installedConversation)throw new Error('TORI_NATIVE_CONVERSATION_REQUIRED');
        await stopTurn(selected);
      },
    };
  }
  return Object.assign(createPort,{notifyWorkspaceChanged:changed});
}
