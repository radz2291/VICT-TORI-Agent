import assert from 'node:assert/strict';
import {cpSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {addModule,checked} from '@victframework/scaffolder/composite';

const id='tori.desk-pulse',revision='1', actionId=id+'.run',workflowId=id+'.workflow';
const ref=suffix=>({id:id+suffix,revision});
const native={contracts:[ref('.input'),ref('.result')],capabilities:[ref('.inspect')]};
const file='declarations/desk-pulse.yaml';
const scratch=mkdtempSync(join(tmpdir(),'tori-desk-pulse-author-'));
try{
  cpSync('declaration',scratch,{recursive:true});
  const fragment={id:'desk-pulse',actions:[{
    id:actionId,revision,kind:'capability',capabilityId:id+'.inspect',capabilityRevision:revision,
    inputContractId:id+'.input',inputContractRevision:revision,outputContractId:id+'.result',outputContractRevision:revision,
  }],workflows:[{id:workflowId,revision,actionId,graph:{id:workflowId,entry:'inspect',
    nodes:[{id:'inspect',capability:id+'.inspect'}],edges:[]}}],contractRefs:native.contracts,
    capabilityRefs:native.capabilities,purposes:{['action:'+actionId]:'Run a fictional desk status check.'}};
  console.log(JSON.stringify(addModule(scratch,{file,fragment},native)));
  assert.ok(checked(scratch,native).candidate.assembly.workflows.some(w=>w.actionId===actionId));
  assert.throws(()=>checked(scratch,{...native,capabilities:[]}),/registry|compiler/i);
  copyFileSync(join(scratch,file),'extensions/desk-pulse/declaration/check.yaml');
}finally{rmSync(scratch,{recursive:true,force:true});}
