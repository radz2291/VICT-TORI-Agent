import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  createInMemoryApplicationData, createNativeApplicationHost, prepareNativeAgentApplicationAssembly,
  projectAppInspector, type ApplicationRenderer, type NativeApplicationMount,
} from '@victframework/application';
import { MASTRA_ADAPTER_COMPATIBILITY } from '@victframework/mastra';
import { AgentProfileRegistry } from '@victframework/runtime';
import { checked, scaffold } from '@victframework/scaffolder/composite';
import { AGENT_PROFILE_SCHEMA, APPLICATION_RELEASE_SCHEMA } from '@victframework/sdk';

test('installed VICT authors and mounts the two declared Tori fixture profiles in one graph-free release', async () => {
  const local = join(process.cwd(), '.local-vict');
  mkdirSync(local, { recursive:true });
  const dir = mkdtempSync(join(local,'native-profile-proof-'));
  const appId='tori.stage01-fixture';
  const modules=['declarations/tori.yaml','declarations/reviewer.yaml'];
  const common = {instructions:{id:'tori.fixture.instructions',revision:'1'},
    memoryPolicy:{id:'tori.fixture.memory',revision:'1'}};
  const refs=[{id:'tori',revision:'1'},{id:'tori.reviewer',revision:'1'}];
  scaffold(dir,{
    app:{format:'vict-composite@1',app:{id:appId,name:'Tori graph-free qualification fixture',revision:'1',composition:{}},modules},
    fragments: refs.map((ref,n)=>[modules[n],{
      id:n===0?'tori':'reviewer',
      ...(n===0?{routes:[{id:'home',path:'/',screenId:'fixture'}],
        screens:[{id:'fixture',title:'Fixture',layout:[]}]}:{}),
      agents:[{schema:AGENT_PROFILE_SCHEMA,...ref,...common,
        modelProfile:{id:'fixture-model',revision:'1',provider:'offline-fixture',routerModel:'offline-fixture/model'},
        generation:{},turnPolicy:{maxSteps:1,maxToolCalls:0,onLimit:'fail-closed'},adapter:MASTRA_ADAPTER_COMPATIBILITY }],
    }]),
  },{});
  const {candidate,plan,sourceEvidence}=checked(dir,{});
  const registry=new AgentProfileRegistry();
  registry.installArtifacts([
    {kind:'instructions',...common.instructions,text:'Synthetic qualification only.'},
    {kind:'memory-policy',...common.memoryPolicy,
      config:{lastMessages:4,workingMemory:{enabled:false},semanticRecall:false}},
  ]);
  const activations=candidate.assembly.agents.map(profile=>{
    registry.registerProfile(profile);
    return registry.activateAgentProfile({id:profile.id,revision:profile.revision});
  });
  const renderer: ApplicationRenderer={id:'tori.headless-fixture',revision:'1',supportedSurfaceRoles:[],
    render(){throw new Error('Fixture covers installed authoring and assembly only.');}};
  const dataAdapter=createInMemoryApplicationData([]);
  const mount: NativeApplicationMount={
    deploymentRef:'tori-local-native-proof',plan,renderer,dataAdapter,contracts:[],workflows:[],
    releaseManifest:{schema:APPLICATION_RELEASE_SCHEMA,applicationId:appId,applicationRevision:'1',
      applicationVersion:plan.applicationVersion,renderer:{id:renderer.id,revision:renderer.revision},
      dataAdapter:{id:dataAdapter.id,revision:dataAdapter.revision},victCompatibility:'^0.1.0',
      activation:{kind:'policy',selection:'latest'}},
    runtime:{async readSelection(){throw new Error('Unexpected workflow read.');},
      async readActivationIdentity(){throw new Error('Unexpected workflow activation read.');}},
  };
  const host=createNativeApplicationHost({appId,alias:'tori-local-native-proof',graphIds:[],authorize:()=>undefined});
  const selection=await host.publish(prepareNativeAgentApplicationAssembly({
    mount, declaredAgentProfiles:refs,agentActivations:activations,contractRefs:[],capabilityRefs:[],
  }),null);
  const selected=host.current();
  assert.equal(selected?.assembly?.schema,'vict.native-agent-application-assembly@1');
  const assembly=selected.assembly;
  assert.equal(assembly.schedules.length,0);
  assert.deepEqual(assembly.agentProfiles.map(a=>a.id),refs.map(a=>a.id));
  const observed=await host.inspect();
  assert.equal(observed.ok,true);
  if(!observed.ok) throw new Error('Native App Map proof unavailable.');
  const inspector=projectAppInspector({
    descriptionJson:JSON.stringify(observed.artifact),
    source:{state:'saved',evidence:sourceEvidence,readFile:(file:string)=>readFileSync(join(dir,file),'utf8')},
    installed:{...selection,freshness:observed.artifact.snapshot.freshness,
      observedGeneration:selection.generation,appVersion:observed.artifact.snapshot.appVersion,
      structureDigest:observed.artifact.structureDigest,assembly},
  });
  assert.equal(inspector.layers.assembly.state,'matched');
  assert.deepEqual(inspector.entities.filter(e=>e.kind==='agent').map(e=>e.localId).sort(),refs.map(a=>a.id).sort());
});
