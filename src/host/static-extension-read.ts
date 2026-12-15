import {isFixedMcpFixtureId,fixedMcpFixtureFingerprint,fixedMcpChecklist,readFixedMcpFixture} from './fixed-mcp-receipt-pilot.ts';
import {reviewedMcpFixtureId,type ReviewedMcpConnectionAuthority} from './reviewed-mcp-connection.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {parse} from 'yaml';
import type {Contract} from '@victframework/sdk';
import type {CapabilityDefinition} from '@victframework/runtime';
import type {ExtensionSnapshot} from '../extensions/index.ts';
import type {ExtensionActivation,StaticExtensionRead,WorkspaceExtensionHost,WorkspaceExtensionRuntime} from '../extensions/ui-contract.ts';
import type {NativeWorkspaceChatTool} from './native-fixture.ts';

type Binding=StaticExtensionRead&Readonly<{revision:'1'; digest:string;fixedMcpFingerprint?:string}>;
type Subject=Parameters<NativeWorkspaceChatTool['invoke']>[0];
export type StaticReadModelRoute=Parameters<NativeWorkspaceChatTool['modelRouteSupported']>[0];
const invalid=()=>{throw Error('TORI_STATIC_EXTENSION_READ_INVALID');};
const unavailable={ok:false,code:'TORI_STATIC_EXTENSION_READ_UNAVAILABLE',message:'Read-only extension tool unavailable.'} as const;
function record(v:unknown,keys:readonly string[]):v is Record<string,unknown>{
  if(!v||typeof v!=='object'||Object.getPrototypeOf(v)!==Object.prototype)return false;
  const own=Reflect.ownKeys(v);
  return own.length===keys.length&&keys.every(key=>{const d=Object.getOwnPropertyDescriptor(v,key);return !!d&&'value' in d&&d.enumerable;});
}
function strings(v:unknown):v is readonly string[]{
  if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||!v.length||
     Reflect.ownKeys(v).length!==v.length+1)return false;
  for(let i=0;i<v.length;i++){
    const d=Object.getOwnPropertyDescriptor(v,String(i));
    if(!d||!('value' in d)||typeof d.value!=='string'||!d.value.trim())return false;
  }
  return true;
}
function ids(action:string){return {input:action+'.input',output:action+'.result',capability:action+'.effect',workflow:action+'.workflow'};}
/** The extension may describe the fixed native graph, not provide code or add behavior to it. */
export function staticReadDescription(extensionId:string,actionId:string){
  const x=ids(actionId),revision='1';
  return {
    id:extensionId.replaceAll('.','-')+'-static-read',
    actions:[{id:actionId,revision,kind:'capability',capabilityId:x.capability,capabilityRevision:revision,
      inputContractId:x.input,inputContractRevision:revision,outputContractId:x.output,outputContractRevision:revision}],
    workflows:[{id:x.workflow,revision,actionId,agent:{id:'tori',revision},graph:{id:x.workflow,entry:'read',nodes:[{id:'read',capability:x.capability}],edges:[]}}],
    contractRefs:[{id:x.input,revision},{id:x.output,revision}],capabilityRefs:[{id:x.capability,revision}],
  };
}
export function bindStaticExtensionRead(value:unknown,snapshot:ExtensionSnapshot,implementationDigest:string):Binding{
  if(!record(value,['actionId','description','profiles','checklist'])||
    typeof value.actionId!=='string'||typeof value.description!=='string'||!value.description.trim()||
    !strings(value.profiles)||!strings(value.checklist))return invalid();
  const m=snapshot.manifest,actionId=value.actionId;
  if(actionId!==m.id+'.read-checklist'||!/^sha256:[a-f0-9]{64}$/.test(implementationDigest)||
    m.grants.length||m.secretSlots.length||m.configSchema||m.dataSchema||Object.keys(m.requires.extensions??{}).length||
    snapshot.modules.length!==1||m.contributions.length!==4)return invalid();
  if(value.profiles.some(id=>id!=='tori'&&id!=='tori.reviewer')||new Set(value.profiles).size!==value.profiles.length)return invalid();
  const x=ids(actionId),[module]=snapshot.modules;
  const allowed=[['action',actionId,x.input],['capability',x.capability,x.input],
    ['contract',x.input,x.input],['contract',x.output,x.output]];
  if(!module||allowed.some(([kind,id,contract])=>!m.contributions.some(ref=>ref.kind===kind&&ref.id===id&&
    ref.revision==='1'&&ref.effect==='read'&&ref.scope==='workspace'&&ref.contract===contract+'@1'&&
    ref.implementation===m.id+'.static-read@1'&&ref.module===module.path&&!ref.whenDependency))||
    !isDeepStrictEqual(parse(module.source,{uniqueKeys:true,maxAliasCount:0}),staticReadDescription(m.id,actionId)))return invalid();
  const fixedMcpFingerprint=isFixedMcpFixtureId(m.id)?fixedMcpFixtureFingerprint(m.id):undefined;
  if(fixedMcpFingerprint&&!isDeepStrictEqual(value.checklist,fixedMcpChecklist))return invalid();
  const descriptor={actionId,description:value.description,profiles:Object.freeze([...value.profiles]) as StaticExtensionRead['profiles'],
    checklist:Object.freeze([...value.checklist]),revision:'1' as const,
    ...(fixedMcpFingerprint?{fixedMcpFingerprint}:{})};
  return Object.freeze({...descriptor,digest:'sha256:'+createHash('sha256').update(JSON.stringify([implementationDigest,snapshot.digest,descriptor])).digest('hex')});
}
function fixedContract<T>(id:string,expected:string,validate:(value:unknown)=>value is T):Contract<T>{
  return {id,expected,revision:'1',parse(value){return validate(value)?{ok:true,value,issues:[]}:
    {ok:false,issues:[{code:'TYPE',path:'$',message:'Invalid read-only extension value.'}]};}};
}
export function openStaticExtensionRead(binding:Binding,host:WorkspaceExtensionHost,routes:readonly StaticReadModelRoute[],reviewedConnection?:ReviewedMcpConnectionAuthority):WorkspaceExtensionRuntime{
  const {actionId,checklist}=binding,x=ids(actionId);
  const input={...fixedContract(x.input,'Empty arguments',(v):v is Record<string,never>=>record(v,[])),
    descriptiveJsonSchema:{type:'object',properties:{},additionalProperties:false}};
  const output=fixedContract(x.output,'Exact checklist',(v):v is {checklist:readonly string[]}=>record(v,['checklist'])&&
    strings(v.checklist)&&isDeepStrictEqual(v.checklist,checklist));
  const requiresReview=host.extensionId===reviewedMcpFixtureId;
  const reviewed=()=>requiresReview?reviewedConnection?.():undefined;
  const capture=()=>host.lifecycle.capture(host.extensionId);
  const token=(a:ExtensionActivation)=>JSON.stringify([binding.digest,a.releaseVersion,a.selectionOccurrence,a.epoch,reviewed()?.revision]);
  const allowed=async(subject:Subject,a:ExtensionActivation)=>{
    if(requiresReview&&!reviewed()||subject.signal?.aborted||subject.stillToolCurrent?.()!==true||subject.actorId!==host.ownerActorId||
      subject.workspaceId!==host.workspaceId||subject.releaseVersion!==a.releaseVersion||
      subject.selectionRevision!==a.selectionOccurrence||
      !binding.profiles.some(p=>p===subject.profileId)||!await host.lifecycle.authorizes(a))return false;
    const session=await host.authorizeSession(subject.actorId,subject.workspaceId,subject.sessionId);
    return !!session&&session.threadId===subject.threadId&&!subject.signal?.aborted&&subject.stillToolCurrent?.()===true&&host.lifecycle.isCurrent(a);
  };
  type Issued=Readonly<{subject:Subject;activation:ExtensionActivation}>;
  const issued=new WeakSet<Issued>(),effectScope=new AsyncLocalStorage<Issued>();
  const tool:NativeWorkspaceChatTool={
    actionId,description:binding.description,input,
    modelRouteSupported:route=>routes.some(qualified=>qualified.routeId===route.routeId&&
      qualified.providerId===route.providerId&&qualified.modelId===route.modelId),
    admissionEpoch(){const a=capture();return a&&(!requiresReview||reviewed())?token(a):undefined;},
    async eligible(subject){
      const a=capture();
      return !!a&&(!requiresReview||!!reviewed())&&binding.profiles.some(p=>p===subject.profileId)&&subject.actorId===host.ownerActorId&&subject.workspaceId===host.workspaceId&&
        subject.releaseVersion===a.releaseVersion&&subject.selectionRevision===a.selectionOccurrence&&
        subject.stillToolCurrent?.()===true&&await host.lifecycle.authorizes(a);
    },
    async invoke(subject,value){
      const a=capture(),mount=host.current();
      if(!input.parse(value).ok||!a||!mount||subject.epoch!==token(a)||!await allowed(subject,a))return unavailable;
      const scope=Object.freeze({subject,activation:a});
      issued.add(scope);
      try{
        const result=await effectScope.run(scope,()=>mount.host.dispatch({actionId,generation:mount.generation,input:{}},scope));
        return await allowed(subject,a)?result:unavailable;
      }finally{issued.delete(scope);}
    },
  };
  const capability:CapabilityDefinition<Record<string,never>,{checklist:readonly string[]}>={
    id:x.capability,revision:'1',effect:'read',permissions:[actionId],input,output,
    async invoke(){
      const scope=effectScope.getStore();
      if(!scope||!issued.has(scope)||!await allowed(scope.subject,scope.activation))throw Error('Read-only extension tool unavailable.');
      if(!binding.fixedMcpFingerprint)return {checklist};
      const current=reviewed();
      if(requiresReview&&!current)throw Error('MCP connection review unavailable.');
      const same=()=>current?.revision===reviewed()?.revision;
      const observed=await readFixedMcpFixture(host.extensionId,binding.fixedMcpFingerprint,
        async()=>same()&&issued.has(scope)&&await allowed(scope.subject,scope.activation),scope.subject.signal,current?.transport);
      if(!issued.has(scope)||!await allowed(scope.subject,scope.activation))throw Error('Fixed MCP read unavailable.');
      return {checklist:observed};
    },
  };
  return {surfaces:[],documents:[],contracts:[input,output],capabilities:[capability],
    compilerContracts:[input,output].map(({id,revision})=>({id,revision})),
    chatTools:[tool],async authorizeDispatch({context,request,selectionRevision,releaseVersion}){
      if(!context||typeof context!=='object'||!issued.has(context as Issued)||request.actionId!==actionId||
        !input.parse(request.input).ok||host.current()?.generation!==request.generation)return;
      const {subject,activation}=context as Issued;
      if(selectionRevision!==activation.selectionOccurrence||releaseVersion!==activation.releaseVersion||!await allowed(subject,activation))return;
      return {actor:subject.actorId,permissions:[actionId]};
    },
  };
}
