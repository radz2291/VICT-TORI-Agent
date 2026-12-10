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
import {Stage02Error} from './stage02-http.ts';
import {createSceneReviewRuntime,SCENE_REVIEW_ACTIONS} from './scene-review-runtime.ts';
import {openSceneReviewStore} from '../workspace/scene-review-store.ts';
import {createSceneReviewDraft,sceneDraftAuthoringCatalog,SCENE_DRAFT_ACTIONS} from './scene-review-draft.ts';
import {openSceneReviewDraftStore} from '../workspace/scene-review-draft-store.ts';
import {createStage03ArtifactDomain,sceneArtifactCompilerContracts,SCENE_ARTIFACT_ACTIONS} from './stage03-artifacts.ts';
import {openSceneArtifactStore} from '../workspace/scene-artifacts.ts';
import {loadSceneReviewDescriptors,sceneReviewAuthoringContracts,type SceneReviewPreviewPort} from './scene-review-preview-port.ts';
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
  routeId:string;
  prepare(extensions:NativeWorkspaceExtensions):Promise<void>;
  freeze():Promise<void>;
}>;
type CoordinatorInput={directory:string;vaultKey:Uint8Array;now?:()=>Date;guarded?:GuardedComposition;
  sceneReview?:Readonly<{questionLifetimeMs:number;bootstrapGeneratedSelection?:true;
    beforeDraftStream?:(signal:AbortSignal|undefined)=>Promise<void>;
  }>};
export async function openStage02Coordinator(input:CoordinatorInput){
  if(input.guarded&&input.sceneReview)throw new Error('TORI_SCENE_REVIEW_GENERATED_ONLY');
  const sceneReviewDescriptors=input.sceneReview?await loadSceneReviewDescriptors():undefined;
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
  const packages=[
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
  const portSwitch=createStage02PreviewPorts();
  const loadPort=()=> {
    const ext=workspace?.extensionNative;
    return !closing&&!restartRequired&&ext&&activeSelection&&ext.selection.selectionRevision===activeSelection.occurrence&&
      ext.selection.releaseVersion===activeSelection.releaseVersion?
      {selection:activeSelection,generation:ext.selection.generation,workspaceId,appId,host:ext.host}:undefined;
  };
  const sceneReviewStore=input.sceneReview?openSceneReviewStore(join(input.directory,'scene-review.sqlite'),{
    questionLifetimeMs:input.sceneReview.questionLifetimeMs,now:()=>now().getTime(),
  }):undefined;
  const authorizeSceneSession=(actorId:string,workspaceId:string,sessionId:string)=>
    workspace?.extensionNative?.readSceneReviewSession?.({actorId,workspaceId,sessionId});
  const sceneReview=sceneReviewStore?createSceneReviewRuntime({store:sceneReviewStore,current:loadPort,
    authorizeSession:authorizeSceneSession,
  }):undefined;
  const draftScope=new AsyncLocalStorage<true>();
  const activeDraft=()=>draftScope.getStore()===true;
  const artifactStore=sceneReview?openSceneArtifactStore(join(input.directory,'scene-artifacts.sqlite'),
    {now:()=>now().getTime()}):undefined;
  const draftStore=sceneReview?openSceneReviewDraftStore(join(input.directory,'scene-drafts.sqlite')):undefined;
  const sceneArtifacts=artifactStore?createStage03ArtifactDomain({store:artifactStore,current:loadPort,
    authorizeSession:authorizeSceneSession}):undefined;
  const sceneDraft=sceneReviewStore&&draftStore&&sceneArtifacts?createSceneReviewDraft({
    store:draftStore,question:sceneReviewStore,current:loadPort,authorizeSession:authorizeSceneSession,
    async start(sessionId,text,pin){
      const start=workspace?.startSceneReviewTurn;
      if(!start)throw new Error('TORI_SCENE_DRAFT_UNAVAILABLE');
      return start(sessionId,text,pin);
    },
    async stop(sessionId,turnId){
      if(!workspace)throw new Error('TORI_SCENE_DRAFT_UNAVAILABLE');
      return workspace.stop(sessionId,turnId);
    },
    async getTurn(sessionId,turnId){return workspace?.readSceneReviewTurn?.(sessionId,turnId);},
    async resultText(sessionId,turnId){
      const rows=(await workspace?.history(sessionId)??[]).filter(row=>row.role==='assistant'&&row.replyToRun===turnId&&!row.completion);
      return rows.length===1?rows[0]!.text:undefined;
    },
    async commitDraft(draft){
      const result=await sceneArtifacts.commitDraft(draft);
      if(!result.ok)throw new Error('TORI_SCENE_ARTIFACT_UNAVAILABLE');
      return result;
    },
  }):undefined;
  async function artifactReference(sessionId:string,runId?:string){
    if(!sceneArtifacts)return;
    const ref=runId?await sceneArtifacts.findForRun(ownerId,workspaceId,sessionId,runId):
      await sceneArtifacts.latest(ownerId,workspaceId,sessionId);
    if(!ref.ok)return;
    const result=await sceneArtifacts.read(ownerId,workspaceId,sessionId,ref.artifactId);
    return result.ok?{id:result.artifact.id,title:result.artifact.title,revision:result.artifact.headRevision}:undefined;
  }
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

  const offlineAdapter=generatedStage02ModelAdapter(undefined,undefined,undefined,sceneDraft?{
    isActive:activeDraft,beforeStream:input.sceneReview?.beforeDraftStream,
  }:undefined);
  const baseOptions={directory:input.directory,vaultKey,sharedConversation:true,
    experimentalInlineVersionReview:true as const,modeId,adapters:[offlineAdapter]};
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
      compatibility:{packageSetDigest:kit.packageSetDigest,extensionApi:'1.0.0',vict:'0.4.0-rc.1',renderer:'0.4.0-rc.1'},
      expected:{release:current?.releaseVersion??null,occurrence:current?.occurrence??0},
      registry:{contributions:registry,grants:snapshots.flatMap(p=>p.snapshot.manifest.grants)}});
    const allContracts=[dailyBriefInput,dailyBriefOutput,scheduledJobCheckInput,scheduledJobCheckOutput] as const;
    const contributionCapabilities=dispatch.capabilities.filter(cap=>set.contributions.some(ref=>ref.id===cap.id&&ref.kind==='capability'));
    const contributionContracts=allContracts.filter(c=>contributionCapabilities.some(cap=>cap.input.id===c.id||cap.output.id===c.id));
    const capabilities=[...contributionCapabilities,...(sceneReview?.capabilities??[]),...(sceneArtifacts?.capabilities??[])];
    const contracts=[...contributionContracts,...(sceneReview?.contracts??[]),...(sceneDraft?.contracts??[]),...(sceneArtifacts?.contracts??[])];
    return {modules:set.modules,catalog:{
        contracts:[...refs(contributionContracts),...sceneReviewAuthoringContracts(sceneReview),
          ...(sceneDraft?sceneDraftAuthoringCatalog.contracts.map(ref=>({...ref,
            ...(ref.id===SCENE_DRAFT_ACTIONS['draft-start']+'.input'?{presentationFields:{originRunId:'string'}}:
              ref.id===SCENE_DRAFT_ACTIONS['draft-stop']+'.input'?{presentationFields:{originRunId:'string',turnId:'string'}}:{})})):[]),
          ...(sceneArtifacts?sceneArtifactCompilerContracts:[])],
        capabilities:[...refs(capabilities),...(sceneDraft?sceneDraftAuthoringCatalog.capabilities:[])],
        ...(sceneReviewDescriptors?{uiExtensions:sceneReviewDescriptors}:{}),
      },contracts,...(sceneReview?{sceneReview:true as const}:{}),
      ...(sceneDraft?{sceneDraft:{registrations:sceneDraft.registrations,active:activeDraft,
        within:<T>(run:()=>T)=>draftScope.run(true,run)}}:{}),
      contributionSetDigest:set.lockDigest,
      briefModelRouteSupported:route=>route.routeId===routeId&&route.providerId===OFFLINE_MODEL_PROVIDER&&route.modelId===OFFLINE_MODEL_ID,
      ...(enabled.some(x=>x.id===DAILY_BRIEF.id)?{chatTool:{
        actionId:DAILY_BRIEF.actionId,description:'Run Daily Brief for the authorized workspace.',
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
      authorizeDispatch(request){
        if(sceneReview&&(request.request.actionId===SCENE_REVIEW_ACTIONS.start||request.request.actionId===SCENE_REVIEW_ACTIONS.answer))
          return sceneReview.authorizeDispatch(request);
        if(sceneDraft&&Object.values(SCENE_DRAFT_ACTIONS).some(id=>id===request.request.actionId))
          return sceneDraft.authorizeDispatch(request);
        if(sceneArtifacts&&Object.values(SCENE_ARTIFACT_ACTIONS).some(id=>id===request.request.actionId))
          return sceneArtifacts.authorizeDispatch(request);
        return dispatch.authorizeDispatch(request);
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
    await previous?.close();
    const next=await openOwnerConfiguredNativeConversation({...baseOptions,
      ...(selection?{extensions:await assemble(enabled,selection)}:{})});
    try{
      await chooseFixtureProvider(next);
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
      await sceneDraft?.reconcile();
      await portSwitch.switchTo(createWorkspacePorts(next,{qualificationMode:'synthetic',installedConversation:next.installedConversation,
        ...(sceneArtifacts?{sceneReviewArtifact:artifactReference}:{})}));
    }catch(error){workspace=undefined;activeSelection=undefined;await next.close();throw error;}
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
          dataAdapterIdentity:manifest.dataAdapter.id+'@'+manifest.dataAdapter.revision,componentRegistryIdentity:'tori.preview.registry@1'},
          lockDigest:(await assemble(enabled)).contributionSetDigest};
      }finally{key.fill(0);await rm(sandbox,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
    },
    mount,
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

  async function close(){
    if(closing)return;
    closing=true;clearInterval(timer);
    try{await ongoingTick;if(!guarded)await workspace?.close();}
    finally{
      try{await sceneDraft?.close();}
      finally{draftStore?.close();artifactStore?.close();sceneReviewStore?.close();environment.close();journal.close();durable.close();vaultKey.fill(0);}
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
        if(restartRequired)throw new Stage02Error('BUSY');
        return {...await environment.command(intent),...(restartRequired?{restartRequired:true}:{})};
      },
    };
    const sceneReviewPort:SceneReviewPreviewPort|undefined=sceneReview?{
      async read(sessionId){
        const mounted=loadPort();
        const document=await workspace?.extensionNative?.readSceneReviewDocument?.();
        if(!mounted||!document||document.release.selectionOccurrence!==mounted.generation)return;
        const projection=await sceneReview.read(ownerId,workspaceId,sessionId);
        const current=loadPort();
        if(!projection||!current||current.host!==mounted.host||current.selection.occurrence!==mounted.selection.occurrence)return;
        const draft=projection.run?.state==='completed'&&await sceneDraft?.read(ownerId,workspaceId,sessionId,projection.run.id);
        const artifact=projection.run?.id&&await artifactReference(sessionId,projection.run.id);
        const artifactDocument=artifact&&await workspace?.extensionNative?.readSceneReviewDocument?.('brief');
        if(loadPort()?.host!==mounted.host)return;
        return {release:document.release,document,projection:{...projection,...(draft?{draft}:{}),...(artifact?{artifact}:{})},
          ...(artifactDocument?{artifactDocument}:{})};
      },
      async dispatch(sessionId,command){
        const mounted=loadPort();
        const artifactAction=command.intent.action==='save-brief'||command.intent.action==='observe-brief';
        const document=await workspace?.extensionNative?.readSceneReviewDocument?.(artifactAction?'brief':'run');
        const current=loadPort();
        if(!mounted||!document||!current||current.host!==mounted.host||current.selection.occurrence!==mounted.selection.occurrence)
          return {ok:false,code:'UNAVAILABLE'};
        const {release,intent}=command;
        if(document.release.applicationVersion!==release.applicationVersion||
          document.release.selectionOccurrence!==release.selectionOccurrence||
          document.release.uiSourceDigest!==release.uiSourceDigest)
          return {ok:false,code:'STALE_RELEASE'};
        if(intent.sessionId!==sessionId)return {ok:false,code:'DENIED'};
        if(intent.action==='save-brief'||intent.action==='observe-brief')
          return sceneArtifacts?.dispatch(ownerId,workspaceId,intent)??{ok:false,code:'UNAVAILABLE'};
        if(intent.action==='draft-start'||intent.action==='draft-stop')
          return sceneDraft?.dispatch(ownerId,workspaceId,intent)??{ok:false,code:'UNAVAILABLE'};
        const result=await sceneReview.dispatch(ownerId,workspaceId,intent);
        return result.ok?{ok:true}:result;
      },
      readArtifact:(sessionId,artifactId,revision)=>sceneArtifacts?.read(ownerId,workspaceId,sessionId,artifactId,revision)
        ??Promise.resolve({ok:false,code:'ARTIFACT_UNAVAILABLE'}),
      readChanges:(sessionId,artifactId,cursor)=>sceneArtifacts?.changes(ownerId,workspaceId,sessionId,artifactId,cursor)
        ??Promise.resolve({ok:false,code:'ARTIFACT_UNAVAILABLE'}),
    }:undefined;
    return {stage02,sceneReviewPort,environment,tick:runClock,inspect:()=>workspace?.extensionNative?.inspect(),close,
      get workspace(){return workspace;},createWorkspacePort:portSwitch.create,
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
    if(input.sceneReview?.bootstrapGeneratedSelection){
      // Fresh generated data only, through the existing VICT operator path.
      // Daily Brief is a composition fixture, not a Scene Review grant.
      const empty=await core.stage02.read();
      if(empty.candidate||empty.entries.some(row=>row.state!=='available'))
        throw new Error('TORI_SCENE_REVIEW_FRESH_SELECTION_REQUIRED');
      const proposed=await core.stage02.command({kind:'prepare',action:'enable',extensionId:DAILY_BRIEF.id,
        expectedRevision:empty.revision});
      if(!proposed.candidate)throw new Error('TORI_SCENE_REVIEW_SELECTION_NOT_PREPARED');
      await core.stage02.command({kind:'approve',candidateId:proposed.candidate.id,expectedRevision:proposed.revision});
    }
    const server=await startLocalWorkspaceServer({assetsDir:input.assetsDir,port:input.port,stage02:core.stage02,sceneReview:core.sceneReviewPort,
      get instructions(){return core.workspace?.instructions;},get agentManagement(){return core.workspace?.agentManagement;},
      get agentInstructions(){return core.workspace?.agentInstructions;},get providerConnections(){return core.workspace?.providerConnections;},
      createWorkspacePort:core.createWorkspacePort,
    });
    return {server,environment:core.environment,tick:core.tick,inspect:core.inspect,async close(){try{await server.close();}finally{await core.close();}}};
  }catch(error){await core.close();throw error;}
}

export function generatedStage02ModelAdapter(credential='generated-stage02-only',routeId=previewRouteId,
  beforeToolContinuation?:(signal:AbortSignal|undefined)=>Promise<void>,
  sceneDraft?:Readonly<{isActive:()=>boolean;beforeStream?:(signal:AbortSignal|undefined)=>Promise<void>}>,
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
        if(sceneDraft?.isActive()){
          await sceneDraft.beforeStream?.(request.abortSignal);
          request.abortSignal?.throwIfAborted();
          const draft=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>({
            kind:'text',text:'Proposed revision: keep the scene’s key subject visible, then widen the frame to reveal the setting. No edit has been made.',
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
