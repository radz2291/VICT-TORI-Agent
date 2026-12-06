import { randomUUID } from 'node:crypto';
import { lstatSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import {
  createInMemoryApplicationData, createNativeApplicationHost, prepareNativeAgentApplicationAssembly,
  type ApplicationRenderer, type NativeApplicationMount,
} from '@victframework/application';
import { AgentTurnService } from '@victframework/control';
import {
  conversationIdForThreadId, createDedicatedMastraStore, createDeterministicOfflineModel,
  createGovernedMemoryDeletionPort, MastraConversationExportPort, MASTRA_ADAPTER_COMPATIBILITY,
  OFFLINE_MODEL_ID, OFFLINE_MODEL_IDENTITY, OFFLINE_MODEL_PROVIDER, prepareMastraTurnExecutor,
  type MastraTurnExecutorDeps,
} from '@victframework/mastra';
import { AgentProfileRegistry, AgentStreamHub, authenticatedActorContext } from '@victframework/runtime';
import { checked, scaffold } from '@victframework/scaffolder/composite';
import { AGENT_PROFILE_SCHEMA, APPLICATION_RELEASE_SCHEMA } from '@victframework/sdk';
import { createSqliteAgentControlStores } from '@victframework/store-sqlite';
import { createToriAdmissionResolver } from './admission.ts';
import { openToriProductState } from './product-state.ts';

const OWNER = 'tori.fixture.owner';
const APP = 'tori.stage01-fixture';
const ALIAS = 'tori-local-native-fixture';
const agents = Object.freeze([
  Object.freeze({ id:'tori', title:'Tori' }),
  Object.freeze({ id:'tori.reviewer', title:'Reviewer' }),
]);
const common = {
  instructions:{id:'tori.fixture.instructions',revision:'1'},
  memoryPolicy:{id:'tori.fixture.memory',revision:'1'},
};

async function prepareMount(directory:string) {
  const modules = ['declarations/tori.yaml', 'declarations/reviewer.yaml'];
  const refs = agents.map(({id})=>({id,revision:'1'}));
  scaffold(directory,{
    app:{format:'vict-composite@1',app:{id:APP,name:'Tori local qualification fixture',revision:'1',composition:{}},modules},
    fragments:refs.map((ref,i)=>[modules[i]!,{
      id:i===0?'tori':'reviewer',
      ...(i===0?{routes:[{id:'home',path:'/',screenId:'fixture'}],
        screens:[{id:'fixture',title:'Tori qualification fixture',layout:[]}]}:{}),
      agents:[{schema:AGENT_PROFILE_SCHEMA,...ref,...common,
        modelProfile:{id:'fixture-model',revision:'1',provider:OFFLINE_MODEL_PROVIDER,routerModel:OFFLINE_MODEL_IDENTITY},
        generation:{},turnPolicy:{maxSteps:1,maxToolCalls:0,onLimit:'fail-closed'},adapter:MASTRA_ADAPTER_COMPATIBILITY}],
    }]),
  },{});
  const {candidate,plan}=checked(directory,{});
  const registry=new AgentProfileRegistry();
  registry.installArtifacts([
    {kind:'instructions',...common.instructions,text:'Synthetic qualification only. No live provider or external tools.'},
    {kind:'memory-policy',...common.memoryPolicy,
      config:{lastMessages:4,workingMemory:{enabled:false},semanticRecall:false}},
  ]);
  const activations=candidate.assembly.agents.map(profile=>{
    registry.registerProfile(profile);
    return registry.activateAgentProfile({id:profile.id,revision:profile.revision});
  });
  const renderer:ApplicationRenderer={id:'tori.headless-fixture',revision:'1',supportedSurfaceRoles:[],
    render(){throw new Error('TORI_FIXTURE_HEADLESS');}};
  const dataAdapter=createInMemoryApplicationData([]);
  const noWorkflow=async()=>{throw new Error('TORI_FIXTURE_WORKFLOW_DENIED');};
  const mount:NativeApplicationMount={
    deploymentRef:ALIAS,plan,renderer,dataAdapter,contracts:[],workflows:[],
    releaseManifest:{schema:APPLICATION_RELEASE_SCHEMA,applicationId:APP,applicationRevision:'1',
      applicationVersion:plan.applicationVersion,renderer:{id:renderer.id,revision:renderer.revision},
      dataAdapter:{id:dataAdapter.id,revision:dataAdapter.revision},victCompatibility:'^0.1.0',
      activation:{kind:'policy',selection:'latest'}},
    runtime:{readSelection:noWorkflow,readActivationIdentity:noWorkflow},
  };
  const host=createNativeApplicationHost({appId:APP,alias:ALIAS,graphIds:[],authorize:()=>undefined});
  const selection=await host.publish(prepareNativeAgentApplicationAssembly({
    mount,declaredAgentProfiles:refs,agentActivations:activations,contractRefs:[],capabilityRefs:[],
  }),null);
  return {host,selection,activations};
}

export interface FixtureMessage {
  readonly id:string;
  readonly role:'user'|'assistant';
  readonly text:string;
  readonly author?:string;
}

/** Explicit local fixture only: real VICT/Mastra/SQLite, deterministic synthetic replies, no tools or provider. */
export async function openNativeFixture(options:{
  readonly directory:string;readonly vaultKey:Uint8Array;
  /** Optional synthetic test barrier. The actual turn cancellation signal must reach the model. */
  readonly beforeStream?:(profileId:string,signal:AbortSignal|undefined)=>Promise<void>;
}) {
  const product=openToriProductState({...options,ownerActorId:OWNER,catalog:{routes:[],modes:[]}});
  let control:ReturnType<typeof createSqliteAgentControlStores>|undefined;
  let memory:Awaited<ReturnType<typeof createDedicatedMastraStore>>|undefined;
  try {
    const native=await prepareMount(mkdtempSync(join(options.directory,'native-release-')));
    const controlPath=join(options.directory,'fixture-control.sqlite');
    const previous=lstatSync(controlPath,{throwIfNoEntry:false});
    if(previous && (!previous.isFile() || previous.isSymbolicLink())) throw new Error('TORI_FIXTURE_STATE_DENIED');
    const stores=control=createSqliteAgentControlStores({path:controlPath});
    const week=7*24*60*60*1000;
    const dedicated=memory=await createDedicatedMastraStore({
      dataDir:options.directory,retention:{messagesMaxAgeMs:week,threadsMaxAgeMs:week,spansMaxAgeMs:week},
    });
    const {coordinator:threadCoordinator}=createGovernedMemoryDeletionPort({store:dedicated.store,actorId:OWNER});
    const exportPort=new MastraConversationExportPort({store:dedicated.store,actorId:OWNER,threadCoordinator});
    const actorRecord={actorId:OWNER,status:'active' as const,roles:[],createdAt:Date.now(),
      scopes:['agent.turn.start','run.read']};
    const existingActor=await stores.actors.get(OWNER);
    if(!existingActor) await stores.actors.upsert(actorRecord);
    const actor=authenticatedActorContext(await stores.actors.get(OWNER),OWNER);
    const owner=product.forOwner(actor);
    const selectedSessions=agents.map(agent=>{
      const matches=owner.listSessions().filter(s=>s.profileId===agent.id);
      if(matches.length>1) throw new Error('TORI_FIXTURE_STATE_DENIED');
      return matches[0]??owner.createSession(agent.id,agent.title+' workspace');
    });
    const sessionById=new Map(selectedSessions.map(session=>[session.id,session]));
    const denyTool=async()=>{throw new Error('TORI_FIXTURE_TOOLS_DENIED');};
    const capabilityBridge:MastraTurnExecutorDeps['capabilityBridge']={
      resolveCapability:()=>undefined,invoke:denyTool,recordInvocationIntent:denyTool,
      claimInvocationRun:denyTool,settleInvocationRun:denyTool,settleInvocationPending:denyTool,
      reconcileAbandonedRun:denyTool,requestApproval:denyTool,consumeApproval:denyTool,updateInvocationStatus:denyTool,
    };
    const hub=new AgentStreamHub({ledger:stores.streamLedger});
    const executors=native.activations.map(activation=>{
      const agent=agents.find(a=>a.id===activation.profile.profile.id)!;
      const response=Object.freeze({kind:'text' as const,
        text:agent.title+' received your message. This reply was generated by the offline qualification fixture.'});
      // Every valid prompt receives the same disclosed response; no user data is echoed or sent.
      const script=new Proxy(Object.create(null),{get:()=>response});
      const model=createDeterministicOfflineModel({script});
      const beforeStream=options.beforeStream;
      const selectedModel=beforeStream===undefined?model:{
        ...model,
        async doStream(request:Parameters<typeof model.doStream>[0]&{abortSignal?:AbortSignal}){
          await beforeStream(agent.id,request.abortSignal);
          request.abortSignal?.throwIfAborted();
          return model.doStream(request);
        },
      };
      return prepareMastraTurnExecutor({stores,activation,hub,capabilityBridge,allowedTools:[],
        agentConfig:{store:dedicated.store,threadCoordinator,tracing:{sampling:{type:"never"}},modelFactory:()=>selectedModel},
      }).executor;
    });
    const service=new AgentTurnService({stores,resolveAdmission:createToriAdmissionResolver({
      readMount(){
        const current=native.host.current();
        const assembly=current?.assembly;
        if(assembly?.schema!=='vict.native-agent-application-assembly@1' || current?.generation!==native.selection.generation) return;
        return {applicationId:APP,applicationReleaseVersion:native.selection.releaseVersion,
          // This fixture publishes exactly once; the opaque generation is verified above.
          releaseSelectionRevision:1,agentActivations:assembly.agentActivations};
      },
      authorizeSession(requester,threadId){
        if(requester.actorId!==actor.actorId) return;
        try {
          const session=owner.resolveThread(threadId);
          return sessionById.has(session.id)?session:undefined;
        } catch { return; }
      },
      readSelection(requester,session){
        if(requester.actorId!==actor.actorId) return;
        const activation=native.host.current()?.assembly?.agentActivations?.find(a=>a.id===session.profileId);
        if(!activation) return;
        return {selectionId:'fixture.'+session.profileId,settingsRevision:'1',policyRevision:'1',profileId:session.profileId,
          targetActivationVersion:activation.activationVersion,providerConnectionId:'fixture.offline',
          providerId:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,behaviorMode:'fixture-no-tools',
          requestedTools:[],permittedTools:[]};
      },
      prepareExecutor(binding){return executors.find(e=>e.activationVersion===binding.activationVersion);},
    }),ids:{turnId:randomUUID,streamId:randomUUID,invocationId:randomUUID,approvalId:randomUUID,
      idempotencyKey:randomUUID,cancelId:randomUUID}});
    await service.reconcileAfterRestart();
    let closed=false;
    const inFlight=new Set<Promise<unknown>>();
    let closing:Promise<void>|undefined;
    function requireSession(id:string){
      const session=sessionById.get(id);
      if(closed || !session) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
      return session;
    }
    function track<T>(operation:Promise<T>):Promise<T> {
      inFlight.add(operation);
      void operation.then(()=>inFlight.delete(operation),()=>inFlight.delete(operation));
      return operation;
    }
    return Object.freeze({
      agents, hub,
      instructions:Object.freeze({
        view:()=>owner.settings.view(),
        setInstructions:(revision:number,instructions:string)=>owner.settings.setInstructions(revision,instructions),
      }),
      sessions:()=>selectedSessions.map(({id,profileId,title})=>({id,profileId,title})),
      async start(sessionId:string,text:string){
        const session=requireSession(sessionId);
        if(typeof text!=='string'||!text.trim()||text.length>8_000) throw new Error('TORI_FIXTURE_INPUT_INVALID');
        return track(service.startTurn(actor,{threadId:session.threadId,input:text,idempotencyKey:randomUUID()}).then(result=>{
          track(result.outcomePromise);
          return result;
        }));
      },
      async stop(sessionId:string,turnId:string){
        const session=requireSession(sessionId);
        return track((async()=>{
          const turn=await service.getTurn(actor,turnId);
          if(turn.threadId!==session.threadId) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
          return service.cancelTurn(actor,{turnId});
        })());
      },
      async history(sessionId:string):Promise<FixtureMessage[]> {
        const session=requireSession(sessionId);
        return track((async()=>{
          const conversationId=conversationIdForThreadId(session.threadId);
          if(!conversationId) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
          const exported=await exportPort.exportConversationThread(conversationId);
          if(!exported) return [];
          if(exported.actorId!==actor.actorId || exported.conversationId!==conversationId) throw new Error('TORI_FIXTURE_SCOPE_DENIED');
          return exported.messages.flatMap(({seq,role,text})=>role==='user'||role==='assistant'?
            [{id:session.id+':'+seq,role,text}]:[]);
        })());
      },
      close(){
        if(closing) return closing;
        closed=true;
        closing=(async()=>{
          while(inFlight.size) await Promise.allSettled([...inFlight]);
          try {await dedicated.close();} finally {try{stores.close();}finally{product.close();}}
        })();
        return closing;
      },
    });
  } catch(error) {
    try {await memory?.close();}finally{try{control?.close();}finally{product.close();}}
    throw error;
  }
}
