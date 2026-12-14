import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {loadExtensionPackage,resolveExtensionCandidate} from '../src/extensions/index.ts';
import {openStage02Coordinator} from '../src/host/stage02-preview.ts';
import {startLocalWorkspaceServer} from '../src/host/local-http.ts';
import {Stage02Error} from '../src/host/stage02-http.ts';
import {openBuilder,briefContract,extensionId} from '../extensions/builder/adapter.ts';
import {canonical,digest} from '../src/stage04/worker/program.mjs';
import {runStage04Worker} from '../src/stage04/worker/isolate.mjs';
import {createStage04QualificationHandoff,stage04ProposalBinding} from '../src/stage04/live/host-qualification.ts';
import {stage04QualificationRoute} from '../src/stage04/live/proposal-permit.ts';
import {readWindowsWorkerPolicy} from '../src/stage04/worker/windows-helper/policy.mjs';
import {createInteractivePreviews} from '../src/stage04/builder/interactive.ts';
import {openDetachedForm} from '../src/stage04/builder/detached.ts';
import {CandidateStaging,readStagedCandidate} from '../src/stage04/builder/staging.mjs';

const program={version:1,fields:{brief:{codec:'text',required:true}},output:{brief:'brief'},
  effect:{kind:'candidate.prepare',resource:stage04ProposalBinding.resource}};
const recipe={slug:'film-practice-log',title:'Film Practice Log',description:'Track fictional filmmaking practice and lessons.',
  fields:[{name:'practicedDate',label:'Practice date',codec:'date',required:true,role:'group-date'},
    {name:'practiced',label:'What I practiced',codec:'text',required:true},
    {name:'worked',label:'What worked and why',codec:'text',required:true},
    {name:'nextExperiment',label:'Next experiment',codec:'text',required:true,role:'next-step'},
    {name:'project',label:'Scene or project',codec:'text',required:false},
    {name:'sourceLink',label:'Source link',codec:'https',required:false}]};
const prompt='Build a Film Practice Log as a preview only; do not install it. Call the builder tool using exactly this fictional typed brief: '+canonical(recipe);
const unavailable=()=>Error('TORI_STAGE04_LIVE_LAUNCH_NOT_READY');
const capturePin=(path:string)=>({path,digest:'sha256:'+createHash('sha256').update(readFileSync(path)).digest('hex')});
const bin=(name:string)=>capturePin(execFileSync('which',[name],{encoding:'utf8'}).trim());
type Core=Awaited<ReturnType<typeof openStage02Coordinator>>;

export async function openStage04LiveGlmPreview(assetsDir:string, options:Readonly<{
  /** Launcher-owned dedicated persistent ledger, not part of the disposable app or a credential store. */
  permitLedger?:DatabaseSync;
  windowsWorkerDirectory?:string;
}>={}){
  const windows=process.platform==='win32';
  if(!windows&&process.platform!=='linux')throw unavailable();
  const brief=briefContract.parse(recipe);
  if(!brief.ok)throw unavailable();
  const inputs={brief:canonical(brief.value)};
  const workerPolicy=windows?readWindowsWorkerPolicy(options.windowsWorkerDirectory):{unshare:bin('unshare'),bwrap:bin('bwrap'),prlimit:bin('prlimit'),node:capturePin(process.execPath),
    libraries:[...new Set(execFileSync('ldd',[process.execPath],{encoding:'utf8'}).match(/\/lib(?:64)?\/[^\s]+/gu))].map(capturePin),
    cpuSeconds:3,addressBytes:1073741824,openFiles:64,wallMs:8000,heapMiB:64,messageBytes:262144};
  // Validate the selected native worker before opening a Settings handoff.
  // No provider call, no credentials, no catalog activation or effect commit.
  const isolated=await runStage04Worker({program,inputs,policy:workerPolicy});
  if(isolated.programDigest!==digest(program)||isolated.inputDigest!==digest(inputs))throw unavailable();
  const packageSetDigest=JSON.parse(execFileSync(process.execPath,
    ['scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json'],{encoding:'utf8'})).packageSetDigest;
  const assets=resolve(assetsDir);
  let closing=false;
  let savedTrial:Readonly<{runId:string;recordId:string}>|undefined;
  const trials=windows?createInteractivePreviews({
    validityMs:15*60*1000,
    async open(candidate,scope,signal){
      const packet=readStagedCandidate(directory,candidate,scope,()=>closing?'stale':'allow');
      if(!packet)throw Error('BUILDER_PREVIEW_STALE');
      return openDetachedForm(packet,{assetsDir:assets,workerPolicy,historyPageSize:10,onRecord:record=>{savedTrial=record;}},signal);
    },
  }):undefined;
  const builder=openBuilder({workerPolicy,authorPolicy:{wallMs:10000,messageBytes:512*1024},packageSetDigest,
    ...(trials?{previewForm:trials.handle}:{}),
    // The historical one-shot receipt uses its original exact replay route.
    fixtureRoute:route=>route.routeId===stage04QualificationRoute.routeId&&route.providerId===stage04QualificationRoute.providerId&&
      route.modelId===stage04QualificationRoute.modelId});
  const snapshot=loadExtensionPackage(builder.directory);
  const composition=resolveExtensionCandidate({packages:[{snapshot}],
    compatibility:{packageSetDigest,extensionApi:'1.0.0',vict:'0.4.0-rc.1',renderer:'0.4.0-rc.1'},
    expected:{release:null,occurrence:0},
    registry:{contributions:snapshot.manifest.contributions.map(({module,whenDependency,...ref})=>({...ref,
      extensionId,implementationDigest:builder.implementationDigest})),grants:snapshot.manifest.grants}});
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-glm-'));
  const key=randomBytes(32);
  let database:DatabaseSync|undefined,core:Core|undefined;
  let hostIdentity:Readonly<{actorId:string;workspaceId:string}>|undefined;
  try{
    // Cold/offline preflight is deliberately never armable. The trusted
    // operator supplies the same dedicated consent ledger across launches.
    if(!options.permitLedger)database=new DatabaseSync(':memory:');
    const handoff=createStage04QualificationHandoff(options.permitLedger??database!,windows?isolated:undefined);
    core=await openStage02Coordinator({directory,vaultKey:key,isolatedDevelopmentGlm:true,
      stage04LiveQualification:handoff.qualification,
      workspaceExtensions:[{...builder,open(host){
        hostIdentity=Object.freeze({actorId:host.ownerActorId,workspaceId:host.workspaceId});
        return builder.open(host);
      }}],
    });
    const c=core;
    let armed=false;
    const server=await startLocalWorkspaceServer({assetsDir:assets,createWorkspacePort:c.createWorkspacePort,
      extensionUi:c.extensionUi,
      stage02:{read:c.stage02.read,async command(intent){
        if(armed)throw new Stage02Error('DENIED');
        if(intent.kind==='prepare'){
          if(intent.action!=='enable'||intent.extensionId!==extensionId)throw new Stage02Error('DENIED');
        }else if(intent.kind==='approve'||intent.kind==='withdraw'){
          const view=await c.stage02.read();
          if(view.candidate?.id!==intent.candidateId)throw new Stage02Error('DENIED');
        }else throw new Stage02Error('DENIED');
        return c.stage02.command(intent);
      }},
      get providerConnections(){
        const port=c.workspace?.providerConnections;
        return port&&{...port,async mutate(raw){
          const command=raw as {action?:string};
          if(armed||!['add','set-enabled','set-default','remove'].includes(command?.action??''))throw new Stage02Error('DENIED');
          return port.mutate(raw);
        }};
      },
    });
    return Object.freeze({
      /** Host owner-browser handoff only. Do not log or relay its bearer. */
      server,
      async readiness(){
        const workspace=c.workspace,settings=await workspace?.providerConnections?.view();
        const connection=settings?.connections.find(item=>item.id===settings.defaultSelection?.connectionId);
        const activation=c.extensionUi.lifecycle.capture(extensionId);
        const selected=activation&&c.environment.listReleasePackages(activation.releaseVersion);
        return {
          configured:settings?.connections.length===1&&connection?.enabled===true&&!connection.endpoint&&
            connection.routeId===stage04QualificationRoute.routeId&&settings.defaultSelection?.modelId===stage04QualificationRoute.modelId&&
            settings.defaultSelection.tools.length===0,
          builderSelected:selected?.length===1&&selected[0]?.id===extensionId&&selected[0].version===snapshot.manifest.version,
          readySession:workspace?.sessions().filter(s=>s.profileId==='tori').length===1,
        };
      },
      async installedBuilder(){
        const view=await c.inspect(),expected=[['action',stage04ProposalBinding.action],['capability',stage04ProposalBinding.effect]];
        return view?.layers.installed.state==='current'&&expected.every(([kind,id])=>
          view.entities.some(row=>row.kind===kind&&row.localId===id&&row.source.state==='matched'));
      },
      /** Trusted host operator only, after user handoff; not an HTTP route. */
      async arm(ownerConsent:Readonly<{receipt:string;expiresAt:number}>){
        if(armed||closing||!hostIdentity||!options.permitLedger)throw unavailable();
        const identity=hostIdentity,workspace=c.workspace,settings=await workspace?.providerConnections?.view();
        const connection=settings?.connections.find(item=>item.id===settings.defaultSelection?.connectionId);
        const activation=c.extensionUi.lifecycle.capture(extensionId),ready=await this.readiness();
        if(!ready.configured||!ready.builderSelected||!ready.readySession||!await this.installedBuilder()||!settings||!connection||!activation||!workspace?.extensionNative)throw unavailable();
        const sessionId=workspace.sessions().find(session=>session.profileId==='tori')!.id;
        const session=await workspace.extensionNative.readExtensionSession({...identity,sessionId});
        if(!session||(await workspace.history(sessionId)).length||!await c.extensionUi.lifecycle.authorizes(activation))throw unavailable();
        if(settings.revision!==(await workspace.providerConnections?.view())?.revision||workspace!==c.workspace||closing)throw unavailable();
        handoff.arm({consentReference:ownerConsent.receipt,expiresAt:ownerConsent.expiresAt,expectedPrompt:prompt,expectedInput:brief.value,
          scope:{...identity,...stage04QualificationRoute,sessionId,threadId:session.threadId,settingsRevision:String(settings.revision),
            providerConnectionId:connection.id,releaseVersion:activation.releaseVersion,selectionRevision:activation.selectionOccurrence,
            extensionEpoch:JSON.stringify([activation.releaseVersion,activation.selectionOccurrence,activation.epoch]),
            capabilityId:stage04ProposalBinding.action,capabilityRevision:stage04ProposalBinding.revision,packageDigest:composition.lockDigest,
            proposalResource:stage04ProposalBinding.resource,programDigest:digest(program),brokerInputDigest:digest(inputs)},
        });
        armed=true;
        return {prompt};
      },
      /** Trusted, sanitized read-back after the live run settles. */
      async evidence(){
        const identity=hostIdentity, selected=c.extensionUi.lifecycle.capture(extensionId);
        if(!armed||closing||!identity||!selected||!await c.extensionUi.lifecycle.authorizes(selected))return;
        const db=new DatabaseSync(join(directory,'stage04-worker.sqlite'),{readOnly:true});
        try{
          const proposal=db.prepare('SELECT operation,binding,receipt FROM tori_worker_commit_v1 '+
            'WHERE actor=? AND workspace=? AND extension=? AND action=? AND kind=?').all(
              identity.actorId,identity.workspaceId,extensionId,stage04ProposalBinding.action,'candidate.prepare');
          if(proposal.length!==1)return;
          const row=proposal[0]!,binding=JSON.parse(String(row.binding)),receipt=JSON.parse(String(row.receipt));
          const control=createSqliteAgentControlStores({path:join(directory,'switch-control.sqlite')});
          const stages=new CandidateStaging(join(directory,'stage04-staging.sqlite'));
          try{
            const invocation=await control.invocations.getInvocationByIdempotencyKey(String(row.operation));
            if(invocation?.status!=='completed'||invocation.capabilityId!==stage04ProposalBinding.action||
              invocation.capabilityRevision!==stage04ProposalBinding.revision||
              invocation.approvalDisposition!=='host-policy-write-without-separate-approval')return;
            const turn=await control.turns.getTurn(invocation.turnId),admission=turn?.admission;
            if(turn?.status!=='completed'||admission?.providerId!==stage04QualificationRoute.providerId||
              admission.modelId!==stage04QualificationRoute.modelId||admission.applicationReleaseVersion!==selected.releaseVersion||
              admission.releaseSelectionRevision!==selected.selectionOccurrence)return;
            const packet=stages.read(identity,binding.proposalId,binding.candidateRevision,
              ()=>c.extensionUi.lifecycle.isCurrent(selected)?'allow':'stale');
            if(!packet||packet.envelope.base.release!==selected.releaseVersion||
              packet.envelope.base.occurrence!==selected.selectionOccurrence||receipt.nativeRunId!==binding.nativeRunId)return;
            return {route:stage04QualificationRoute,turnId:turn.turnId,invocationId:invocation.invocationId,
              runId:binding.nativeRunId,receiptId:receipt.receiptId,candidateId:packet.envelope.candidateId,
              revision:packet.envelope.revision,treeDigest:packet.envelope.treeDigest,
              release:selected.releaseVersion,occurrence:selected.selectionOccurrence,trial:savedTrial,
              generatedSelected:c.environment.listReleasePackages(selected.releaseVersion).some(pkg=>pkg.id===packet.envelope.extensionId)};
          }finally{try{stages.close();}finally{control.close();}}
        }finally{db.close();}
      },
      async close(){
        if(closing)return;
        closing=true;
        handoff.qualification.revoke();
        try{await Promise.all([server.close(),trials?.close()]);}finally{
          try{await c.close();}finally{database?.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
        }
      },
    });
  }catch(error){
    try{await core?.close();}finally{database?.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
    throw error;
  }finally{key.fill(0);}
}

async function check(assets:string){
  const preview=await openStage04LiveGlmPreview(assets,{windowsWorkerDirectory:process.env.TORI_STAGE04_WINDOWS_WORKER});
  try{
    assert.equal((await fetch(preview.server.origin+'/api/environment/connections')).status,401);
    const auth=await fetch(preview.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(auth.status,303);
    const cookie=auth.headers.getSetCookie()[0]!.split(';')[0]!;
    const origin=preview.server.origin;
    const headers={cookie,origin,'content-type':'application/json'};
    const owner=await fetch(origin+'/api/environment/connections',{headers});
    assert.equal(owner.status,200);
    const settings=await owner.json();
    assert.deepEqual(settings.connections,[]);
    assert.equal(settings.routes.length,1);
    assert.equal(settings.routes[0].id,stage04QualificationRoute.routeId);
    const env='/api/environment/extensions';
    const readExtensions=async()=>await (await fetch(origin+env,{headers})).json();
    const change=async(command:object)=>{
      const current=await readExtensions();
      return fetch(origin+env,{method:'POST',headers,body:JSON.stringify({...command,expectedRevision:current.revision})});
    };
    assert.equal((await change({kind:'prepare',action:'enable',extensionId:'tori.film-practice-log'})).ok,false);
    // Emulate the authenticated owner Settings actions in a fresh fixture, not
    // startup automation. This selects only the pre-reviewed BUILDER.
    const proposed=await change({kind:'prepare',action:'enable',extensionId});
    assert.equal(proposed.status,200);
    const {candidate}=await proposed.json();
    assert.ok(candidate?.id);
    assert.equal((await change({kind:'approve',candidateId:candidate.id})).status,200);
    assert.deepEqual(await preview.readiness(),{configured:false,builderSelected:true,readySession:true});
    assert.equal(await preview.installedBuilder(),true);
    const workspace=await (await fetch(origin+'/api/workspace',{headers})).json();
    const p=workspace.nativeConversation.projection;
    const attempt=await fetch(origin+'/api/workspace',{method:'POST',headers,body:JSON.stringify({
      action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text:prompt,
    })});
    assert.equal(attempt.status,409,'unconfigured live send must not start');
    assert.equal((await attempt.json()).error,'CONVERSATION_ACTION_UNAVAILABLE');
    const after=await (await fetch(origin+'/api/workspace',{headers})).json();
    assert.equal(after.nativeConversation.projection.activeRunId,null);
    await assert.rejects(preview.arm({receipt:'synthetic-preflight-never-armed',expiresAt:Date.now()+30000}),/NOT_READY/);
    console.log(JSON.stringify({isolated:true,settings:'reachable',connections:0,builderSettingsSelection:true,unconfiguredSend:'denied',armed:false,providerRequests:0}));
  }finally{await preview.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [mode,assets,...rest]=process.argv.slice(2);
  if(mode!=='--check-offline'||!assets||rest.length)throw Error('Run --check-offline <compiled-assets>; use the exported owner handoff for the approved live proposal.');
  await check(assets);
}
