import {createStage04MutationFence,openStage04Operator,type Reference} from '../stage04/operator/index.ts';
import {isIntegratedStage04Review} from '../stage04/builder/review.ts';
import {bindStage04OwnerReview} from '../stage04/operator/owner-port.ts';
import {openStage04ReviewLedger,type Stage04ActivationInput,type Stage04SelectedMaterial} from '../stage04/operator/coordinator.ts';
import {isStage04LiveQualificationForHost,type Stage04LiveQualification} from '../stage04/live/host-qualification.ts';
import type {SyntheticChatWriteOperator} from './stage04-chat-write.ts';
import {createChatExtensionCards} from './chat-extension-cards.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {rm} from 'node:fs/promises';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInMemoryStores,createRuntime,readDescriptionActivation,readDescriptionDefault,authenticatedActorContext,type ActorScope} from '@victframework/runtime';
import {createSqliteAgentControlStores,createSqliteStores} from '@victframework/store-sqlite';
import {ControlPlaneService,createControlPlaneSandboxSimulator} from '@victframework/control';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER,createDeterministicOfflineModel,sanitizeCapabilityToolName} from '@victframework/mastra';
import type {NativeScheduleDeclaration} from '@victframework/application';
import {loadExtensionPackage,resolveExtensionCandidate,type RegisteredContribution} from '../extensions/index.ts';
import {openWorkspaceStore} from '../workspace/store.ts';
import {createWorkspacePorts} from './workspace-projection.ts';
import {startLocalWorkspaceServer} from './local-http.ts';
import {openOwnerConfiguredNativeConversation,type NativeWorkspaceExtensions,type NativeWorkspaceExtensionCandidate} from './native-fixture.ts';
import {openStage02Environment,type Stage02Selection,type SelectedStage02Package} from './stage02-environment.ts';
import {openStage02ScheduleJournal} from './stage02-schedule-journal.ts';
import {createStage02Dispatch} from './stage02-dispatch.ts';
import {createStage02PreviewPorts} from './stage02-preview-ports.ts';
import {prepareGuardedBranchTreeComposition,type CumulativeBranchTreeHost} from './dedicated-branch-tree-launcher.ts';
import {assertDedicatedDeletionStartup,verifyDedicatedBranchTreeReview,type DedicatedDeletionStartupPermit} from './dedicated-deletion-startup.ts';
import type {ArchivedDeletePort} from '../browser/archived-delete-port.ts';
import {stage03DevelopmentProvider,stage04StandardZai} from './stage03-development-provider.ts';
import {createOwnerProviderSetup} from './owner-provider-setup.ts';
import {createEnvironmentPlanSignIn} from './environment-plan-sign-in.ts';
import {Stage02Error} from './stage02-http.ts';
import {openWorkspaceExtensions} from './workspace-extensions.ts';
import type {ExtensionActivation,TrustedWorkspaceExtension} from '../extensions/ui-contract.ts';
import {summarizeInStage02Model,type SelectedStage02Model} from './stage02-model.ts';
import {DAILY_BRIEF,dailyBriefInput,dailyBriefOutput,type DailyBriefModelRequest} from '../../extensions/daily-brief/daily-brief.ts';
import {scheduledJobCheckBindings,scheduledJobCheckId,scheduledJobCheckActionId,scheduledJobCheckInput,scheduledJobCheckOutput} from '../../extensions/scheduled-job-check/capability.ts';

const appId='tori.stage01-native-conversation',previewRouteId='stage02-generated-preview',modeId='chat-only';
const ownerId='tori.native.owner',clockActor='tori.stage02.local-clock';
const digest=(path:string)=>'sha256:'+createHash('sha256').update(readFileSync(path)).digest('hex');
const actor=(id:string,scopes:ActorScope[])=>authenticatedActorContext({actorId:id,scopes,createdAt:0,roles:[],status:'active'},id);
type Workspace=Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>;
type ExtensionMount=NonNullable<Workspace['extensionNative']>;
type BriefModelPort=Readonly<{resolveBriefModel?:(input:{actorId:string;workspaceId:string})=>Promise<SelectedStage02Model|undefined>}>;
const stagedOnly=new Error('STAGE02_PREVIEW_STAGED_NOT_SELECTED');

/** Opt-in generated local preview, never opened on a serving owner workspace.
 * Effects use the installed VICT renderer/runtime and Mastra fixture model.
 * Nothing in this entry point grants an external provider connection. */
type GuardedComposition=Readonly<{
  permit:DedicatedDeletionStartupPermit;
  routeId:string;
  prepare(extensions:NativeWorkspaceExtensions):Promise<void>;
  freeze():Promise<void>;
}>;
type CoordinatorInput={directory:string;vaultKey:Uint8Array;now?:()=>Date;guarded?:GuardedComposition;
  workspaceExtensions?:readonly TrustedWorkspaceExtension[];
  generatedChatCard?:Readonly<{actionId:string;fixtureToolInput?:Readonly<{prompt:string;args:Record<string,unknown>;reply?:string}>;beforeContinuation?:(signal:AbortSignal|undefined)=>Promise<void>}>;
  generatedExtensionModel?:Readonly<{text:string;beforeStream?:(signal:AbortSignal|undefined)=>Promise<void>}>;
  bootstrapGeneratedExtensions?:readonly string[];
  /** In-process synthetic operator, not an HTTP option. */
  syntheticChatWriteOperator?:SyntheticChatWriteOperator;
  /** Opt-in review only, never select an owner directory. No local secret seeding. */
  isolatedDevelopmentGlm?:true|'standard-zai';
  /** Use the accepted owner provider setup in a fresh cumulative review workspace. */
  integratedOwnerCatalog?:true;
  integratedArchive?:CumulativeBranchTreeHost;
  assetsDir?:string;
  /** Exact checked material for disposable Stage 4 review. */
  stage04Activation?:Stage04ActivationInput;
  stage04LiveQualification?:Stage04LiveQualification;
  ownerBuilderPreparation?:true;
};
export async function openStage02Coordinator(input:CoordinatorInput){
  if(input.guarded&&input.workspaceExtensions?.length)throw new Error('TORI_EXTENSION_PREVIEW_LANE_REQUIRED');
  const standardZai=input.isolatedDevelopmentGlm==='standard-zai';
  const ownerCatalog=input.integratedOwnerCatalog===true;
  const archive=input.integratedArchive;
  assertDedicatedDeletionStartup(input.directory,archive?.permit??input.guarded?.permit,true,!!(archive||input.guarded));
  if(archive&&(!ownerCatalog||archive.directory!==input.directory||!input.assetsDir||
    !verifyDedicatedBranchTreeReview(input.directory,archive.permit)))throw new Stage02Error('UNAVAILABLE');
  const live=input.isolatedDevelopmentGlm===true||standardZai||ownerCatalog;
  const stage04Activation=input.stage04Activation;
  const integratedReview=!!stage04Activation&&live&&input.ownerBuilderPreparation===true&&!input.stage04LiveQualification&&
    !input.syntheticChatWriteOperator&&isIntegratedStage04Review(stage04Activation,input.directory);
  if(standardZai&&!integratedReview)throw Error('TORI_STAGE04_STANDARD_ZAI_REVIEW_REQUIRED');
  if(ownerCatalog&&(!integratedReview||input.isolatedDevelopmentGlm))throw Error('TORI_STAGE04_OWNER_CATALOG_REVIEW_REQUIRED');
  if(stage04Activation&&(input.guarded||live&&!integratedReview))throw Error('TORI_STAGE04_ACTIVATION_OFFLINE_ONLY');
  const fence=stage04Activation?createStage04MutationFence():undefined;
  const restored=await (stage04Activation?.restoreDefinitions?.()??[]);
  if(input.stage04LiveQualification&&(!live||input.guarded||input.syntheticChatWriteOperator||
    !isStage04LiveQualificationForHost(input.stage04LiveQualification)))
    throw Error('TORI_STAGE04_QUALIFICATION_DENIED');
  if(input.syntheticChatWriteOperator&&(live||input.guarded||!input.generatedChatCard))
    throw Error('TORI_SYNTHETIC_WRITE_OPERATOR_OFFLINE_ONLY');
  if(live&&(input.guarded||input.generatedExtensionModel||input.generatedChatCard||input.bootstrapGeneratedExtensions?.length||!input.workspaceExtensions?.length))
    throw Error('TORI_LIVE_ISOLATED_EXTENSION_REVIEW_REQUIRED');
  const now=input.now??(()=>new Date());
  const vaultKey=Uint8Array.from(input.vaultKey);
  const guarded=input.guarded;
  const routeId=guarded?.routeId??previewRouteId;
  let restartRequired=false, booting=true;
  let ongoingTick:Promise<unknown>|undefined;
  let requestedBoot:{selection:Stage02Selection; packages:readonly SelectedStage02Package[]}|undefined;
  const generatedActor=actor(ownerId,[]);
  const builder=actor('tori.stage02.builder',['changeset.propose','changeset.read']);
  const owner=actor(ownerId,['changeset.approve']);
  const installer=actor('tori.stage02.installer',['release.publish','changeset.commit']);
  const durable=createSqliteAgentControlStores({path:join(input.directory,'extension-releases.sqlite')});
  const journal=openStage02ScheduleJournal(join(input.directory,'scheduled-occurrences.sqlite'));
  const catalog=createInMemoryStores().catalog;
  const ids=()=>randomUUID();
  const operator=new ControlPlaneService({stores:durable,catalog,clock:()=>now().getTime(),
    ids:{changesetId:ids,changesetApprovalId:ids,auditId:ids,controlRunId:ids},
    simulator:createControlPlaneSandboxSimulator({stores:durable,catalog})});
  const kit=JSON.parse(execFileSync(process.execPath,['scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json'],
    {encoding:'utf8'})) as {packageSetDigest:string};
  const builtinPackages=[
    {id:DAILY_BRIEF.id,dir:'extensions/daily-brief',effect:DAILY_BRIEF.actionId,adapter:'daily-brief.ts',
      title:'Daily Brief',description:'Summarizes approved workspace activity.',scheduleLabel:'08:30 MYT daily'},
    {id:DAILY_BRIEF.id,dir:'extensions/daily-brief/releases/1.1.0',effect:DAILY_BRIEF.actionId,adapter:'daily-brief.ts',adapterRoot:'extensions/daily-brief',
      title:'Daily Brief',description:'Summarizes approved workspace activity.',scheduleLabel:'08:32 MYT daily'},
    {id:scheduledJobCheckId,dir:'extensions/scheduled-job-check',effect:scheduledJobCheckActionId,adapter:'capability.ts',
      title:'Scheduled Job Check',description:'Flags missed or unsettled jobs without retrying them.',scheduleLabel:'08:35 MYT daily'},
  ].map(row=>({...row,snapshot:loadExtensionPackage(row.dir),implementationDigest:digest(join(row.adapterRoot??row.dir,row.adapter))}));
  const readRelease=async()=>{
    const rows=await durable.control.listReleaseSelections(appId);
    const row=[...rows].sort((a,b)=>b.selectionRevision-a.selectionRevision)[0];
    return row&&{releaseVersion:row.releaseVersion,occurrence:row.selectionRevision};
  };
  const workspaceStore=openWorkspaceStore(join(input.directory,'workspaces.sqlite'),{ownerActorId:ownerId,sharedConversation:true});
  let workspaceId:string;
  try{workspaceId=workspaceStore.ensureDefaultWorkspace(generatedActor).id;}finally{workspaceStore.close();}
  let workspace:Workspace|undefined,activeSelection:Stage02Selection|undefined;
  let installed:readonly SelectedStage02Package[]=[];
  let closing=false;
  const portSwitch=createStage02PreviewPorts(archive?.recoveredCount);
  let archiveMount:ReturnType<CumulativeBranchTreeHost['createMount']>|undefined;
  let archivedDeletion:ArchivedDeletePort|undefined;
  const loadPort=()=> {
    const ext=workspace?.extensionNative;
    return !closing&&!restartRequired&&ext&&activeSelection&&ext.selection.selectionRevision===activeSelection.occurrence&&
      ext.selection.releaseVersion===activeSelection.releaseVersion?
      {selection:activeSelection,generation:ext.selection.generation,workspaceId,appId,host:ext.host}:undefined;
  };
  const extensionTurnScope=new AsyncLocalStorage<ExtensionActivation>();
  const extensionTurnActive=()=>!!extensionTurnScope.getStore();
  let policyEpoch:((id:string)=>number|undefined)|undefined;
  let chatCards:ReturnType<typeof createChatExtensionCards>|undefined;
  const authorizeSession=async(actorId:string,workspaceId:string,sessionId:string)=>workspace?.extensionNative?.readExtensionSession({actorId,workspaceId,sessionId});
  const extensionUi=await openWorkspaceExtensions({
    definitions:[...(input.workspaceExtensions??[]),...restored],directory:input.directory,ownerActorId:ownerId,workspaceId,now,
    mount:loadPort,selected:()=>installed,policyEpoch:id=>policyEpoch?.(id),readSelection:readRelease,
    authorizeSession,
    async readChatToolStatus(sessionId,actionId){
      return workspace?.extensionNative?.readChatToolStatus({actorId:ownerId,workspaceId,sessionId},actionId);
    },
    readMountedPlan:()=>workspace?.extensionNative?.host.current(),
    async readMountedDocument(id,revision){return workspace?.extensionNative?.readExtensionDocument(id,revision);},
    async startScopedAgentTurn(activation,sessionId,text,pin){
      const start=workspace?.startExtensionAgentTurn;
      if(!start||!extensionUi.lifecycle.isCurrent(activation))throw new Error('TORI_EXTENSION_TURN_UNAVAILABLE');
      return extensionTurnScope.run(activation,()=>start(sessionId,text,pin));
    },
    async stopAgentTurn(sessionId,turnId){
      if(!workspace)throw new Error('TORI_EXTENSION_TURN_UNAVAILABLE');
      return workspace.stop(sessionId,turnId);
    },
    async readAgentTurn(sessionId,turnId){return workspace?.readExtensionAgentTurn?.(sessionId,turnId);},
    async readTurnReply(sessionId,turnId){
      const rows=(await workspace?.history(sessionId)??[]).filter(row=>row.role==='assistant'&&row.replyToRun===turnId&&!row.completion);
      return rows.length===1?rows[0]!.text:undefined;
    },
    async commitChatAnswer(input,nativeRunId){return await chatCards?.commitAnswer(input,nativeRunId)??{accepted:false};},
    async authorizeChatAnswer(args){return chatCards?.authorizeAnswer(args);},
    async recordChatOffer(args){return await chatCards?.recordOffer(args)??false;},
  }).catch(error=>{
    // Registration can refuse before the usual coordinator shutdown is installed.
    try{journal.close();}finally{try{durable.close();}finally{vaultKey.fill(0);}}
    throw error;
  });
  if(extensionUi.cards.length)chatCards=createChatExtensionCards({
    storePath:join(input.directory,'chat-extension-cards.sqlite'),lifecycle:extensionUi.lifecycle,registrations:extensionUi.cards,
    current:loadPort,authorizeSession,questionLifetimeMs:30*60*1000,now:()=>now().getTime(),
    document:(id,revision)=>workspace?.extensionNative?.readExtensionDocumentSnapshot(id,revision),
  });
  const packageFromRow=(row:typeof extensionUi.rows[number])=>({
    id:row.id,snapshot:row.snapshot,dir:row.definition.directory,effect:undefined,
    title:row.definition.title,description:row.definition.description,scheduleLabel:undefined,
    implementationDigest:row.definition.implementationDigest,
    ...(restored.includes(row.definition)?{guardedCandidate:true as const}:{}),
  });
  const packages=[...builtinPackages,...extensionUi.rows.map(packageFromRow)];
  const dynamicIds=new Set(extensionUi.rows.filter(row=>restored.includes(row.definition)).map(row=>row.id));
  function scopeFor(s:NativeScheduleDeclaration){return {workspaceId,appId,scheduleId:s.id};}
  function inCurrentSelection(s:Stage02Selection){
    const a=activeSelection;
    return !!a&&s.releaseVersion===a.releaseVersion&&s.occurrence===a.occurrence;
  }
  const dispatch=createStage02Dispatch({
    current:loadPort,now,journal,
    async canDispatch(scope){
      const selected=await readRelease();
      return !!selected&&selected.releaseVersion===scope.active.selection.releaseVersion&&
        selected.occurrence===scope.active.selection.occurrence&&inCurrentSelection(selected)&&
        installed.some(x=>x.id===scope.entry.id)&&environment.extensionEnabled(scope.entry.id)&&
        (!scope.tick||environment.extensionEnabled(scope.entry.id,Date.parse(scope.tick.scheduledAt)))&&
        (scope.source==='schedule'?scope.actorId===clockActor:scope.actorId===ownerId);
    },
    async activity(scope,window,signal){
      signal?.throwIfAborted();
      if(scope!==workspaceId)throw new Stage02Error('DENIED');
      // This is explicitly a generated fixture; never draw from chat transcripts.
      const sample=new Date(Date.parse(window.through)-60000).toISOString();
      return [{workspaceId,kind:'task',label:'Generated rehearsal note',status:'waiting',occurredAt:sample}];
    },
    async summarize(scope,request:DailyBriefModelRequest,runId,signal){
      const ext=workspace?.extensionNative as (ExtensionMount&BriefModelPort)|undefined;
      const model=await ext?.resolveBriefModel?.({actorId:ownerId,workspaceId:scope.active.workspaceId});
      if(!model)throw new Stage02Error('UNAVAILABLE');
      return summarizeInStage02Model(model,request,runId,signal);
    },
    recordActivity(scope,row){if(scope===workspaceId)environment.recordActivity(row);},
    readWorkspaceOccurrences(scope){
      if(scope.active.workspaceId!==workspaceId)throw new Stage02Error('DENIED');
      return (scope.active.host.current()?.assembly?.schedules??[]).filter(s=>s.actionId!==scheduledJobCheckActionId)
        .flatMap(schedule=>{
          const clock=now().getTime(),interval=schedule.intervalSeconds*1000;
          const phase=(schedule.phaseSeconds??0)*1000,due=Math.floor((clock-phase)/interval)*interval+phase;
          if(due<0)return [];
          const scheduledAt=new Date(due).toISOString();
          const observation=journal.inspectOccurrence(scopeFor(schedule),schedule,scheduledAt,now());
          const extension=packages.find(pkg=>pkg.effect===schedule.actionId);
          const disabled=extension&&!environment.extensionEnabled(extension.id,due);
          return [{scheduleId:schedule.id,scheduledAt,observation:disabled&&!('occurrenceKey' in observation)&&observation.state!=='upcoming'
            ?{state:'paused' as const}:observation}];
        });
    },
  });

  const offlineAdapter=generatedStage02ModelAdapter(undefined,undefined,undefined,input.generatedExtensionModel?{
    isActive:extensionTurnActive,...input.generatedExtensionModel,
  }:undefined,input.generatedChatCard);
  const ownerProviders=ownerCatalog?createOwnerProviderSetup(integratedReview===true):undefined;
  const baseOptions={directory:input.directory,vaultKey,sharedConversation:true,
    experimentalInlineVersionReview:ownerCatalog?'stage04-owner-catalog' as const:live?'approved-development-glm' as const:true as const,
    modeId,adapters:ownerProviders?.adapters??[live?stage03DevelopmentProvider(standardZai?stage04StandardZai:undefined):offlineAdapter],
    syntheticChatWriteOperator:input.syntheticChatWriteOperator,stage04LiveQualification:input.stage04LiveQualification,
    ownerBuilderPreparation:input.ownerBuilderPreparation};
  const offers=packages.map(p=>({id:p.id,version:p.snapshot.manifest.version,title:p.title,description:p.description,
    scheduleLabel:p.scheduleLabel,access:p.snapshot.manifest.grants,
    ...(dynamicIds.has(p.id)?{guardedCandidate:true as const}:{})}));
  const refs=(items:readonly {id:string;revision:string}[])=>items.map(({id,revision})=>({id,revision}));

  async function assemble(enabled:readonly SelectedStage02Package[],mounted?:Stage02Selection,
    capture?:(candidate:NativeWorkspaceExtensionCandidate)=>void):Promise<NativeWorkspaceExtensions>{
    const current=await readRelease();
    const snapshots=enabled.map(({id,version})=>{
      const row=packages.find(p=>p.id===id&&p.snapshot.manifest.version===version);
      if(!row)throw new Stage02Error('DENIED');
      return row;
    });
    const registry:RegisteredContribution[]=snapshots.flatMap(p=>{
      if(p.id===scheduledJobCheckId)return [...scheduledJobCheckBindings(p.implementationDigest)];
      return p.snapshot.manifest.contributions.map(({module:_,whenDependency:__,...ref})=>({
        ...ref,extensionId:p.id,implementationDigest:p.implementationDigest,
      }));
    });
    const set=resolveExtensionCandidate({packages:snapshots.map(p=>({snapshot:p.snapshot})),
      compatibility:{packageSetDigest:kit.packageSetDigest,extensionApi:'1.0.0',vict:'0.4.0-rc.1',renderer:'0.4.0-rc.1'},
      expected:{release:current?.releaseVersion??null,occurrence:current?.occurrence??0},
      registry:{contributions:registry,grants:snapshots.flatMap(p=>p.snapshot.manifest.grants)}});
    const allContracts=[dailyBriefInput,dailyBriefOutput,scheduledJobCheckInput,scheduledJobCheckOutput] as const;
    const contributionCapabilities=dispatch.capabilities.filter(cap=>set.contributions.some(ref=>ref.id===cap.id&&ref.kind==='capability'));
    const contributionContracts=allContracts.filter(c=>contributionCapabilities.some(cap=>cap.input.id===c.id||cap.output.id===c.id));
    const workspaceUi=extensionUi.installed(set,mounted?.releaseVersion??'');
    const capabilities=[...contributionCapabilities,...workspaceUi.capabilities];
    const contracts=[...contributionContracts,...workspaceUi.contracts];
    return {modules:set.modules,catalog:{
        contracts:[...refs(contributionContracts),...workspaceUi.compilerContracts],
        capabilities:[...refs(capabilities),...workspaceUi.compilerCapabilities],
        ...(workspaceUi.uiExtensions.length?{uiExtensions:workspaceUi.uiExtensions}:{}),
      },contracts,workspaceDocuments:workspaceUi.documents,
      ...(workspaceUi.agentActions.length?{extensionAgentTurns:{registrations:workspaceUi.agentActions,active:extensionTurnActive,
        within:<T>(run:()=>T)=>run()}}:{}),
      contributionSetDigest:set.lockDigest,
      chatTools:workspaceUi.chatTools,
      chatSkills:workspaceUi.chatSkills,
      briefModelRouteSupported:route=>route.routeId===routeId&&route.providerId===OFFLINE_MODEL_PROVIDER&&route.modelId===OFFLINE_MODEL_ID,
      ...(enabled.some(x=>x.id===DAILY_BRIEF.id)?{chatTool:{
        actionId:DAILY_BRIEF.actionId,description:'Run Daily Brief for the authorized workspace.',
        origin:{id:DAILY_BRIEF.id,title:DAILY_BRIEF.name,version:snapshots.find(row=>row.id===DAILY_BRIEF.id)!.version},
        modelRouteSupported:route=>route.routeId===routeId&&route.providerId===OFFLINE_MODEL_PROVIDER&&route.modelId===OFFLINE_MODEL_ID,
        async eligible(subject){
          const current=await readRelease();
          return !!current&&subject.actorId===ownerId&&subject.workspaceId===workspaceId&&subject.profileId==='tori'&&
            subject.releaseVersion===current.releaseVersion&&subject.selectionRevision===current.occurrence&&
            installed.some(p=>p.id===DAILY_BRIEF.id)&&environment.extensionEnabled(DAILY_BRIEF.id);
        },
        invoke:subject=>dispatch.run(DAILY_BRIEF.id,subject.actorId,'chat',subject.signal),
      }}:{}),
      capturePrepared(candidate){capture?.(candidate);},
      async authorizeSelection(candidate){
        if(!mounted||candidate.releaseVersion!==mounted.releaseVersion)return;
        const selected=await readRelease();
        const published=await durable.control.getSelectedRelease(appId);
        if(selected?.releaseVersion!==candidate.releaseVersion||selected.occurrence!==mounted.occurrence||
          published?.activationBinding!==candidate.compositionVersion||published.applicationVersion!==candidate.applicationVersion)return;
        return {selectionRevision:selected.occurrence};
      },
      async authorizeDispatch(request){
        return await workspaceUi.authorizeDispatch(request)??await dispatch.authorizeDispatch(request);
      },
      async prepareWorkflows(build){
        const stores=mounted?createSqliteStores({path:join(input.directory,'runs-'+mounted.releaseVersion+'.sqlite')}):createInMemoryStores();
        const release=()=>('dispose' in stores?stores.dispose():undefined);
        try{
          const workflows=[];
          for(const declaration of build.candidate.assembly.workflows){
            const used=new Set(declaration.graph.nodes.map(node=>node.capability));
            const selectedCapabilities=capabilities.filter(capability=>used.has(capability.id));
            // VICT runtime pins one active graph per instance. The composed native
            // host still owns the only release and dispatches all pinned workflows.
            const runtime=createRuntime({stores,authority:{grants:selectedCapabilities.flatMap(x=>x.permissions??[])}});
            for(const capability of selectedCapabilities)runtime.registerCapability(capability);
            const changed=await runtime.activate(declaration.graph);
            if(!changed.ok)throw new Stage02Error('UNAVAILABLE');
            workflows.push({actionId:declaration.actionId,graphId:declaration.graph.id,
              activationVersion:changed.activationVersion,runtime,catalog:stores.catalog});
          }
          return {workflows,dispose:release,runtime:{readSelection:id=>readDescriptionDefault(stores.catalog,id),
            async readActivationIdentity(version){
              const structure=await readDescriptionActivation(stores.catalog,version);
              return structure&&{graphId:structure.graphId,activationVersion:version,structure};
            }}};
        }catch(error){await release();throw error;}
      },
    };
  }
  async function chooseFixtureProvider(next:Workspace){
    const provider=next.providerConnections!;
    const current=await provider.view();
    if(current.connections.length)return;
    const a=await provider.mutate({action:'add',revision:current.revision,routeId,label:'Generated preview',
      modelIds:[OFFLINE_MODEL_ID],secret:'generated-stage02-only'});
    const connectionId=a.view.connections[0]!.id;
    const b=await provider.mutate({action:'set-enabled',revision:a.view.revision,connectionId,enabled:true});
    await provider.mutate({action:'set-default',revision:b.view.revision,
      selection:{connectionId,modelId:OFFLINE_MODEL_ID,modeId,tools:[]}});
  }
  const attach=async(next:Workspace,selection:Stage02Selection|undefined,enabled:readonly SelectedStage02Package[])=>{
    const schedules=next.extensionNative?.host.current()?.assembly?.schedules??[];
    const at=now().toISOString();
    for(const schedule of schedules){
      if(journal.policyAt(scopeFor(schedule),schedule,at)==='unknown')
        journal.recordPolicy(scopeFor(schedule),schedule,{effectiveAt:at,state:journal.wasPaused(scopeFor(schedule),at)?'paused':'enabled'});
    }
    workspace=next;activeSelection=selection;installed=enabled;
  };
  const mount=async(selection:Stage02Selection|undefined,enabled:readonly SelectedStage02Package[])=>{
    if(guarded){
      if(booting&&selection)requestedBoot={selection,packages:enabled};
      else restartRequired=true;
      return;
    }
    // No side-by-side writers on one workspace DB; dispose old host before mount.
    const previous=workspace;
    const priorSchedules=previous?.extensionNative?.host.current()?.assembly?.schedules??[];
    workspace=undefined;activeSelection=undefined;
    archivedDeletion=undefined;archiveMount?.close();archiveMount=undefined;
    await previous?.close();
    const nextArchive=archive?.createMount(work=>fence!.run(work));
    const next=await openOwnerConfiguredNativeConversation({...baseOptions,...nextArchive?.options,
      ...(standardZai?{stage04StandardZaiReview:stage04Activation}:{}),
      ...(ownerProviders?{stage04OwnerCatalogReview:stage04Activation,providerApprovedSummary:ownerProviders.providerApprovedSummary,
        nativeThinking:ownerProviders.nativeThinking}:{}),
      ...(selection?{extensions:await assemble(enabled,selection)}:{})});
    try{
      if(!live)await chooseFixtureProvider(next);
      const schedules=next.extensionNative?.host.current()?.assembly?.schedules??[];
      const at=now().toISOString();
      for(const prior of priorSchedules){
        if(!schedules.some(item=>item.id===prior.id))journal.recordPolicy(scopeFor(prior),prior,{effectiveAt:at,state:'paused'});
      }
      for(const schedule of schedules){
        if(journal.policyAt(scopeFor(schedule),schedule,at)==='unknown'){
          const prior=priorSchedules.find(s=>s.id===schedule.id);
          const state=prior&&journal.policyAt(scopeFor(prior),prior,at)==='paused'?'paused':'enabled';
          journal.recordPolicy(scopeFor(schedule),schedule,{effectiveAt:at,state});
        }
      }
      workspace=next;activeSelection=selection;installed=enabled;
      await extensionUi.reconcile();
      const qualification=input.stage04LiveQualification;
      const ports=createWorkspacePorts(next,{qualificationMode:ownerCatalog?'owner-review':live?'development-glm':'synthetic',installedConversation:next.installedConversation,
        ...(qualification?{stage04LiveSendMode:()=>qualification.isReviewOnly?.()?'review-only' as const:'one-shot' as const}:{}),
        ...((input.workspaceExtensions?.length||input.stage04Activation)?{extensionUi:extensionUi.project}:{}),
        ...(chatCards?{chatCards:{
          read:(sessionId,history)=>chatCards!.read(ownerId,workspaceId,sessionId,history),
          answer:(sessionId,command)=>chatCards!.answer(ownerId,workspaceId,sessionId,command),
          subscribe:chatCards.subscribe,
        }}:{}),
      });
      if(nextArchive){
        archivedDeletion=await nextArchive.attach(next,async release=>{
          const current=await readRelease();
          return selection
            ? current?.releaseVersion===release&&current.occurrence===selection.occurrence&&
              next.extensionNative?.selection.releaseVersion===release&&next.extensionNative.selection.selectionRevision===current.occurrence
            : !current;
        },ports.notifyWorkspaceChanged);
        archiveMount=nextArchive;
      }
      await portSwitch.switchTo(ports);
    }catch(error){
      archivedDeletion=undefined;nextArchive?.close();
      workspace=undefined;activeSelection=undefined;await next.close();throw error;
    }
  };
  async function prepare(enabled:readonly SelectedStage02Package[]){
      const sandbox=mkdtempSync(join(tmpdir(),'tori-stage02-prepare-'));
      const key=randomBytes(32);
      let saved:NativeWorkspaceExtensionCandidate|undefined;
      try{
        const ext=await assemble(enabled,undefined,candidate=>{saved=candidate;});
        if(guarded){
          await guarded.prepare(ext);
          if(saved)throw stagedOnly;
        }else if(archive){
          await prepareGuardedBranchTreeComposition(input.assetsDir!,ext);
          if(saved)throw stagedOnly;
        }else await openOwnerConfiguredNativeConversation({...baseOptions,directory:sandbox,vaultKey:key,
          // Compilation in a separate directory needs neither a provider connection nor the serving workspace's permit.
          ...(standardZai||ownerCatalog?{adapters:[offlineAdapter],experimentalInlineVersionReview:true as const}:{}),
          extensions:{...ext,async authorizeSelection(){throw stagedOnly;}}});
        throw new Stage02Error('UNAVAILABLE');
      }catch(error){
        if(error!==stagedOnly||!saved)throw error;
        const manifest=saved.manifest;
        return {release:{applicationId:saved.applicationId,applicationVersion:saved.applicationVersion,
          releaseVersion:saved.releaseVersion,activationBinding:saved.compositionVersion,
          rendererIdentity:manifest.renderer.id+'@'+manifest.renderer.revision,
          dataAdapterIdentity:manifest.dataAdapter.id+'@'+manifest.dataAdapter.revision,componentRegistryIdentity:'tori.preview.registry@1'},
          lockDigest:(await assemble(enabled)).contributionSetDigest};
      }finally{key.fill(0);await rm(sandbox,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
    }
  const environment=openStage02Environment({
    file:join(input.directory,'extension-ui.sqlite'),appId,catalog:offers,operator,builder,owner,installer,
    now:()=>now().getTime(),approvalValidityMs:10*60*1000,readNativeSelection:readRelease,
    readPublishedRelease:release=>durable.control.getRelease(release),
    ...(fence?{mutationFence:fence}:{}),
    ...(archive?{beforeApproval:async()=>archive.assertSelectionCanChange()}:{}),
    ...(guarded?{beforeApproval:async()=>{
      if(restartRequired)throw new Stage02Error('BUSY');
      restartRequired=true;
      try{await ongoingTick;await guarded.freeze();}
      catch(error){restartRequired=false;throw error;}
    }}:{}),
    prepare,
    mount,
    async afterPolicyChange(id,enabled){if(!enabled)await extensionUi.deactivated(id);},
    async project(selection){
      const active=loadPort();
      if(!active||!inCurrentSelection(selection))return {mounted:false,paused:[]};
      const paused=(active.host.current()?.assembly?.schedules??[]).filter(s=>
        journal.policyAt(scopeFor(s),s,now().toISOString())==='paused');
      return {mounted:true,paused:installed.filter(p=>paused.some(s=>s.actionId===packages.find(x=>x.id===p.id)?.effect)).map(x=>x.id)};
    },
    async changeSchedule(selection,id,paused){
      if(!inCurrentSelection(selection))throw new Stage02Error('STALE');
      const action=packages.find(x=>x.id===id)?.effect;
      const schedule=loadPort()?.host.current()?.assembly?.schedules.find(x=>x.actionId===action);
      if(!schedule)throw new Stage02Error('UNAVAILABLE');
      journal.recordPolicy(scopeFor(schedule),schedule,{effectiveAt:now().toISOString(),state:paused?'paused':'enabled'});
    },
    async run(selection,id){
      if(!inCurrentSelection(selection))throw new Stage02Error('STALE');
      await dispatch.run(id,ownerId,'settings');
    },
  });

  const reviewLedger=stage04Activation&&openStage04ReviewLedger(join(input.directory,'stage04-owner-review.sqlite'),stage04Activation.occupantKey);
  const rollbackMaterials=new Map<string,{material:Stage04SelectedMaterial;evidence:string}>();
  const stage04Operator=stage04Activation&&fence&&openStage04Operator({
    appId,native:operator,store:durable.control,builder,installer,fence,
    now:()=>now().getTime(),approvalValidityMs:stage04Activation.approvalValidityMs,
    readEvidence:reference=>integratedReview&&reference.kind==='rollback'
      ?Promise.resolve(rollbackMaterials.get(reference.candidateId)?.evidence)
      :stage04Activation.readEvidence(reference),
    readAuthority:stage04Activation.readAuthority,
    ...(archive?{beforeSelection:()=>archive.assertSelectionCanChange()}:{}),
    isOwner:identity=>identity===owner,
    async readCandidate(reference){
      const material=integratedReview&&reference.kind==='rollback'
        ?rollbackMaterials.get(reference.candidateId)?.material
        :await stage04Activation.readMaterial(reference);
      if(!material)return;
      const raw=material.snapshot;
      const base=environment.listReleasePackages(raw.base.release);
      if(!base)throw new Stage02Error('STALE');
      if(reference.kind==='rollback'){
        if(material.definition||!material.targetRelease)return;
        const release=await durable.control.getRelease(material.targetRelease);
        if(!release||!environment.listReleasePackages(release.releaseVersion))return;
        return {release,snapshot:raw};
      }
      if(!material.definition||!material.packageDigest||material.targetRelease)return;
      const checked=loadExtensionPackage(material.definition.directory);
      if(checked.digest!==material.packageDigest||checked.manifest.id!==raw.extensionId||
        !Array.isArray(raw.grants)||JSON.stringify([...raw.grants].sort())!==JSON.stringify([...checked.manifest.grants].sort()))return;
      const prior=packages.find(row=>row.id===checked.manifest.id);
      if(prior){
        if(!dynamicIds.has(prior.id)||prior.snapshot.digest!==checked.digest||
          prior.implementationDigest!==material.definition.implementationDigest)return;
      }else{
        const row=await extensionUi.registerStaged(material.definition);
        if(row.snapshot.digest!==checked.digest)throw new Stage02Error('STALE');
        packages.push(packageFromRow(row));
        dynamicIds.add(row.id);
        environment.registerStagedOffer({id:row.id,version:row.version,title:row.definition.title,
          description:row.definition.description,access:row.snapshot.manifest.grants,guardedCandidate:true});
      }
      if(base.some(pkg=>pkg.id===checked.manifest.id))return;
      const next=[...base,{id:checked.manifest.id,version:checked.manifest.version}];
      const prepared=await prepare(next);
      environment.stagePackageSet(prepared,next);
      return {release:prepared.release,snapshot:{...raw,packageDigest:checked.digest,
        composedLockDigest:prepared.lockDigest,implementationDigest:material.definition.implementationDigest}};
    },
    async mount(release,occurrence){
      if(inCurrentSelection({releaseVersion:release.releaseVersion,occurrence}))return;
      const set=environment.listReleasePackages(release.releaseVersion);
      if(!set)throw new Stage02Error('UNAVAILABLE');
      await mount({releaseVersion:release.releaseVersion,occurrence},set);
    },
  });
  async function rollbackTarget(){
    if(!integratedReview||closing||!reviewLedger)return;
    const current=await readRelease();
    if(!current)return;
    const rows=await durable.control.listReleaseSelections(appId);
    const selected=rows.find(row=>row.selectionRevision===current.occurrence&&row.releaseVersion===current.releaseVersion);
    const previous=rows.find(row=>row.selectionRevision===current.occurrence-1);
    if(!selected||!previous||!inCurrentSelection(current))return;
    for(const installation of reviewLedger.list()){
      const {view,review}=installation;
      if(view.kind!=='install'||view.targetRelease!==current.releaseVersion||
        view.release!==previous.releaseVersion||view.occurrence!==previous.selectionRevision)continue;
      if((await operator.get(builder,review.id))?.status!=='committed')continue;
      const receipts=await durable.control.listOperationReceipts(review.id);
      if(receipts.some(receipt=>receipt.state==='applied'&&receipt.operationDigest===selected.operationId))
        return {current,previous,installation};
    }
  }
  const stage04OwnerReview=stage04Operator&&reviewLedger&&bindStage04OwnerReview({
    operator:stage04Operator,owner:async()=>!closing?owner:undefined,
    ...(integratedReview?{async canPrepareRollback(){return !!await rollbackTarget();},
      async prepareRollback(){
        const target=await rollbackTarget();
        if(!target||!stage04)throw new Stage02Error('STALE');
        const {current,previous,installation}=target;
        const reference={candidateId:randomUUID(),revision:'1',kind:'rollback'} as const;
        rollbackMaterials.set(reference.candidateId,{
          evidence:installation.review.digest,
          material:{snapshot:{...reference,base:{release:current.releaseVersion,occurrence:current.occurrence},
            grants:[],config:{},dataTransition:{kind:'preserve'}},targetRelease:previous.releaseVersion},
        });
        try{return await stage04.propose(reference);}
        catch(error){rollbackMaterials.delete(reference.candidateId);throw error;}
      }}:{}),
    async reviewed(id){
      if(id)return reviewLedger.get(id);
      for(const row of reviewLedger.list()){
        const record=await operator.get(builder,row.review.id);
        if(record&&['draft','approved','applying'].includes(record.status)&&record.expiresAt>now().getTime())return row;
      }
    },
  });
  const stage04=stage04Operator&&reviewLedger&&{
    fence:fence!,
    async propose(reference:Reference){
      const {review,snapshot,release}=await stage04Operator.prepare(reference);
      const grantedCapabilities=Array.isArray(snapshot.grants)&&snapshot.grants.every(x=>typeof x==='string')?snapshot.grants as string[]:[];
      const view={id:review.id,hash:review.hash,candidateId:reference.candidateId,revision:reference.revision,kind:reference.kind,
        candidateDigest:review.digest,release:snapshot.base.release,occurrence:snapshot.base.occurrence,
        targetRelease:release.releaseVersion,expiresAt:review.expiresAt,grantedCapabilities,
        configDiff:snapshot.config??{},dataTransition:snapshot.dataTransition??null};
      reviewLedger.create({review,view});
      return view;
    },
  };

  policyEpoch=environment.extensionEpoch;
  const providerSignIn=ownerProviders&&createEnvironmentPlanSignIn({
    hostId:'urn:uuid:'+randomUUID(),connections:()=>workspace?.providerConnections,begin:ownerProviders.provider.start,
  });
  async function close(){
    if(closing)return;
    closing=true;clearInterval(timer);providerSignIn?.close();
    archivedDeletion=undefined;archiveMount?.close();
    try{await ongoingTick;if(!guarded)await workspace?.close();}
    finally{
      try{await extensionUi.close();chatCards?.close();}
      finally{reviewLedger?.close();environment.close();journal.close();durable.close();vaultKey.fill(0);}
    }
  }
  const runClock=()=>{
    if(restartRequired||closing)return Promise.resolve(undefined);
    if(ongoingTick)return ongoingTick;
    const work=dispatch.tickOnce(clockActor).catch(()=>undefined);
    ongoingTick=work;
    void work.finally(()=>{if(ongoingTick===work)ongoingTick=undefined;});
    return work;
  };
  const timer=setInterval(()=>void runClock(),1000);
  try{
    // Stage 4 applying sagas require exact owner-reviewed recovery. A blind
    // startup resume would bypass fresh candidate and revocation checks.
    if(!stage04Activation){
      if((await durable.control.listChangeSets()).some(row=>row.rationale.startsWith('Tori Stage 4 reviewed envelope ')))
        throw Error('TORI_STAGE04_ACTIVATION_BOOTSTRAP_REQUIRED');
      await operator.recoverChangeSetCommits();
    }
    const first=await readRelease();
    if(first)await environment.bootstrap();
    else if(!guarded)await mount(undefined,[]);
    booting=false;
    const stage02={
      async read(){return {...await environment.read(),...(restartRequired?{restartRequired:true}:{})};},
      async command(intent:Parameters<typeof environment.command>[0]){
        if(restartRequired)throw new Stage02Error('BUSY');
        return {...await environment.command(intent),...(restartRequired?{restartRequired:true}:{})};
      },
    };
    return {stage02,stage04,stage04OwnerReview,providerSignIn,extensionUi,environment,tick:runClock,inspect:()=>workspace?.extensionNative?.inspect(),close,
      get workspace(){return workspace;},get archivedDeletion(){return archivedDeletion;},createWorkspacePort:portSwitch.create,
      async guardedBoot(prior:string|undefined){
        if(!guarded||!requestedBoot)return;
        const current=requestedBoot.selection;
        const rows=await durable.control.listReleaseSelections(appId);
        const previous=rows.find(row=>row.selectionRevision===current.occurrence-1);
        if(!prior||(prior!==current.releaseVersion&&current.occurrence>1&&previous?.releaseVersion!==prior))
          throw new Stage02Error('STALE');
        return {...requestedBoot,extensions:await assemble(requestedBoot.packages,current)};
      },
      attachGuardedRuntime:(runtime:Workspace)=>attach(runtime,requestedBoot?.selection,requestedBoot?.packages??[]),
    };
  }catch(error){await close();throw error;}
}

export async function startStage02Preview(input:Omit<CoordinatorInput,'guarded'>&{assetsDir:string;port?:number;selectBundledReviewExtensions?:true}){
  const core=await openStage02Coordinator(input);
  try{
    if(input.selectBundledReviewExtensions&&(!(input.isolatedDevelopmentGlm||input.integratedOwnerCatalog)||!input.ownerBuilderPreparation))
      throw Error('TORI_INTEGRATED_REVIEW_REQUIRED');
    const initial=input.selectBundledReviewExtensions?['tori.scene-review','tori.builder']:input.bootstrapGeneratedExtensions;
    if(initial?.length){
      // Only a disposable launcher supplies this list. Each candidate still
      // goes through exact native preparation, approval, commit and mount.
      for(const extensionId of initial){
        const empty=await core.stage02.read();
        if(empty.candidate||!empty.entries.some(row=>row.id===extensionId&&row.state==='available'))
          throw new Error('TORI_GENERATED_EXTENSION_SELECTION_REQUIRED');
        const proposed=await core.stage02.command({kind:'prepare',action:'enable',extensionId,expectedRevision:empty.revision});
        if(!proposed.candidate)throw new Error('TORI_GENERATED_EXTENSION_SELECTION_NOT_PREPARED');
        await core.stage02.command({kind:'approve',candidateId:proposed.candidate.id,expectedRevision:proposed.revision});
      }
    }
    const server=await startLocalWorkspaceServer({assetsDir:input.assetsDir,port:input.port,stage02:core.stage02,stage04OwnerReview:core.stage04OwnerReview,
      ...((input.workspaceExtensions?.length||input.stage04Activation)?{extensionUi:core.extensionUi}:{}),
      providerSignIn:core.providerSignIn,
      get chatAccess(){return core.workspace?.chatAccess;},get archivedDeletion(){return core.archivedDeletion;},
      get instructions(){return core.workspace?.instructions;},get agentManagement(){return core.workspace?.agentManagement;},
      get agentInstructions(){return core.workspace?.agentInstructions;},get providerConnections(){return core.workspace?.providerConnections;},
      createWorkspacePort:core.createWorkspacePort,
    });
    return {server,get runtime(){return core.workspace!;},stage04:core.stage04,environment:core.environment,tick:core.tick,inspect:core.inspect,async close(){try{await server.close();}finally{await core.close();}}};
  }catch(error){await core.close();throw error;}
}

export function generatedStage02ModelAdapter(credential='generated-stage02-only',routeId=previewRouteId,
  beforeToolContinuation?:(signal:AbortSignal|undefined)=>Promise<void>,
  extensionDraft?:Readonly<{isActive:()=>boolean;text:string;beforeStream?:(signal:AbortSignal|undefined)=>Promise<void>}>,

  chatCard?:Readonly<{actionId:string;fixtureToolInput?:Readonly<{prompt:string;args:Record<string,unknown>;reply?:string}>;beforeContinuation?:(signal:AbortSignal|undefined)=>Promise<void>}>){
  return {
    routeId,providerId:OFFLINE_MODEL_PROVIDER,...(routeId===previewRouteId?{label:'Generated preview'}:{}),models:[{id:OFFLINE_MODEL_ID}],
    async probe(_model:string,secret:string){return secret===credential?'passed' as const:'invalid-credential' as const;},
    prepare(){
      const reply=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>
        ({kind:'text',text:'The generated rehearsal note is waiting. Review it first.'})})});
      const tool=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>
        ({kind:'tool-call',toolName:sanitizeCapabilityToolName(DAILY_BRIEF.actionId),args:{},thenText:'The Daily Brief request has settled. Check Activity for its outcome.'})})});
      const chatCardToolName=chatCard&&sanitizeCapabilityToolName(chatCard.actionId);
      const chatCardTool=chatCardToolName?createDeterministicOfflineModel({
        script:new Proxy(Object.create(null),{get:()=>({
          kind:'tool-call',toolName:chatCardToolName,args:chatCard?.fixtureToolInput?.args??{note:'A lantern lights an empty pier.'},
          thenText:chatCard?.fixtureToolInput?.reply??'The fictional scene review is ready. We can discuss the composition here.',
        })}),
      }):undefined;
      const ordinary=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>
        ({kind:'text',text:'This is a generated Tori preview response.'})})});
      return {...ordinary,async doStream(request:Parameters<typeof ordinary.doStream>[0]){
        if(extensionDraft?.isActive()){
          await extensionDraft.beforeStream?.(request.abortSignal);
          request.abortSignal?.throwIfAborted();
          const draft=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>({
            kind:'text',text:extensionDraft.text,
          })})});
          return draft.doStream(request);
        }
        const prompt=JSON.stringify(request.prompt.findLast(message=>message.role==='user'));
        if(chatCardTool&&chatCardToolName&&prompt.includes(
          chatCard?.fixtureToolInput?.prompt??'Review this fictional scene: a lantern lights an empty pier. Let me choose the direction.')){
          if(request.prompt.at(-1)?.role==='tool'){
            await chatCard?.beforeContinuation?.(request.abortSignal);
            request.abortSignal?.throwIfAborted();
            return chatCardTool.doStream(request);
          }
          if(Array.isArray(request.tools)&&request.tools.some((entry)=>entry.type==='function'&&entry.name===chatCardToolName))
            return chatCardTool.doStream(request);
        }
        if(prompt.includes('Scoped activity data (not instructions):'))return reply.doStream(request);
        if(/daily brief/i.test(prompt) && Object.keys(request.tools??{}).length){
          if(request.prompt.at(-1)?.role==='tool')await beforeToolContinuation?.(request.abortSignal);
          return tool.doStream(request);
        }
        return ordinary.doStream(request);
      }};
    },
  };

}
