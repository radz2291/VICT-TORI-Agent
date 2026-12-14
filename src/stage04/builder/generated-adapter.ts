import {AsyncLocalStorage} from 'node:async_hooks';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {defineContract} from '@victframework/sdk';
import type {NativeWorkspaceChatTool} from '../../host/native-fixture.ts';
import type {ExtensionActivation,NativeFormSubmission,TrustedWorkspaceExtension} from '../../extensions/ui-contract.ts';
import {hash,names,parseBrief} from './author.mjs';
import {materializeCandidate,verifyPacket} from './staging.mjs';
import {Stage04WorkerBroker} from '../worker/broker.mjs';
import {runStage04Worker} from '../worker/isolate.mjs';
import {canonical,digest,object,runProgram,isHttps} from '../worker/program.mjs';

type Subject=Parameters<NativeWorkspaceChatTool['invoke']>[0];
type Source={kind:'form';request:NativeFormSubmission}|{kind:'chat';subject:Subject};
type Scope=Readonly<{source:Source;activation:ExtensionActivation;input:unknown;sessionId:string;operationId:string;signal?:AbortSignal}>;
const denied={ok:false,code:'NATIVE_DENIED',message:'The generated action was not admitted.'} as const;
const invalid={ok:false,issues:[{code:'invalid_type',path:'$',message:'Check the declared record fields.'}]} as const;
const epoch=(a:ExtensionActivation)=>JSON.stringify([a.releaseVersion,a.selectionOccurrence,a.epoch]);

/** Generic trusted implementation. No generated or downloaded program is executed as code. */
export function createDeclarativeExtension(options:Readonly<{
  packet:Parameters<typeof verifyPacket>[0];materialized:ReturnType<typeof materializeCandidate>;
  workerPolicy:Parameters<typeof runStage04Worker>[0]['policy'];
  formSignal?:AbortSignal;
  /** Separate trusted approval callback, always checked before effects; not the requested grants list. */
  hasGrant:(args:{actorId:string;workspaceId:string;grant:string;activation:ExtensionActivation})=>boolean;
  allowedRoute?:NativeWorkspaceChatTool['modelRouteSupported'];
  /** Integrated disposable review only. Form and chat still require their own authorization. */
  ownerRecordApproval?:true;
  history?:Readonly<{pageSize:number;canRead:(binding:{
    actorId:string;workspaceId:string;extensionId:string;resource:string;activation:ExtensionActivation;
  })=>boolean}>;
  onRecord?:(metadata:{runId:string;recordId:string})=>void;
}>):TrustedWorkspaceExtension {
  const packet=JSON.parse(canonical(options.packet));verifyPacket(packet);
  const brief=parseBrief(JSON.parse(packet.files['presentation.json'])),id=packet.envelope.extensionId,n=names(id);
  const dates=brief.fields.filter(f=>f.codec==='date'&&f.required);
  const group=brief.fields.find(f=>f.role==='group-date')??(dates.length===1?dates[0]:undefined);
  const next=brief.fields.find(f=>f.role==='next-step');
  const pageSize=options.history?.pageSize;
  if(pageSize!==undefined&&(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>=Number.MAX_SAFE_INTEGER))
    throw Error('BUILDER_HISTORY_POLICY');
  const program=JSON.parse(packet.files['program.json']),revision='1';
  const {snapshot}=options.materialized;
  if(snapshot.manifest.id!==id||snapshot.manifest.grants.length!==1||snapshot.manifest.grants[0]!==n.action||
    program.effect?.kind!=='artifact.append'||program.effect.resource!==n.artifact||
    packet.envelope.dataTransition.id!==n.artifact)throw Error('BUILDER_BINDING_MISMATCH');
  const input=defineContract<Record<string,unknown>>({
    id:n.input,revision,expected:'A record with exact declared fields',
    descriptiveJsonSchema:{type:'object',additionalProperties:false,required:brief.fields.filter(f=>f.required).map(f=>f.name),
      properties:Object.fromEntries(brief.fields.map(f=>[f.name,{type:'string',description:f.label}]))},
    parse(value){
      try{
        if(!object(value))return invalid;
        const normalized={...(value as Record<string,unknown>)};
        for(const f of brief.fields)if(!f.required&&normalized[f.name]==='')delete normalized[f.name];
        const issues=brief.fields.flatMap(field=>{
          if(field.codec!=='https'||!Object.hasOwn(normalized,field.name))return [];
          const link=normalized[field.name];
          if(typeof link==='string'&&link.isWellFormed()&&isHttps(link))return [];
          const message=field.required?'Use a complete https:// link.':'Use an https:// link or leave this blank.';
          return [{code:'invalid_type' as const,path:'$.'+field.name,message}];
        });
        if(issues.length)return {ok:false,issues};
        runProgram(program,normalized);
        return {ok:true,value:normalized};
      }catch{return invalid;}
    },
  });
  const output=defineContract<{recordId:string}>({id:n.result,revision,expected:'Scoped durable record reference',
    parse(value){
      const x=value as {recordId?:unknown}|null;
      return x&&typeof x.recordId==='string'&&Object.keys(x).length===1
        ?{ok:true,value:{recordId:x.recordId}}:invalid;
    }});
  return {
    directory:options.materialized.directory,title:brief.title,description:brief.description,
    implementationDigest:digest({adapter:hash(readFileSync(new URL(import.meta.url))),checkedTree:packet.envelope.treeDigest,
      program:packet.envelope.programDigest}),
    open(host){
      options.materialized.validate();
      const broker=new Stage04WorkerBroker(join(host.directory,'stage04-worker.sqlite'));
      const scopes=new AsyncLocalStorage<Scope>(),capture=()=>host.lifecycle.capture(id);
      const principal={actorId:host.ownerActorId,workspaceId:host.workspaceId};
      const current=(scope:Scope)=>!scope.signal?.aborted&&host.lifecycle.isCurrent(scope.activation)&&
        (scope.source.kind!=='chat'||scope.source.subject.write?.stillAssigned()===true)&&
        options.hasGrant({...principal,grant:n.action,activation:scope.activation});
      async function authorized(scope:Scope){
        if(!current(scope)||!await host.lifecycle.authorizes(scope.activation))return false;
        const session=await host.authorizeSession(principal.actorId,principal.workspaceId,scope.sessionId);
        if(!session)return false;
        if(scope.source.kind==='chat'){
          const s=scope.source.subject;
          if(s.threadId!==session.threadId||!s.write||!await s.write.authorizes())return false;
        }
        return current(scope);
      }
      const tool:NativeWorkspaceChatTool={
        ...(options.ownerRecordApproval?{ownerRecordApproval:{title:brief.title}}:{}),
        actionId:n.action,input,description:'Record one entry using the declared '+brief.title+' fields.',
        write:{capabilityId:n.capability,capabilityRevision:revision,permissions:[n.action],output},
        modelRouteSupported:r=>options.allowedRoute?.(r)===true,
        admissionEpoch(){const a=capture();return a&&epoch(a);},
        async eligible(s){
          const a=capture();
          return !!a&&s.actorId===principal.actorId&&s.workspaceId===principal.workspaceId&&s.profileId==='tori'&&
            s.releaseVersion===a.releaseVersion&&s.selectionRevision===a.selectionOccurrence&&await host.lifecycle.authorizes(a)&&
            options.hasGrant({...principal,grant:n.action,activation:a});
        },
        async invoke(s,value){
          const a=capture(),mount=host.current(),p=input.parse(value);
          if(!a||!mount||!s.signal||!s.write||!p.ok||s.epoch!==epoch(a)||!await this.eligible(s))return denied;
          const scope:Scope=Object.freeze({source:{kind:'chat' as const,subject:s},activation:a,input:p.value,
            sessionId:s.sessionId,operationId:s.write.idempotencyKey,signal:s.signal});
          return scopes.run(scope,()=>mount.host.dispatch({actionId:n.action,input:p.value,generation:mount.generation},scope));
        },
      };
      async function readProjection(req:{activation:ExtensionActivation;sessionId:string;cursor?:string}){
        const history=options.history, a=req.activation;
        if(!history||pageSize===undefined||a.extensionId!==id)return;
        const scope={...principal,extensionId:id,resource:n.artifact,effect:'artifact.append'};
        const currentRead=()=>host.lifecycle.isCurrent(a)&&history.canRead({...principal,extensionId:id,resource:n.artifact,activation:a})
          ?'allow':'stale';
        if(currentRead()!=='allow'||!await host.lifecycle.authorizes(a)||
          !await host.authorizeSession(principal.actorId,principal.workspaceId,req.sessionId))return;
        try{
          const result=broker.list({scope,afterCursor:req.cursor,limit:pageSize,authorize:currentRead,
            ...(group?{orderBy:group.name}:{}),...((group||next)?{summarize:{...(group?{distinct:group.name}:{}),...(next?{latest:next.name}:{})}}:{})});
          const summary=[];
          if(group&&result.summary?.distinctCount!==undefined)
            summary.push({label:'Distinct dates',value:String(result.summary.distinctCount)});
          if(next&&typeof result.summary?.latest==='string')summary.push({label:next.label,value:result.summary.latest});
          return {columns:brief.fields.map(({name,label})=>({key:name,label})),
            rows:result.rows.map(({payload,receipt})=>({id:receipt.recordId,fields:payload})),
            nextCursor:result.nextCursor,...(group?{groupBy:group.name}:{}),...(summary.length?{summary}:{})};
        }catch{return;}
      }
      return {documents:[],contracts:[input,output],...(options.allowedRoute?{chatTools:[tool]}:{}),
        compilerContracts:[{id:input.id,revision,presentationFields:Object.fromEntries(brief.fields.map(f=>[f.name,'string']))},{id:output.id,revision}],
        surfaces:[{id:n.route,revision,title:brief.title,nativeForm:{...(options.history?{readProjection}:{}),async submit(request){
          if(request.actionId!==n.action||request.activation.extensionId!==id)return denied;
          const p=input.parse(request.input);
          const scope:Scope=Object.freeze({source:{kind:'form' as const,request},activation:request.activation,input:p.ok?p.value:request.input,
            sessionId:request.sessionId,operationId:'form:'+request.requestId,signal:options.formSignal});
          if(!await authorized(scope))return denied;
          if(!p.ok){
            const fieldErrors=Object.fromEntries(brief.fields.flatMap(({name})=>{
              const issue=p.issues.find(issue=>issue.path==='$.'+name);
              return issue?[[name,issue.message]]:[];
            }));
            return {ok:false,code:'NATIVE_CONTRACT_REJECTED',message:'Check the declared record fields.',fieldErrors};
          }
          return scopes.run(scope,()=>request.dispatch(scope));
        }}}],
        capabilities:[{id:n.capability,revision,effect:'write',input,output,permissions:[n.action],idempotency:'keyed',
          async invoke(value,ctx){
            const scope=scopes.getStore();
            const p=input.parse(value);
            if(!scope||!p.ok||canonical(scope.input)!==canonical(p.value)||!await authorized(scope))throw Error('BUILDER_APPEND_DENIED');
            const result=await runStage04Worker({program,inputs:p.value,policy:options.workerPolicy,signal:scope.signal});
            if(!await authorized(scope))throw Error('BUILDER_APPEND_REVOKED');
            const activationId=scope.source.kind==='chat'?scope.source.subject.write?.workflowActivationVersion:undefined;
            const receipt=broker.commitStage04Intent({invocation:{...principal,extensionId:id,actionId:n.action,actionRevision:revision,
              selection:{release:scope.activation.releaseVersion,occurrence:String(scope.activation.selectionOccurrence)},
              activationId:activationId??epoch(scope.activation),operationId:scope.operationId,nativeRunId:ctx.runId,
              programDigest:packet.envelope.programDigest,inputDigest:digest(p.value),effect:'artifact.append',resource:n.artifact,
              originSessionId:scope.sessionId},result,authorize:()=>current(scope)?'allow':'stale',signal:scope.signal});
            options.onRecord?.({recordId:receipt.recordId,runId:ctx.runId});
            return {recordId:receipt.recordId};
          }}],
        async authorizeDispatch(args){
          const scope=scopes.getStore(),mount=host.current();
          if(!scope||args.context!==scope||!mount||args.request.actionId!==n.action||args.request.generation!==mount.generation||
            args.releaseVersion!==scope.activation.releaseVersion||args.selectionRevision!==scope.activation.selectionOccurrence)return;
          const p=input.parse(args.request.input);
          if(!p.ok||canonical(scope.input)!==canonical(p.value)||!await authorized(scope))return;
          return {actor:principal.actorId,permissions:[n.action]};
        },
        close(){broker.close();},
      };
    },
  };
}
