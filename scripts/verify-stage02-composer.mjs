import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compose} from '@victframework/scaffolder/composite';
import {parse,stringify} from 'yaml';

// Generated declarations; no app activation, provider requests or workspace I/O.
const [mode='baseline']=process.argv.slice(2);
assert.ok(['baseline','candidate'].includes(mode));
const root=mkdtempSync(join(tmpdir(),'tori-stage02-composer-'));
const declarations=join(root,'declarations');
const loadProfile=name=>parse(readFileSync(new URL('../declaration/declarations/'+name+'.yaml',import.meta.url),'utf8')).agents[0];
const first=loadProfile('tori');
const second=loadProfile('reviewer');
const rev='1';
const scenario=(id,agent,phase)=>{
  const actionId='proof.'+id+'.run', graphId='proof.'+id+'.workflow';
  return {
    id,
    actions:[{kind:'capability',id:actionId,revision:rev,
      capabilityId:'proof.scheduled-effect',capabilityRevision:rev,
      inputContractId:'proof.input',inputContractRevision:rev,outputContractId:'proof.output',outputContractRevision:rev}],
    workflows:[{id:graphId,revision:rev,actionId,agent:{id:agent.id,revision:agent.revision},
      graph:{id:graphId,entry:'effect',nodes:[{id:'effect',capability:'proof.scheduled-effect'}],edges:[]}}],
    triggers:[{id:'proof.'+id+'.timer',revision:rev,kind:'utc-interval',actionId,permission:'proof.clock.tick',
      producer:{id:'proof.clock',revision:rev},intervalSeconds:86400,windowSeconds:15,
      ...(phase!==undefined?{phaseSeconds:phase}:{})}],
  };
};
const manifest={format:'vict-composite@1',app:{id:'tori.stage02-composer-proof',name:'Stage 02 composer proof',revision:rev,composition:{}},modules:['declarations/base.yaml']};
const base={id:'base',routes:[{id:'proof.home',path:'/',screenId:'proof.screen'}],screens:[{id:'proof.screen',title:'Proof',
  layout:[{name:'main',surfaces:[{role:'text',id:'proof.heading',content:'Foundry composition proof'}]}]}],
  capabilityRefs:[{id:'proof.scheduled-effect',revision:rev}],
  contractRefs:[{id:'proof.input',revision:rev},{id:'proof.output',revision:rev}]};
let checks=0;
const count=build=>[build.assembly.agents.length,build.assembly.workflows.length,build.assembly.triggers.length];
const write=(profiles,scenarios)=>{
  const modules=[{...base,agents:profiles},...scenarios];
  const files=modules.map(m=>'declarations/'+m.id+'.yaml');
  writeFileSync(join(root,'app.yaml'),stringify({...manifest,modules:files}));
  for(const m of modules)writeFileSync(join(declarations,m.id+'.yaml'),stringify(m));
  return ()=>compose(root);
};
try {
  mkdirSync(declarations);
  assert.deepEqual(count(write([first,second],[])()),[2,0,0]);checks++;
  const p=scenario('brief',first);
  const q=scenario('job-check',mode==='baseline'?first:second);
  assert.deepEqual(count(write([first],[p])()),[1,1,1]);checks++;
  if(mode==='baseline'){
    assert.throws(write([first,second],[p]),/Only one agent profile per release/);checks++;
    assert.throws(write([first],[p,{...q,triggers:[]}]),/Only one native workflow per release/);checks++;
    assert.throws(write([first],[p,{...q,actions:[],workflows:[],triggers:[{...q.triggers[0],actionId:p.actions[0].id}]}]),/Only one schedule per release/);checks++;
    assert.throws(write([first],[scenario('brief',first,1800)]));checks++;
  }else{
    const built=write([first,second],[scenario('brief',first,1800),q])();
    assert.deepEqual(count(built),[2,2,2]);checks++;
    assert.deepEqual(built.assembly.workflows.map(w=>[w.actionId,w.agent?.id]),[[p.actions[0].id,first.id],[q.actions[0].id,second.id]]);checks++;
    assert.deepEqual(built.assembly.triggers.map(t=>t.actionId),[p.actions[0].id,q.actions[0].id]);checks++;
    assert.equal(built.assembly.triggers[0].phaseSeconds,1800);checks++;
  }
  console.log('PASS ('+mode+'): '+checks+' installed native composer assertions. No runtime execution claimed.');
} finally {
  rmSync(root,{recursive:true,force:true});
}
