import {openMcpFixtureCatalog,type McpFixtureCatalogOwnerPort} from './mcp-fixture-catalog.ts';
import {fixedMcpInventoryPack,probeFixedMcpInventory} from './fixed-mcp-receipt-pilot.ts';
import {openReviewedMcpConnectionSettings,describeFixedMcpConnection,reviewedMcpConnectionView,reviewedMcpFixtureId,type ReviewedMcpOwnerPort} from './reviewed-mcp-connection.ts';
import {createToolSettingsCatalog,openToolAssignments,type ToolSettingsCatalog,TORI_SCENE_READ_TOOL} from './tool-assignments.ts';
import type {DatabaseSync} from 'node:sqlite';
import {createChatExtensionCards} from './chat-extension-cards.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {rm} from 'node:fs/promises';
import {existsSync,mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as installedMastra from '@victframework/mastra';
import {composeToolSettingsCatalog,createNativeHelperGrants} from './native-helper-tool-grants.ts';
import type { ToolRelease } from './tool-assignments.ts';
import {createInMemoryStores,createRuntime,readDescriptionActivation,readDescriptionDefault,authenticatedActorContext,type ActorScope} from '@victframework/runtime';
import {createSqliteAgentControlStores,createSqliteStores} from '@victframework/store-sqlite';
import {ControlPlaneService,createControlPlaneSandboxSimulator} from '@victframework/control';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER,createDeterministicOfflineModel,sanitizeCapabilityToolName} from '@victframework/mastra';
import type {NativeScheduleDeclaration} from '@victframework/application';
import {loadExtensionPackage,resolveExtensionCandidate,type RegisteredContribution} from '../extensions/index.ts';
import {openWorkspaceStore} from '../workspace/store.ts';
import {createWorkspacePorts} from './workspace-projection.ts';
import {startLocalWorkspaceServer} from './local-http.ts';
import {openOwnerConfiguredNativeConversation,type NativeWorkspaceExtensions,type NativeWorkspaceExtensionCandidate,type NativeChatModelAdmission} from './native-fixture.ts';
import {openStage02Environment,type Stage02Selection,type SelectedStage02Package} from './stage02-environment.ts';
import {openStage02ScheduleJournal} from './stage02-schedule-journal.ts';
import {createStage02Dispatch} from './stage02-dispatch.ts';
import {createStage02PreviewPorts} from './stage02-preview-ports.ts';
import {stage03DevelopmentGlm,stage03DevelopmentProvider} from './stage03-development-provider.ts';
import {Stage02Error} from './stage02-http.ts';
import {openWorkspaceExtensions} from './workspace-extensions.ts';
import type {ExtensionActivation,TrustedWorkspaceExtension} from '../extensions/ui-contract.ts';
import {summarizeInStage02Model,type SelectedStage02Model} from './stage02-model.ts';
import {DAILY_BRIEF,dailyBriefChatTool,dailyBriefInput,dailyBriefOutput,type DailyBriefModelRequest} from '../../extensions/daily-brief/daily-brief.ts';
import {scheduledJobCheckBindings,scheduledJobCheckId,scheduledJobCheckActionId,scheduledJobCheckInput,scheduledJobCheckOutput} from '../../extensions/scheduled-job-check/capability.ts';

const appId='tori.stage01-native-conversation',previewRouteId='stage02-generated-preview',modeId='chat-only';
const ownerId='tori.native.owner',clockActor='tori.stage02.local-clock';
const digest=(path:string)=>'sha256:'+createHash('sha256').update(readFileSync(path)).digest('hex');
const actor=(id:string,scopes:ActorScope[])=>authenticatedActorContext({actorId:id,scopes,createdAt:0,roles:[],status:'active'},id);
type Workspace=Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>;
type ExtensionMount=NonNullable<Workspace['extensionNative']>;
type BriefModelPort=Readonly<{resolveBriefModel?:(input:{actorId:string;workspaceId:string;authorizes:()=>Promise<boolean>;chatModel?:NativeChatModelAdmission})=>Promise<SelectedStage02Model|undefined>}>;
const stagedOnly=new Error('STAGE02_PREVIEW_STAGED_NOT_SELECTED');

/** Opt-in generated local preview, never opened on a serving owner workspace.
 * Effects use the installed VICT renderer/runtime and Mastra fixture model.
 * Nothing in this entry point grants an external provider connection. */
type GuardedComposition=Readonly<{
  routeId:string;
  prepare(extensions:NativeWorkspaceExtensions):Promise<void>;
  freeze():Promise<void>;
}>;
type StandardLocal = Pick<Parameters<typeof openOwnerConfiguredNativeConversation>[0],
  'adapters'|'providerApprovedSummary'|'nativeThinking'|'fileAttachmentStore'|'pngAttachmentStore'|'pdfAttachmentStore'>;
type CoordinatorInput={standardLocal?:StandardLocal; toolAssignmentsDb?:DatabaseSync;directory:string;vaultKey:Uint8Array;now?:()=>Date;guarded?:GuardedComposition;
  workspaceExtensions?:readonly TrustedWorkspaceExtension[];
  staticReadRoutes?:readonly import('./static-extension-read.ts').StaticReadModelRoute[];
  generatedChatCard?:Readonly<{actionId:string;beforeContinuation?:(signal:AbortSignal|undefined)=>Promise<void>}>;
  generatedExtensionModel?:Readonly<{text:string;beforeStream?:(signal:AbortSignal|undefined)=>Promise<void>}>;
  bootstrapGeneratedExtensions?:readonly string[];
  /** Opt-in review only, never select an owner directory. No local secret seeding. */
  isolatedDevelopmentGlm?:true;
};
export async function openStage02Coordinator(input:CoordinatorInput){
  if(input.guarded&&input.workspaceExtensions?.length)throw new Error('TORI_EXTENSION_PREVIEW_LANE_REQUIRED');
  const live=input.isolatedDevelopmentGlm===true;
  const standard=input.standardLocal;
  if(standard&&(live||input.guarded||input.generatedExtensionModel||input.generatedChatCard||input.bootstrapGeneratedExtensions?.length))
    throw Error('TORI_STANDARD_LOCAL_FIXTURE_FORBIDDEN');
  const privateManifest='vendor/r0/manifest.json';
  const manifestPath=standard||existsSync(privateManifest)?privateManifest:'vendor/stage02/manifest.json';
  const disposableMcpPilot=manifestPath===privateManifest&&
    JSON.parse(readFileSync(privateManifest,'utf8')).experimentalProfile==='tori-private-manifest-consumer@1';
  const pinVerifier=disposableMcpPilot?'scripts/verify-mcp-pilot-launch-pins.mjs':'scripts/verify-stage02-package-pins.mjs';
  const kit=JSON.parse(execFileSync(process.execPath,[pinVerifier,manifestPath,'package-lock.json'],
    {encoding:'utf8'})) as {packageSetDigest:string};
  const activeKit=manifestPath===privateManifest?JSON.parse(readFileSync(privateManifest,'utf8')) as {
    frameworkReleaseVersion?:unknown;packages:Array<{name:string;version:string}>;
  }:undefined;
  const installedFramework=activeKit?activeKit.frameworkReleaseVersion:'0.4.0-rc.1';
  if(typeof installedFramework!=='string'||!/^0\.4\.0-(?:rc\.1|r0\.alpha\.[a-f0-9]{8})$/.test(installedFramework)||
     (activeKit&&(installedFramework==='0.4.0-rc.1'||
        !['@victframework/application','@victframework/ui-svelte'].every(name=>
          activeKit.packages.some(pin=>pin.name===name&&pin.version===installedFramework))||
        activeKit.packages.some(pin=>pin.name.startsWith('@victframework/')&&pin.version!==installedFramework))))
    throw Error('TORI_INSTALLED_FRAMEWORK_UNAVAILABLE');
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
  const builtinPackages=[
    {id:DAILY_BRIEF.id,dir:'extensions/daily-brief',effect:DAILY_BRIEF.actionId,adapter:'daily-brief.ts',
      title:'Daily Brief',description:'Summarizes approved workspace activity.',scheduleLabel:'08:30 MYT daily'},
    {id:DAILY_BRIEF.id,dir:'extensions/daily-brief/releases/1.1.1',effect:DAILY_BRIEF.actionId,adapter:'daily-brief.ts',adapterRoot:'extensions/daily-brief',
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
  let toolCatalog:ToolSettingsCatalog|undefined, selectionChanging=false;
  let helpers:ReturnType<typeof createNativeHelperGrants>|undefined;
  let helperAuthority:(()=>Readonly<ToolRelease & {stillAuthorized():Promise<boolean>}>|undefined)|undefined;
  const features=installedMastra as {governedToolSearchTools?:readonly string[];governedSkillToolNames?:readonly string[]};
  const supportsHelper=(group:'discovery'|'skills')=>group==='discovery'?
    features.governedToolSearchTools?.join(',')==='search_tools,load_tool':
    features.governedSkillToolNames?.join(',')==='search_skills,load_skill,skill_read';
  const toolProfiles=()=>[{id:'tori',title:'Tori',available:true},{id:'tori.reviewer',title:'Reviewer',available:true}];
  const toolStore=standard&&input.toolAssignmentsDb?openToolAssignments(input.toolAssignmentsDb,workspaceId):undefined;
  const sceneExtensionId='tori.scene-review';
  let installed:readonly SelectedStage02Package[]=[];
  let closing=false;
  let activeStaticReads:NonNullable<NativeWorkspaceExtensions['staticReads']>=[];
  const portSwitch=createStage02PreviewPorts();
  const loadPort=()=> {
    const ext=workspace?.extensionNative;
    return !closing&&!restartRequired&&ext&&activeSelection&&ext.selection.selectionRevision===activeSelection.occurrence&&
      ext.selection.releaseVersion===activeSelection.releaseVersion?
      {selection:activeSelection,generation:ext.selection.generation,workspaceId,appId,host:ext.host}:undefined;
  };
  let review:ReturnType<typeof openReviewedMcpConnectionSettings>|undefined;
  const reviewedScope=()=>{
    const active=loadPort();
    const epoch=policyEpoch?.(reviewedMcpFixtureId);
    if(!active||selectionChanging||epoch===undefined||!installed.some(x=>x.id===reviewedMcpFixtureId))return;
    return {workspace:workspaceId,release:active.selection.releaseVersion,occurrence:active.selection.occurrence,epoch};
  };
  const reviewReceipts=new WeakMap<object,Readonly<{seal:string;stillOwner:()=>boolean}>>();
  const reviewedConnection=()=>{
    const active=review?.snapshot();
    return active&&reviewedMcpConnectionView(active);
  };
  const extensionTurnScope=new AsyncLocalStorage<ExtensionActivation>();
  const extensionTurnActive=()=>!!extensionTurnScope.getStore();
  let policyEpoch:((id:string)=>number|undefined)|undefined;
  let chatCards:ReturnType<typeof createChatExtensionCards>|undefined;
  const authorizeSession=async(actorId:string,workspaceId:string,sessionId:string)=>workspace?.extensionNative?.readExtensionSession({actorId,workspaceId,sessionId});
  const extensionUi=await openWorkspaceExtensions({
    definitions:input.workspaceExtensions??[],staticReadRoutes:input.staticReadRoutes,reviewedMcpConnection:reviewedConnection,directory:input.directory,ownerActorId:ownerId,workspaceId,now,
    mount:loadPort,selected:()=>installed,policyEpoch:id=>policyEpoch?.(id),readSelection:readRelease,
    authorizeSession,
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
  if(standard&&input.toolAssignmentsDb&&extensionUi.rows.some(row=>row.id===reviewedMcpFixtureId&&
    row.staticRead?.actionId===reviewedMcpFixtureId+'.read-checklist'))review=openReviewedMcpConnectionSettings(input.toolAssignmentsDb,workspaceId,{
    current:reviewedScope,
    verifyFreshApproval(receipt,pending){
      if(!receipt||typeof receipt!=='object')return false;
      const verified=reviewReceipts.get(receipt);
      return !!verified&&verified.stillOwner()&&verified.seal===JSON.stringify(pending);
    },
  },()=>now().getTime());
  if(extensionUi.cards.length)chatCards=createChatExtensionCards({
    storePath:join(input.directory,'chat-extension-cards.sqlite'),lifecycle:extensionUi.lifecycle,registrations:extensionUi.cards,
    current:loadPort,authorizeSession,questionLifetimeMs:30*60*1000,now:()=>now().getTime(),
    document:(id,revision)=>workspace?.extensionNative?.readExtensionDocumentSnapshot(id,revision),
  });
  const packages=[...builtinPackages,...extensionUi.rows.map(row=>({
    id:row.id,snapshot:row.snapshot,dir:row.definition.directory,effect:undefined,
    title:row.definition.title,description:row.definition.description,scheduleLabel:undefined,
    implementationDigest:row.implementationDigest,
  }))];
  function scopeFor(s:NativeScheduleDeclaration){return {workspaceId,appId,scheduleId:s.id};}
  function inCurrentSelection(s:Stage02Selection){
    const a=activeSelection;
    return !!a&&s.releaseVersion===a.releaseVersion&&s.occurrence===a.occurrence;
  }
  const dispatch=createStage02Dispatch({
    current:loadPort,now,journal,policyEpoch:id=>environment.extensionEpoch(id),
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
      if(standard){
        const rows=(await environment.read()).activity;
        return rows.filter(row=>row.at>window.since&&row.at<=window.through&&row.status!=='uncertain').map(row=>({
          workspaceId,kind:'run' as const,label:row.title,occurredAt:row.at,
          status:row.status==='paused'?'waiting' as const:row.status as 'completed'|'missed'|'failed',
        }));
      }
      // This is explicitly a generated fixture; never draw from chat transcripts.
      const sample=new Date(Date.parse(window.through)-60000).toISOString();
      return [{workspaceId,kind:'task',label:'Generated rehearsal note',status:'waiting',occurredAt:sample}];
    },
    async summarize(scope,request:DailyBriefModelRequest,runId,authorizes,signal){
      const ext=workspace?.extensionNative as (ExtensionMount&BriefModelPort)|undefined;
      const model=await ext?.resolveBriefModel?.({actorId:ownerId,workspaceId:scope.active.workspaceId,authorizes,chatModel:scope.chatModel});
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

  const offlineAdapter=standard?undefined:generatedStage02ModelAdapter(undefined,undefined,undefined,input.generatedExtensionModel?{
    isActive:extensionTurnActive,...input.generatedExtensionModel,
  }:undefined,input.generatedChatCard);
  const baseOptions={directory:input.directory,vaultKey,sharedConversation:true,modeId,
    ...(standard?{...standard,standardOwnerLocal:true as const,
      assignedSkillHelperRevision(profileId:string,helperName:string,releaseVersion:string,occurrence:number){
        return helpers?.assigned(profileId,helperName,'skills',releaseVersion,occurrence);
      },
      assignedDiscoveryHelperRevision(profileId:string,helperName:string,releaseVersion:string,occurrence:number){
        return helpers?.assigned(profileId,helperName,'discovery',releaseVersion,occurrence);
      },
      assignedToolRevision(profileId:string,toolId:string,nativeRevision:string,releaseVersion:string,occurrence:number){
        const gate=toolCatalog;
        if(!gate||selectionChanging||activeSelection?.releaseVersion!==releaseVersion||activeSelection.occurrence!==occurrence||
          nativeRevision!=='1'||(toolId!==TORI_SCENE_READ_TOOL&&toolId!==DAILY_BRIEF.actionId&&
            !activeStaticReads.some(row=>row.id===toolId&&row.revision===nativeRevision&&row.profiles.some(p=>p===profileId))))return;
        try{
          const view=gate.view(),tool=view.tools.find(row=>row.id===toolId);
          if(tool&&gate.allows({toolId,toolRevision:tool.revision,profileId}))return view.revision;
        }catch{/* Ordinary read capability is unavailable when its authority cannot be read. */}
      },
    }:{
      experimentalInlineVersionReview:live?'approved-development-glm' as const:true as const,
      adapters:[live?stage03DevelopmentProvider():offlineAdapter!],
    })};
  const supportsBrief:(route:Parameters<NonNullable<NativeWorkspaceExtensions['briefModelRouteSupported']>>[0])=>boolean=
    route=>standard?route.providerId!==OFFLINE_MODEL_PROVIDER&&standard.adapters.some(adapter=>
      adapter.routeId===route.routeId&&adapter.providerId===route.providerId&&
      (adapter.normalizeEndpoint!==undefined||adapter.models.some(model=>model.id===route.modelId))):
      route.routeId===routeId&&route.providerId===OFFLINE_MODEL_PROVIDER&&route.modelId===OFFLINE_MODEL_ID;
  // A route that can summarize a brief is not necessarily allowed to expose a
  // workflow tool in chat. Qualify only the exact already-supported GLM route.
  const supportsBriefChat:typeof supportsBrief=route=>{
    if(!standard)return supportsBrief(route);
    const pinned=stage03DevelopmentGlm;
    if(route.routeId!==pinned.routeId||route.providerId!==pinned.providerId||route.modelId!==pinned.modelId)
      return false;
    return standard.adapters.some(adapter=>adapter.routeId===pinned.routeId&&adapter.providerId===pinned.providerId&&
      adapter.models.some(model=>model.id===pinned.modelId)&&adapter.describeModel?.(pinned.modelId)?.nativeTools==='supported');
  };
  const briefChatEpoch=()=>{
    const epoch=policyEpoch?.(DAILY_BRIEF.id);
    return epoch===undefined?undefined:String(epoch);
  };
  const offers=packages.map(p=>({id:p.id,version:p.snapshot.manifest.version,title:p.title,description:p.description,
    scheduleLabel:p.scheduleLabel,access:p.snapshot.manifest.grants}));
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
      compatibility:{packageSetDigest:kit.packageSetDigest,extensionApi:'1.0.0',vict:installedFramework,renderer:installedFramework},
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
      chatTools:workspaceUi.chatTools,staticReads:workspaceUi.staticReads,
      briefModelRouteSupported:supportsBrief,
      ...(enabled.some(x=>x.id===DAILY_BRIEF.id)?{chatTool:{
        actionId:DAILY_BRIEF.actionId,description:'Run Daily Brief for the authorized workspace.',
        modelRouteSupported:supportsBriefChat,
        ...(standard?{bindChatModel:true as const,admissionEpoch:briefChatEpoch}:{}),
        async eligible(subject){
          const current=await readRelease();
          return !!current&&subject.actorId===ownerId&&subject.workspaceId===workspaceId&&(standard||subject.profileId==='tori')&&
            subject.releaseVersion===current.releaseVersion&&subject.selectionRevision===current.occurrence&&
            installed.some(p=>p.id===DAILY_BRIEF.id)&&environment.extensionEnabled(DAILY_BRIEF.id);
        },
        invoke(subject){
          if(standard&&(!subject.chatModel||subject.stillToolCurrent?.()!==true||
            subject.epoch===undefined||subject.epoch!==briefChatEpoch()))throw new Stage02Error('DENIED');
          return dispatch.run(DAILY_BRIEF.id,subject.actorId,'chat',subject.signal,subject.chatModel);
        },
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
    workspace=undefined;activeSelection=undefined;toolCatalog=undefined;helpers=undefined;helperAuthority=undefined;
    await previous?.close();
    const extensions=selection?await assemble(enabled,selection):undefined;
    const next=await openOwnerConfiguredNativeConversation({...baseOptions,...(extensions?{extensions}:{})});
    try{
      if(!live&&!standard)await chooseFixtureProvider(next);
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
      activeStaticReads=extensions?.staticReads??[];
      const helperHost=next as Workspace & {helperCatalogBinding?():Readonly<ToolRelease & {stillAuthorized():Promise<boolean>}>|undefined};
      const helperBinding=helperHost.helperCatalogBinding?.();
      if(standard&&input.toolAssignmentsDb&&helperBinding&&await helperBinding.stillAuthorized()){
        let initializing=true;
        helperAuthority=()=>workspace===next&&!closing&&(initializing||!selectionChanging)?helperHost.helperCatalogBinding?.():undefined;
        helpers=createNativeHelperGrants({db:input.toolAssignmentsDb,workspaceId,frameworkIdentity:kit.packageSetDigest,
          profiles:toolProfiles,supported:supportsHelper,activeSelection:helperAuthority});
        try{helpers.mount();}finally{initializing=false;}
      }
      if(selection&&toolStore&&next.extensionNative){
        const exact={releaseVersion:selection.releaseVersion,occurrence:selection.occurrence};
        const mounted=()=>workspace===next&&!closing&&next.extensionNative?.selection.releaseVersion===exact.releaseVersion&&
          next.extensionNative.selection.selectionRevision===exact.occurrence&&inCurrentSelection(exact);
        const current=await readRelease();
        if(!current||!inCurrentSelection(current)||!mounted())throw Error('TORI_TOOL_SELECTION_UNVERIFIED');
        toolStore.observeSelection(exact,mounted);
        const scene=packages.find(p=>p.id===sceneExtensionId&&enabled.some(entry=>entry.id===p.id&&entry.version===p.snapshot.manifest.version));
        const registered=extensions?.chatTools?.find(tool=>tool.actionId===TORI_SCENE_READ_TOOL);
        const schema=registered?.input?.descriptiveJsonSchema;
        const brief=packages.find(p=>p.id===DAILY_BRIEF.id&&enabled.some(entry=>entry.id===p.id&&entry.version===p.snapshot.manifest.version));
        const briefTool=extensions?.chatTool;

        toolCatalog=createToolSettingsCatalog(toolStore,{selection:exact,stillCurrent:()=>mounted()&&!selectionChanging,
          profiles:toolProfiles,
          tools:()=>[...(scene&&registered&&schema&&typeof schema==='object'?[{
            id:registered.actionId,revision:'1@'+scene.snapshot.digest+'@'+scene.implementationDigest,
            title:'Scene Review',description:registered.description,source:'Scene Review',effect:'read',inputSchema:schema,
            available:!!extensionUi.lifecycle.capture(sceneExtensionId)} as const]:[]),
            ...(brief&&briefTool?.actionId===DAILY_BRIEF.actionId?[{
              id:briefTool.actionId,revision:'1@'+brief.snapshot.digest+'@'+brief.implementationDigest,
              title:'Daily Brief',description:'Read approved workspace activity and summarize it using the selected chat provider; save a result in Activity.',
              source:'Daily Brief',effect:'read',inputSchema:dailyBriefChatTool.inputSchema,
              available:environment.extensionEnabled(DAILY_BRIEF.id)} as const]:[]),
            ...activeStaticReads.map(row=>({id:row.id,revision:row.revision+'@'+row.digest+(row.extensionId===reviewedMcpFixtureId?'@'+(reviewedConnection()?.revision??'review-required'):''),title:row.title,
              description:row.description,source:row.title,effect:'read' as const,inputSchema:row.inputSchema,
              profileIds:row.profiles,available:!!extensionUi.lifecycle.capture(row.extensionId)&&
                (row.extensionId!==reviewedMcpFixtureId||!!reviewedConnection())}))],
        });
      }
      await extensionUi.reconcile();
      await portSwitch.switchTo(createWorkspacePorts(next,{...(standard?{}:{qualificationMode:live?'development-glm' as const:'synthetic' as const}),installedConversation:next.installedConversation,
        ...(input.workspaceExtensions?.length?{extensionUi:extensionUi.project}:{}),
        ...(chatCards?{chatCards:{
          read:(sessionId,history)=>chatCards!.read(ownerId,workspaceId,sessionId,history),
          answer:(sessionId,command)=>chatCards!.answer(ownerId,workspaceId,sessionId,command),
          subscribe:chatCards.subscribe,
        }}:{}),
      }));
    }catch(error){workspace=undefined;activeSelection=undefined;toolCatalog=undefined;helpers=undefined;helperAuthority=undefined;await next.close();throw error;}
  };
  const environment=openStage02Environment({
    file:join(input.directory,'extension-ui.sqlite'),appId,catalog:offers,operator,builder,owner,installer,
    now:()=>now().getTime(),approvalValidityMs:10*60*1000,readNativeSelection:readRelease,
    readPublishedRelease:release=>durable.control.getRelease(release),
    ...(guarded?{beforeApproval:async()=>{
      if(restartRequired)throw new Stage02Error('BUSY');
      restartRequired=true;
      try{await ongoingTick;await guarded.freeze();}
      catch(error){restartRequired=false;throw error;}
    }}:{}),
    async prepare(enabled){
      const sandbox=mkdtempSync(join(tmpdir(),'tori-stage02-prepare-'));
      const key=randomBytes(32);
      let saved:NativeWorkspaceExtensionCandidate|undefined;
      try{
        const ext=await assemble(enabled,undefined,candidate=>{saved=candidate;});
        if(guarded){
          await guarded.prepare(ext);
          if(saved)throw stagedOnly;
        }else await openOwnerConfiguredNativeConversation({...baseOptions,directory:sandbox,vaultKey:key,
          extensions:{...ext,async authorizeSelection(){throw stagedOnly;}}});
        throw new Stage02Error('UNAVAILABLE');
      }catch(error){
        if(error!==stagedOnly||!saved)throw error;
        const manifest=saved.manifest;
        return {release:{applicationId:saved.applicationId,applicationVersion:saved.applicationVersion,
          releaseVersion:saved.releaseVersion,activationBinding:saved.compositionVersion,
          rendererIdentity:manifest.renderer.id+'@'+manifest.renderer.revision,
          dataAdapterIdentity:manifest.dataAdapter.id+'@'+manifest.dataAdapter.revision,componentRegistryIdentity:standard?'tori.local.registry@1':'tori.preview.registry@1'},
          lockDigest:(await assemble(enabled)).contributionSetDigest};
      }finally{key.fill(0);await rm(sandbox,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
    },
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

  policyEpoch=environment.extensionEpoch;
  async function close(){
    if(closing)return;
    closing=true;clearInterval(timer);
    try{await ongoingTick;if(!guarded)await workspace?.close();}
    finally{
      try{await extensionUi.close();chatCards?.close();}
      finally{environment.close();journal.close();durable.close();vaultKey.fill(0);}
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
    await operator.recoverChangeSetCommits();
    const first=await readRelease();
    if(first)await environment.bootstrap();
    else if(!guarded)await mount(undefined,[]);
    booting=false;
    const stage02={
      async read(){return {...await environment.read(),...(restartRequired?{restartRequired:true}:{})};},
      async command(intent:Parameters<typeof environment.command>[0]){
        if(restartRequired||selectionChanging)throw new Stage02Error('BUSY');
        if(intent.kind!=='approve')return {...await environment.command(intent),...(restartRequired?{restartRequired:true}:{})};
        selectionChanging=true;
        try{return {...await environment.command(intent),...(restartRequired?{restartRequired:true}:{})};}
        finally{selectionChanging=false;}
      },
    };
    // Optional inventory attached only to the reviewed fixture's validated host instance.
    // It cannot register a model tool or accept commands, URLs, credentials, or server-provided schemas.
    const inventory=review&&input.toolAssignmentsDb?openMcpFixtureCatalog(input.toolAssignmentsDb,workspaceId,[
      {connectionId:'fixture-local-process',title:'Fictional local process',probe:'stdio'},
      {connectionId:'fixture-local-loopback',title:'Fictional local loopback',probe:'loopback'},
    ],{packIdentity:fixedMcpInventoryPack(),now:()=>now().getTime(),currentScope:reviewedScope,async probe(transport){
      const selected=reviewedScope();
      const before=await readRelease();
      if(!selected||before?.releaseVersion!==selected.release||before.occurrence!==selected.occurrence||
        !reviewedScope()||reviewedScope()?.epoch!==selected.epoch)throw new Stage02Error('STALE');
      const result=await probeFixedMcpInventory(transport);
      const after=await readRelease(),fresh=reviewedScope();
      if(!fresh||fresh.release!==selected.release||fresh.occurrence!==selected.occurrence||fresh.epoch!==selected.epoch||
        after?.releaseVersion!==fresh.release||after.occurrence!==fresh.occurrence)throw new Stage02Error('STALE');
      return result;
    }}):undefined;
    const mcpFixtureCatalog: McpFixtureCatalogOwnerPort|undefined=inventory?{
      async read(){return inventory.read();},
      async command(intent,stillOwner){
        const selected=await readRelease(),scope=reviewedScope();
        if(!stillOwner()||!scope||scope.release!==selected?.releaseVersion||scope.occurrence!==selected?.occurrence)
          throw new Stage02Error('DENIED');
        try{return await inventory.command(intent,stillOwner);}
        catch(error){
          if(error instanceof Stage02Error)throw error;
          const code=error instanceof Error?error.message:'';
          switch(code){
            case 'MCP_REVIEW_INVALID':throw new Stage02Error('INVALID');
            case 'MCP_REVIEW_DENIED':throw new Stage02Error('DENIED');
            case 'MCP_REVIEW_STALE':throw new Stage02Error('STALE');
            case 'MCP_REVIEW_BUSY':throw new Stage02Error('BUSY');
            default:throw new Stage02Error('UNAVAILABLE');
          }
        }
      },
    }:undefined;
    const reviewView=()=>{
      const active=review?.snapshot(),pending=review?.pending();
      return {revision:review?.lastRevision()??0,active:active&&describeFixedMcpConnection(active),
        pending:pending&&describeFixedMcpConnection(pending)};
    };
    const reviewedMcpOwner:ReviewedMcpOwnerPort|undefined=review?{
      async read(){return reviewView();},
      async command(intent,stillOwner){
        const durableSelection=await readRelease(),scope=reviewedScope();
        if(!stillOwner()||!scope||scope.release!==durableSelection?.releaseVersion||scope.occurrence!==durableSelection?.occurrence)
          throw new Stage02Error('DENIED');
        try{
          if(intent.kind==='prepare-reviewed-mcp')review.prepare({expectedRevision:intent.expectedRevision,target:intent.target});
          else{
            const pending=review.pending();
            if(pending?.nonce!==intent.candidateId)throw new Stage02Error('STALE');
            const receipt=Object.freeze({});
            reviewReceipts.set(receipt,{seal:JSON.stringify(pending),stillOwner});
            try{review.approve(intent.candidateId,receipt);}finally{reviewReceipts.delete(receipt);}
          }
          return reviewView();
        }catch(error){
          if(error instanceof Stage02Error)throw error;
          const code=error instanceof Error?error.message:'';
          if(code==='MCP_DORMANT_STALE')throw new Stage02Error('STALE');
          if(code==='MCP_DORMANT_INVALID')throw new Stage02Error('INVALID');
          if(code==='MCP_DORMANT_APPROVAL_REQUIRED')throw new Stage02Error('DENIED');
          throw error;
        }
      },
    }:undefined;
    return {stage02,reviewedMcpOwner,mcpFixtureCatalog,extensionUi,environment,tick:runClock,inspect:()=>workspace?.extensionNative?.inspect(),close,
      get workspace(){return workspace;},createWorkspacePort:portSwitch.create,
      async readToolCatalog(){
        const gate=toolCatalog,nativeHelpers=helpers,subject=workspace;
        if((!gate&&!nativeHelpers)||!subject||selectionChanging||closing)return;
        const catalogs:ToolSettingsCatalog[]=[];
        if(gate){
          const current=await readRelease();
          if(!current||!inCurrentSelection(current)||gate!==toolCatalog)return;
          catalogs.push(gate);
        }
        if(nativeHelpers){
          const bound=helperAuthority?.();
          if(!bound||!await bound.stillAuthorized()||nativeHelpers!==helpers)return;
          catalogs.push(nativeHelpers.catalog);
        }
        if(!catalogs.length||subject!==workspace||selectionChanging||closing)return;
        return composeToolSettingsCatalog(catalogs,()=>(toolStore?.revision()??0)+(nativeHelpers?.revision()??0));
      },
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

export async function startStage02Preview(input:Omit<CoordinatorInput,'guarded'>&{assetsDir:string;port?:number}){
  const core=await openStage02Coordinator(input);
  try{
    if(input.bootstrapGeneratedExtensions?.length){
      // Only a disposable launcher supplies this list. Each candidate still
      // goes through exact native preparation, approval, commit and mount.
      for(const extensionId of input.bootstrapGeneratedExtensions){
        const empty=await core.stage02.read();
        if(empty.candidate||!empty.entries.some(row=>row.id===extensionId&&row.state==='available'))
          throw new Error('TORI_GENERATED_EXTENSION_SELECTION_REQUIRED');
        const proposed=await core.stage02.command({kind:'prepare',action:'enable',extensionId,expectedRevision:empty.revision});
        if(!proposed.candidate)throw new Error('TORI_GENERATED_EXTENSION_SELECTION_NOT_PREPARED');
        await core.stage02.command({kind:'approve',candidateId:proposed.candidate.id,expectedRevision:proposed.revision});
      }
    }
    const server=await startLocalWorkspaceServer({assetsDir:input.assetsDir,port:input.port,stage02:core.stage02,
      ...(input.workspaceExtensions?.length?{extensionUi:core.extensionUi}:{}),
      get instructions(){return core.workspace?.instructions;},get agentManagement(){return core.workspace?.agentManagement;},
      get agentInstructions(){return core.workspace?.agentInstructions;},get providerConnections(){return core.workspace?.providerConnections;},
      createWorkspacePort:core.createWorkspacePort,
    });
    return {server,environment:core.environment,tick:core.tick,inspect:core.inspect,async close(){try{await server.close();}finally{await core.close();}}};
  }catch(error){await core.close();throw error;}
}

export function generatedStage02ModelAdapter(credential='generated-stage02-only',routeId=previewRouteId,
  beforeToolContinuation?:(signal:AbortSignal|undefined)=>Promise<void>,
  extensionDraft?:Readonly<{isActive:()=>boolean;text:string;beforeStream?:(signal:AbortSignal|undefined)=>Promise<void>}>,

  chatCard?:Readonly<{actionId:string;beforeContinuation?:(signal:AbortSignal|undefined)=>Promise<void>}>){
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
          kind:'tool-call',toolName:chatCardToolName,args:{note:'A lantern lights an empty pier.'},
          thenText:'The fictional scene review is ready. We can discuss the composition here.',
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
          'Review this fictional scene: a lantern lights an empty pier. Let me choose the direction.')){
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
