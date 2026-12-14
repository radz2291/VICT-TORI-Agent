import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileApplicationPlaybook} from '@victframework/application';
import {scaffold,addModule,checked} from '@victframework/scaffolder/composite';
import {parse,stringify} from 'yaml';
import {canonical,digest,shape} from '../worker/program.mjs';

export const modulePath='declarations/record.yaml';
export const hash=value=>'sha256:'+createHash('sha256').update(value).digest('hex');
export const treeDigest=files=>digest(Object.fromEntries(Object.entries(files).map(([path,bytes])=>[path,hash(bytes)])));
const plain=value=>typeof value==='string'&&value.isWellFormed()&&value.trim();
export const builderSlugPattern='^[a-z][a-z0-9-]*$';
export const builderFieldNamePattern='^[a-z][a-zA-Z0-9]*$';
const slugFormat=new RegExp(builderSlugPattern,'u');
const fieldNameFormat=new RegExp(builderFieldNamePattern,'u');

export class BuilderFieldNameIssue extends Error {
  constructor(index,code){
    super('BUILDER_BRIEF_INVALID');
    this.path='fields['+index+'].name';
    this.code=code;
  }
}
const bad=()=>{throw Error('BUILDER_BRIEF_INVALID');};
export function parseBrief(value){
  shape(value,['slug','title','description','fields']);
  if(typeof value.slug!=='string'||!slugFormat.test(value.slug)||
    !plain(value.title)||!plain(value.description)||!Array.isArray(value.fields)||!value.fields.length)bad();
  const seen=new Set(['id','constructor','prototype']), roles=new Set();
  for(const [index,f] of value.fields.entries()){
    shape(f,['name','label','codec','required','role'],['name','label','codec','required']);
    if(typeof f.name!=='string'||!fieldNameFormat.test(f.name))throw new BuilderFieldNameIssue(index,'invalid_format');
    if(seen.has(f.name))throw new BuilderFieldNameIssue(index,'invalid_value');
    if(!plain(f.label)||!['text','date','https'].includes(f.codec)||typeof f.required!=='boolean')bad();
    if(f.role!==undefined){
      if((f.role!=='group-date'&&f.role!=='next-step')||roles.has(f.role)||
          (f.role==='group-date'&&(f.codec!=='date'||!f.required))||(f.role==='next-step'&&f.codec!=='text'))bad();
      roles.add(f.role);
    }
    seen.add(f.name);
  }
  if(!value.fields.some(f=>f.required))bad();
  return JSON.parse(canonical(value));
}
export function names(id){
  return {route:id+'.workspace',screen:id+'.screen',form:id+'.form',action:id+'.save',workflow:id+'.save-workflow',
    capability:id+'.append',input:id+'.input',result:id+'.result',resource:id.replace(/[.-]/gu,'_'),artifact:id+'.entry'};
}
export function authorPackage({value,candidateId,base,packageSetDigest}){
  const brief=parseBrief(value),revision='1';
  if(typeof candidateId!=='string'||!/^[a-f0-9]{32}$/u.test(candidateId)||typeof base?.release!=='string'||!base.release||
    !Number.isSafeInteger(base.occurrence)||base.occurrence<1||!/^sha256:[a-f0-9]{64}$/u.test(packageSetDigest))bad();
  const id='tori.'+brief.slug+'-'+candidateId,n=names(id),short='candidate-'+candidateId.slice(0,22);
  const playbook=compileApplicationPlaybook({schema:'vict.application.playbook-request@1',playbookId:'routed-workspace',playbookVersion:'1',
    parameters:{appId:'app.'+short,revision,name:brief.title,pages:[{id:'home',path:'/extensions/'+short,title:brief.title,
      regions:[{name:'main',blocks:[{id:'intro',kind:'text',content:brief.description}]}]}]}});
  if(!playbook.ok||playbook.application.actions.length||playbook.resources.length)throw Error('BUILDER_PLAYBOOK_UNAVAILABLE');
  const screen=playbook.application.screens[0],route=playbook.application.routes[0],intro=screen.layout[0].surfaces[0];
  if(intro.role!=='text'||intro.content!==brief.description)throw Error('BUILDER_PLAYBOOK_LAYOUT');
  // This exact profile source only supplies a dependency to the disposable compiler.
  // It is never copied into the emitted extension or re-registered.
  const canonicalAgent=parse(readFileSync(new URL('../../../declaration/declarations/tori.yaml',import.meta.url),'utf8'))
    .agents.find(a=>a.id==='tori'&&a.revision===revision);
  if(!canonicalAgent)throw Error('BUILDER_AGENT_UNAVAILABLE');
  const contracts=[{id:n.input,revision,presentationFields:Object.fromEntries(brief.fields.map(f=>[f.name,'string']))},{id:n.result,revision}];
  const capabilities=[{id:n.capability,revision}],catalog={contracts,capabilities};
  const program={version:1,fields:Object.fromEntries(brief.fields.map(f=>[f.name,{codec:f.codec,required:f.required}])),
    output:Object.fromEntries(brief.fields.map(f=>[f.name,f.name])),effect:{kind:'artifact.append',resource:n.artifact}};
  const fragment={id:id+'.record-yaml',routes:[{id:n.route,path:route.path,screenId:n.screen}],
    screens:[{id:n.screen,title:screen.title,layout:[{name:'main',surfaces:[{...intro,id:id+'.intro'},
      {role:'form',id:id+'.form-surface',formId:n.form}]}]}],
    forms:[{formId:n.form,resourceId:n.resource,resourceRevision:revision,inputContractId:n.input,inputContractRevision:revision,submitActionId:n.action,
      fields:brief.fields.map(f=>({name:f.name,label:f.label,widget:f.codec==='date'?'date':'text',required:f.required}))}],
    resources:[{schema:'vict.resource@1',id:n.resource,revision,identity:{key:'id'},fields:[{name:'id',type:'string',required:true},
      ...brief.fields.map(f=>({name:f.name,type:'string',required:f.required}))],queries:{},mutations:[]}],
    actions:[{id:n.action,revision,kind:'capability',capabilityId:n.capability,capabilityRevision:revision,
      inputContractId:n.input,inputContractRevision:revision,outputContractId:n.result,outputContractRevision:revision}],
    workflows:[{id:n.workflow,revision,actionId:n.action,agent:{id:canonicalAgent.id,revision:canonicalAgent.revision},
      graph:{id:n.workflow,entry:'append',nodes:[{id:'append',capability:n.capability}],edges:[]}}],
    contractRefs:contracts.map(({id,revision})=>({id,revision})),capabilityRefs:capabilities,
    purposes:{['action:'+n.action]:'Append one validated entry to the declared workspace record type.'}};
  const root=mkdtempSync(join(tmpdir(),'tori-s4-author-'));
  try{
    const source='declarations/authoring-dependency.yaml';
    scaffold(root,{app:{format:'vict-composite@1',app:{id:'app.'+short,revision,name:brief.title,composition:{}},modules:[source]},
      fragments:[[source,{id:'authoring-dependency',agents:[canonicalAgent]}]]},catalog);
    addModule(root,{file:modulePath,fragment},catalog);
    const built=checked(root,catalog), bytes=readFileSync(join(root,modulePath),'utf8');
    if(!built.sourceEvidence.files.some(f=>f.file===modulePath&&'sha256:'+f.sha256===hash(bytes))||
      !built.candidate.assembly.workflows.some(w=>w.actionId===n.action))throw Error('BUILDER_SOURCE_UNCHECKED');
    const contribution=(kind,id,effect)=>({kind,id,revision,contract:n.input+'@1',implementation:n.route.split('.').slice(0,2).join('.')+'.declarative@1',effect,scope:'workspace',module:modulePath});
    const {applicationId,applicationRevision,applicationVersion,routes,screens,views,forms,actions,components,manifest}=built.plan;
    const preview={path:route.path,plan:{applicationId,applicationRevision,applicationVersion,routes,screens,views,forms,actions,components,manifest}};
    const files={[modulePath]:bytes,'program.json':canonical(program),'presentation.json':canonical(brief),
      'preview.json':canonical(JSON.parse(JSON.stringify(preview))),'extension.yaml':stringify({format:'tori.extension@1',id,version:'1.0.0',
      requires:{extensionApi:'^1.0',vict:'0.4.0-rc.1',renderer:'0.4.0-rc.1'},modules:[modulePath],
      contributions:[contribution('route',n.route,'read'),contribution('action',n.action,'write'),contribution('workflow',n.workflow,'write'),contribution('capability',n.capability,'write')],
      grants:[n.action],secretSlots:[],dataSchema:{id:n.artifact,revision,change:'additive'}})};
    return {envelope:{candidateId,revision,extensionId:id,treeDigest:treeDigest(files),programDigest:digest(program),
      packageSetDigest,compiled:{structure:built.plan.applicationVersion,activation:digest(JSON.parse(JSON.stringify(built.candidate.assembly)))},
      base:{release:base.release,occurrence:base.occurrence},grants:[n.action],config:{},dataTransition:{kind:'additive',id:n.artifact,revision}},
      files,brief,playbook:playbook.provenance};
  }finally{rmSync(root,{recursive:true,force:true});}
}
