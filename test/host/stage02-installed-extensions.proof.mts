import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {stringify} from 'yaml';
import {APPLICATION_RELEASE_SCHEMA,defineContract,neutralJsonContract} from '@victframework/sdk';
import {
  AgentProfileRegistry,authenticatedActorContext,createInMemoryStores,createRuntime,
  readDescriptionActivation,readDescriptionDefault,type ActorScope,
} from '@victframework/runtime';
import {
  computeReleaseVersion,createInMemoryApplicationData,createNativeApplicationHost,createNativeScheduleRunner,
  currentNativeScheduleTick,prepareNativeComposedApplicationAssembly,projectAppInspector,
} from '@victframework/application';
import {ControlPlaneService,createControlPlaneSandboxSimulator} from '@victframework/control';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {loadExtensionPackage,resolveExtensionCandidate,bindCompiledExtensionCandidate} from '../../src/extensions/index.ts';
import {compileExtensionComposition} from '../../src/host/extension-composition.ts';
import {readExtensionSelection} from '../../src/host/extension-selected-release.ts';
import {proposeExtensionRelease} from '../../src/host/extension-release-proposal.ts';

// Explicit opt-in installed candidate proof. Generated data, injected test time,
// real declared workflow/runtime, no network/model, no mutation of serving Tori.
test('one loaded Daily Brief module runs at 08:30 MYT only through its exact approved installed native release',async t=>{
  const root=mkdtempSync(join(tmpdir(),'tori-extension-installed-'));
  const pkg=join(root,'daily-brief');
  mkdirSync(pkg);
  const id='tori.daily-brief',actionId=id+'.run',capabilityId=id+'.summarize',graphId=id+'.workflow';
  const revision='1',tickPermission=id+'.tick',dispatchPermission=id+'.execute';
  const producer={id:id+'.local-clock',revision};
  const input=defineContract({id:id+'.occurrence',revision,expected:'Native occurrence metadata',
    parse(value){
      const fields=['occurrenceKey','scheduledAt','scheduleId','scheduleRevision'] as const;
      if(value&&typeof value==='object'&&Object.keys(value).length===fields.length&&
        fields.every(key=>typeof(value as Record<string,unknown>)[key]==='string')){
        return {ok:true,value:value as Record<(typeof fields)[number],string>};
      }
      return {ok:false,issues:[{code:'invalid_type',path:'(root)',message:'Expected native occurrence metadata'}]};
    },
  });
  const module={
    id:'daily-brief',
    actions:[{id:actionId,revision,kind:'capability',capabilityId,capabilityRevision:revision,
      inputContractId:input.id,inputContractRevision:revision,outputContractId:neutralJsonContract.id,
      outputContractRevision:neutralJsonContract.revision}],
    workflows:[{id:graphId,revision,actionId,agent:{id:'tori',revision},
      graph:{id:graphId,entry:'summarize',nodes:[{id:'summarize',capability:capabilityId}],edges:[]}}],
    triggers:[{id:id+'.schedule',revision,kind:'utc-interval',actionId,intervalSeconds:86400,
      phaseSeconds:1800,windowSeconds:15,permission:tickPermission,producer}],
    contractRefs:[input,neutralJsonContract].map(({id,revision})=>({id,revision})),
    capabilityRefs:[{id:capabilityId,revision}],
    purposes:{['action:'+actionId]:'Summarize the generated workspace activity for the authorized occurrence.'},
  };
  const {packageSetDigest}=JSON.parse(execFileSync(process.execPath,[
    'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
  ],{encoding:'utf8'}));
  const contribution={id:capabilityId,kind:'capability' as const,revision,
    contract:id+'.summarize-contract@1',implementation:id+'.native-summarize@1',effect:'read',scope:'workspace' as const};
  writeFileSync(join(pkg,'extension.yaml'),stringify({format:'tori.extension@1',id,version:'1.0.0',
    requires:{extensionApi:'^1.0',vict:'0.4.0-rc.1',renderer:'0.4.0-rc.1'},modules:['module.yaml'],
    contributions:[{...contribution,module:'module.yaml'}],grants:['workspace.activity.read:tori.daily-brief']}));
  const moduleBytes=stringify(module);
  writeFileSync(join(pkg,'module.yaml'),moduleBytes);
  const resolved=resolveExtensionCandidate({packages:[{snapshot:loadExtensionPackage(pkg)}],
    compatibility:{extensionApi:'1.0.0',vict:'0.4.0-rc.1',renderer:'0.4.0-rc.1',packageSetDigest},
    registry:{grants:['workspace.activity.read:tori.daily-brief'],
      contributions:[{...contribution,extensionId:id,implementationDigest:'sha256:'+'f'.repeat(64)}]},
    expected:{release:null,occurrence:0}});
  const scoped=compileExtensionComposition({baseRoot:'declaration',modules:resolved.modules,catalog:{
    contracts:module.contractRefs,capabilities:module.capabilityRefs,
  }});
  assert.equal(scoped.readSource(scoped.moduleOrigins[0]!.file),moduleBytes);
  const {plan,candidate,sourceEvidence}=scoped.built;
  const assembly=candidate.assembly;
  assert.deepEqual(assembly.agents.map(p=>p.id),['tori','tori.reviewer']);
  assert.deepEqual(assembly.workflows.map(w=>w.actionId),[actionId]);
  assert.equal(assembly.triggers[0]?.phaseSeconds,1800);
  const stores=createSqliteAgentControlStores({path:join(root,'control.sqlite')});
  let db=new DatabaseSync(join(root,'claims.sqlite'));
  t.after(()=>{db.close();stores.close();rmSync(root,{recursive:true,force:true});});
  db.exec('CREATE TABLE native_claim(occurrence_key TEXT NOT NULL PRIMARY KEY)');
  const claims={async claim({occurrenceKey}:{occurrenceKey:string}){
    return db.prepare('INSERT OR IGNORE INTO native_claim VALUES(?)').run(occurrenceKey).changes===1;
  }};
  const executor=createInMemoryStores();
  const runtime=createRuntime({stores:executor,authority:{grants:[dispatchPermission]}});
  const outputs:object[]=[];
  runtime.registerCapability({id:capabilityId,revision,effect:'read',permissions:[dispatchPermission],input,
    output:neutralJsonContract,invoke(value){const result={at:value.scheduledAt,brief:'One generated task is waiting.'};outputs.push(result);return result;}});
  const workflow=assembly.workflows[0]!;
  const activated=await runtime.activate(workflow.graph);
  if(!activated.ok)throw new Error('Native workflow activation was refused');
  const activationVersion=activated.activationVersion;
  const registry=new AgentProfileRegistry();
  const seen=new Set();
  for(const profile of assembly.agents){
    const p=profile.instructions,m=profile.memoryPolicy;
    for(const artifact of [{kind:'instructions' as const,...p,text:'Generated qualification profile'},
      {kind:'memory-policy' as const,...m,config:{lastMessages:4,workingMemory:{enabled:false},semanticRecall:false}}]){
      const key=artifact.kind+'@'+artifact.id+'@'+artifact.revision;
      if(!seen.has(key)){seen.add(key);registry.installArtifacts([artifact]);}
    }
    registry.registerProfile(profile);
  }
  const declaredAgentProfiles=assembly.agents.map(({id,revision})=>({id,revision}));
  const agentActivations=declaredAgentProfiles.map(profile=>registry.activateAgentProfile(profile));
  const renderer={id:'tori.generated-proof',revision,supportedSurfaceRoles:[],render(){throw new Error('Headless proof');}};
  const dataAdapter=createInMemoryApplicationData([],{contracts:[input,neutralJsonContract]});
  const appId=plan.applicationId;
  const prepared=prepareNativeComposedApplicationAssembly({
    contributionSetDigest:resolved.lockDigest,declaredAgentProfiles,agentActivations,
    schedules:assembly.triggers,contractRefs:assembly.contractRefs,capabilityRefs:assembly.capabilityRefs,
    workflowAgents:[{actionId,agent:workflow.agent!}],
    mount:{deploymentRef:'tori-extension-proof',plan,renderer,dataAdapter,contracts:[input,neutralJsonContract],
      workflows:[{actionId,graphId,activationVersion,runtime,catalog:executor.catalog}],
      releaseManifest:{schema:APPLICATION_RELEASE_SCHEMA,applicationId:appId,
        applicationRevision:candidate.declaration.revision,applicationVersion:plan.applicationVersion,
        renderer:{id:renderer.id,revision},dataAdapter:{id:dataAdapter.id,revision:dataAdapter.revision},victCompatibility:'^0.1.0'},
      runtime:{readSelection:graph=>readDescriptionDefault(executor.catalog,graph),
        async readActivationIdentity(version){
          const structure=await readDescriptionActivation(executor.catalog,version);
          return structure?{graphId:structure.graphId,activationVersion:version,structure}:undefined;
        }},
    },
  });
  const activation=prepared.releaseManifest.activation;
  assert.ok(activation?.kind==='references');
  const releaseVersion=computeReleaseVersion(prepared.releaseManifest);
  const binding=bindCompiledExtensionCandidate(resolved,{applicationVersion:plan.applicationVersion,releaseVersion});
  assert.equal(binding.lockDigest,resolved.lockDigest);
  const host=createNativeApplicationHost<string>({appId,alias:'tori-extension-proof',graphIds:[graphId],
    authorize:context=>context==='proof-workspace-worker'?{actor:context,permissions:[dispatchPermission]}:undefined});
  const actor=(id:string,scopes:ActorScope[])=>authenticatedActorContext({actorId:id,roles:[],status:'active',createdAt:0,scopes},id);
  const builder=actor('fixture-builder',['changeset.propose']);
  const owner=actor('fixture-owner',['changeset.approve']);
  const installer=actor('fixture-installer',['release.publish','changeset.commit']);
  let n=0;const key=()=> 'fixture-'+ ++n;
  const operator=new ControlPlaneService({stores,catalog:executor.catalog,clock:()=>1000,
    simulator:createControlPlaneSandboxSimulator({stores,catalog:executor.catalog}),
    ids:{changesetId:key,changesetApprovalId:key,auditId:key,controlRunId:key}});
  const release={applicationId:appId,applicationVersion:plan.applicationVersion,releaseVersion,
    activationBinding:activation.compositionVersion,rendererIdentity:renderer.id+'@'+revision,
    componentRegistryIdentity:'tori.native-proof@1',dataAdapterIdentity:dataAdapter.id+'@'+dataAdapter.revision};
  await operator.publishRelease(installer,release);
  assert.equal(await stores.control.getSelectedRelease(appId),undefined);
  assert.equal(host.current(),undefined);
  const proposed=await proposeExtensionRelease({operator,durable:stores.control,builder,
    candidate:{release,expected:{release:'none',occurrence:'none'}},changesetId:'proof-install-brief',expiresAt:10000});
  const changesetId=proposed.changesetId;
  const validation=await operator.executeChangeSetCheck(builder,{changesetId,kind:'validation'});
  const simulation=await operator.executeChangeSetCheck(builder,{changesetId,kind:'simulation'});
  assert.equal(validation.outcome,'passed');assert.equal(simulation.outcome,'passed');
  await operator.attachValidationEvidence(builder,{changesetId,runId:validation.runId});
  await operator.attachSimulationEvidence(builder,{changesetId,runId:simulation.runId});
  await assert.rejects(operator.decide(builder,{changesetId,decision:'approved'}));
  await operator.decide(owner,{changesetId,decision:'approved'});
  await operator.commit(installer,{changesetId});
  const [occurrence]=await stores.control.listReleaseSelections(appId);
  assert.equal(occurrence?.releaseVersion,releaseVersion);
  assert.equal((await stores.control.getSelectedRelease(appId))?.activationBinding,activation.compositionVersion);
  const selected=await host.publish(prepared,null);
  assert.equal(selected.releaseVersion,releaseVersion);
  const now=new Date('2026-12-10T00:30:02.000Z');
  const mountedIdentity={applicationId:appId,applicationVersion:plan.applicationVersion,releaseVersion,
    compositionVersion:activation.compositionVersion,generation:selected.generation};
  assert.equal((await readExtensionSelection({expected:{...mountedIdentity,selectionRevision:occurrence!.selectionRevision},
    durable:stores.control,readMounted:()=>mountedIdentity})).state,'available');

  const observed=await host.inspect();
  if(!observed.ok)throw new Error('Installed inspection missing');
  const inspection=projectAppInspector({descriptionJson:JSON.stringify(observed.artifact),
    source:{state:'saved',evidence:sourceEvidence,readFile:scoped.readSource},
    installed:{freshness:'current',generation:selected.generation,observedGeneration:selected.generation,
      releaseVersion,appVersion:plan.applicationVersion,structureDigest:observed.artifact.structureDigest,
      assembly:host.current()!.assembly}});
  assert.equal(inspection.layers.source.state,'matched');
  assert.equal(inspection.layers.assembly.state,'matched');
  assert.equal(inspection.relations.filter(edge=>edge.kind==='triggers').length,1);
  const options={host,claimStore:claims,now:()=>now,authorizeTick:(role:string)=>role==='proof-clock'?
    {producer,permissions:[tickPermission],dispatchContext:'proof-workspace-worker'}:undefined};
  let runner=createNativeScheduleRunner(options);
  const tick=currentNativeScheduleTick(selected.generation,assembly.triggers[0]!,now)!;
  assert.equal(tick.scheduledAt,'2026-12-10T00:30:00.000Z');
  assert.equal((await runner.tick(tick,'not-authorized')).ok,false);
  assert.equal(outputs.length,0);
  const result=await runner.tick(tick,'proof-clock');
  assert.ok(result.ok&&result.result.ok&&result.result.receipt);
  assert.equal(result.result.receipt.actionId,actionId);
  assert.equal(result.result.receipt.activationVersion,activationVersion);
  assert.equal(result.result.receipt.releaseVersion,releaseVersion);
  assert.equal(result.result.receipt.runStatus,'completed');
  assert.equal(outputs.length,1);
  db.close();
  db=new DatabaseSync(join(root,'claims.sqlite'));
  runner=createNativeScheduleRunner(options);
  assert.deepEqual(await runner.tick(tick,'proof-clock'),{ok:false,code:'NATIVE_SCHEDULE_REPLAY',occurrenceKey:result.occurrenceKey});
  assert.equal(outputs.length,1);
});
