import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {addModule,checked,scaffold} from '@victframework/scaffolder/composite';

const scratch=mkdtempSync(join(tmpdir(),'tori-s4-scaffold-'));
const file='declarations/native-first.yaml';
const action='tori.native-first.record', cap=action+'.effect', graph=action+'.workflow', revision='1';
const refs=[{id:action+'.input',revision},{id:action+'.result',revision}], capabilities=[{id:cap,revision}];
const options={contracts:refs,capabilities};
const fragment={id:'native-first',actions:[{id:action,revision,kind:'capability',capabilityId:cap,capabilityRevision:revision,
  inputContractId:refs[0].id,inputContractRevision:revision,outputContractId:refs[1].id,outputContractRevision:revision}],
  workflows:[{id:graph,revision,actionId:action,agent:{id:'tori',revision:'1'},graph:{id:graph,entry:'record',nodes:[{id:'record',capability:cap}],edges:[]}}],
  contractRefs:refs,capabilityRefs:capabilities,purposes:{['action:'+action]:'Read one fictional detail via the isolated typed effect.'}};
const out=new URL(file,import.meta.url);
try{
  cpSync('declaration',join(scratch,'app'),{recursive:true});
  const app=join(scratch,'app');
  addModule(app,{file,fragment},options);
  const result=checked(app,options);
  if(!result.sourceEvidence.files.some(f=>f.file===file)||!result.candidate.assembly.workflows.some(w=>w.actionId===action))throw Error('Authoring result not checked');
  const bytes=readFileSync(join(app,file),'utf8');
  if(process.argv.includes('--write-fixture')){
    mkdirSync(new URL('./declarations/',import.meta.url),{recursive:true});writeFileSync(out,bytes);
  } else if(readFileSync(out,'utf8')!==bytes)throw Error('Checked scaffold bytes differ');
  const playbook=join(scratch,'playbook.json');
  writeFileSync(playbook,JSON.stringify({schema:'vict.application.playbook-request@1',playbookId:'routed-workspace',playbookVersion:'1',
    parameters:{name:'Practice Notes',appId:'app.practice-notes',revision:'1',
      pages:[{id:'home',path:'/',title:'Practice Notes',regions:[{name:'main',blocks:[{id:'caption',kind:'text',content:'Record a lesson from a fictional shot.'}]}]}]}}));
  const cli='node_modules/@victframework/scaffolder/dist/cli.js';
  const expansion=JSON.parse(execFileSync(process.execPath,[cli,'playbook',playbook],{encoding:'utf8'}));
  if(expansion.declaration.application.id!=='app.practice-notes'||expansion.declaration.application.actions.length!==0)throw Error('Playbook added a write action or changed identity');
  const nativeDiscovery=process.argv.find(x=>x.startsWith('--cf03='));
  if(nativeDiscovery){
    const parsed=JSON.parse(execFileSync(process.execPath,[cli,'composite','discover',process.cwd(),nativeDiscovery.slice(7),'stock form button typed submit'],{encoding:'utf8'}));
    console.log(JSON.stringify({discovery:parsed}));
  }
  // Separate public Scaffold export exercised on a new project, not used to overwrite Tori.
  const fresh=join(scratch,'fresh');mkdirSync(fresh);
  const declared=scaffold(fresh,{app:{format:'vict-composite@1',app:{id:'app.tori-native-first-scaffold',name:'Fixture Scaffold',revision:'1',composition:{}},modules:[file]},
    fragments:[[file,{...fragment,workflows:fragment.workflows.map(({agent:_,...w})=>w)}]]},options);
  console.log(JSON.stringify({checkedAction:action,appVersion:result.plan.applicationVersion,playbook:{...expansion,declaration:undefined},scaffold:declared}));
}finally{rmSync(scratch,{recursive:true,force:true});}
