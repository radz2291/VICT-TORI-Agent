import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineContract} from '@victframework/sdk';
import type {NativeWorkspaceChatTool} from '../../src/host/native-fixture.ts';
import type {ExtensionActivation,TrustedWorkspaceExtension} from '../../src/extensions/ui-contract.ts';
import {parseBrief} from '../../src/stage04/builder/author.mjs';
import {runNativeAuthor,CandidateStaging} from '../../src/stage04/builder/staging.mjs';
import {Stage04WorkerBroker} from '../../src/stage04/worker/broker.mjs';
import {canonical,digest} from '../../src/stage04/worker/program.mjs';
import {runStage04Worker} from '../../src/stage04/worker/isolate.mjs';

export const extensionId='tori.builder',actionId=extensionId+'.prepare',capabilityId=actionId+'.effect',revision='1';
const denied={ok:false,code:'BUILDER_NOT_ADMITTED',message:'Candidate preparation was not admitted.'} as const;
const invalid={ok:false,issues:[{code:'invalid_type',path:'$',message:'Use a supported typed extension brief.'}]} as const;
const program={version:1,fields:{brief:{codec:'text',required:true}},output:{brief:'brief'},
  effect:{kind:'candidate.prepare',resource:'tori.extension-candidate'}};
export const briefContract=defineContract({
  id:actionId+'.input',revision,expected:'A typed extension brief without authority data',
  descriptiveJsonSchema:{type:'object',additionalProperties:false,required:['slug','title','description','fields'],
    properties:{slug:{type:'string'},title:{type:'string'},description:{type:'string'},fields:{type:'array',items:{
      type:'object',additionalProperties:false,required:['name','label','codec','required'],
      properties:{name:{type:'string'},label:{type:'string'},codec:{enum:['text','date','https']},required:{type:'boolean'},role:{enum:['group-date','next-step']}}}}}},
  parse(value){try{return {ok:true,value:parseBrief(value)};}catch{return invalid;}},
});
const output=defineContract<{candidateId:string;revision:'1';treeDigest:string}>({
  id:actionId+'.result',revision,expected:'Durable staged candidate receipt, not approval or activation',
  parse(value){
    if(!value||typeof value!=='object'||Object.keys(value).length!==3)return invalid;
    const r=value as Record<string,unknown>;
    return typeof r.candidateId==='string'&&/^[a-f0-9]{32}$/.test(r.candidateId)&&r.revision==='1'&&
      typeof r.treeDigest==='string'&&/^sha256:[a-f0-9]{64}$/.test(r.treeDigest)
      ? {ok:true,value:{candidateId:r.candidateId,revision:'1',treeDigest:r.treeDigest}} : invalid;
  }
});
type Scope=Readonly<{subject:Parameters<NativeWorkspaceChatTool['invoke']>[0];activation:ExtensionActivation;input:unknown}>;
const epoch=(a:ExtensionActivation)=>JSON.stringify([a.releaseVersion,a.selectionOccurrence,a.epoch]);
export function openBuilder(options:Readonly<{
  workerPolicy:Parameters<typeof runStage04Worker>[0]['policy'];authorPolicy:{wallMs:number;messageBytes:number};
  packageSetDigest:string;allowedRoute:NativeWorkspaceChatTool['modelRouteSupported'];onReceipt?:(receipt:unknown)=>void;
}>):TrustedWorkspaceExtension {
  const files=[import.meta.url,new URL('../../src/stage04/builder/author.mjs',import.meta.url),
    new URL('../../src/stage04/builder/author-entry.mjs',import.meta.url),new URL('../../src/stage04/builder/staging.mjs',import.meta.url)];
  const implementationDigest=digest(files.map(file=>'sha256:'+createHash('sha256').update(readFileSync(new URL(file))).digest('hex')));
  return {
    directory:fileURLToPath(new URL('./',import.meta.url)), implementationDigest,title:'Extension Builder',
    description:'Prepare an inspectable native extension candidate without installing it.',
    open(host){
      const broker=new Stage04WorkerBroker(join(host.directory,'stage04-worker.sqlite'));
      const stages=new CandidateStaging(join(host.directory,'stage04-staging.sqlite'));
      const scopes=new AsyncLocalStorage<Scope>(),capture=()=>host.lifecycle.capture(extensionId);
      async function allowed(scope:Scope){
        const s=scope.subject;
        if(scopes.getStore()!==scope||!s.write||!s.signal||s.signal.aborted||
          s.epoch!==epoch(scope.activation)||!await host.lifecycle.authorizes(scope.activation))return false;
        const session=await host.authorizeSession(s.actorId,s.workspaceId,s.sessionId);
        return session?.threadId===s.threadId&&await s.write.authorizes()&&!s.signal.aborted&&host.lifecycle.isCurrent(scope.activation);
      }
      const tool:NativeWorkspaceChatTool={
        actionId,description:'Prepare an extension for a workspace log. Map its title, short description, and date, text, or HTTPS fields. Use roles group-date and next-step when requested. Cannot install it.',
        input:briefContract,write:{capabilityId,capabilityRevision:revision,permissions:[actionId],output},modelRouteSupported:options.allowedRoute,
        admissionEpoch(){const a=capture();return a&&epoch(a);},
        async eligible(s){
          const a=capture();
          return !!a&&s.actorId===host.ownerActorId&&s.workspaceId===host.workspaceId&&s.profileId==='tori'&&
            s.releaseVersion===a.releaseVersion&&s.selectionRevision===a.selectionOccurrence&&await host.lifecycle.authorizes(a);
        },
        async invoke(subject,value){
          const activation=capture(),mount=host.current(),parsed=briefContract.parse(value);
          if(!activation||!mount||!subject.write||!parsed.ok||!await this.eligible(subject))return denied;
          const scope=Object.freeze({subject,activation,input:parsed.value});
          return scopes.run(scope,async()=>{
            const result=await mount.host.dispatch({actionId,generation:mount.generation,input:parsed.value},scope);
            if(result.ok&&result.receipt)options.onReceipt?.(result.receipt);
            return result;
          });
        },
      };
      return {documents:[],surfaces:[],chatTools:[tool],contracts:[briefContract,output],
        compilerContracts:[briefContract,output].map(({id,revision})=>({id,revision})),
        capabilities:[{id:capabilityId,revision,input:briefContract,output,effect:'write',permissions:[actionId],idempotency:'keyed',
          async invoke(value,ctx){
            const scope=scopes.getStore(),s=scope?.subject,d=s?.write;
            if(!scope||!s||!s.signal||!d||canonical(value)!==canonical(scope.input)||!await allowed(scope))throw Error('BUILDER_NOT_ADMITTED');
            const principal={workspaceId:s.workspaceId,actorId:s.actorId};
            const candidateId=createHash('sha256').update(canonical([principal,d.idempotencyKey])).digest('hex').slice(0,32);
            const inputs={brief:canonical(value)};
            const result=await runStage04Worker({program,inputs,policy:options.workerPolicy,signal:s.signal});
            if(!await allowed(scope))throw Error('BUILDER_REVOKED');
            const current=()=>!s.signal?.aborted&&host.lifecycle.isCurrent(scope.activation)?'allow':'stale';
            const invocation={...principal,extensionId,actionId,actionRevision:revision,
              selection:{release:s.releaseVersion,occurrence:String(s.selectionRevision)},activationId:d.workflowActivationVersion,
              operationId:d.idempotencyKey,nativeRunId:ctx.runId,programDigest:digest(program),inputDigest:digest(inputs),
              effect:'candidate.prepare',resource:program.effect.resource,originSessionId:s.sessionId,proposalId:candidateId,candidateRevision:revision};
            // Only an exact trusted qualification host may add this fence. Default native
            // approval must still pass allowed(scope); the extension never manufactures a permit.
            const bound=(d as typeof d & {bindQualificationBroker?(runId:string):
              (binding:typeof invocation,verb:string)=>'allow'|'denied'}).bindQualificationBroker?.(ctx.runId);
            const commitCheck=(binding:typeof invocation)=>{
              const state=current();
              return state!=='allow'?state:!bound||bound(binding,'commit')==='allow'?'allow':'denied';
            };
            const prepared=broker.commitStage04Intent({invocation,result,authorize:commitCheck,signal:s.signal});
            const stored=broker.read({scope:{...principal,extensionId,effect:'candidate.prepare',resource:program.effect.resource},
              recordId:prepared.recordId,authorize:current,signal:s.signal});
            if(!stored||typeof stored.payload.brief!=='string')throw Error('BUILDER_PREPARATION_UNAVAILABLE');
            const packet=await runNativeAuthor({value:JSON.parse(stored.payload.brief),candidateId,
              base:{release:s.releaseVersion,occurrence:s.selectionRevision},packageSetDigest:options.packageSetDigest},
              {...options.authorPolicy,signal:s.signal});
            if(!await allowed(scope))throw Error('BUILDER_REVOKED');
            return stages.put(principal,packet,()=>commitCheck(invocation),s.signal);
          }}],
        async authorizeDispatch(args){
          const scope=scopes.getStore(),mount=host.current();
          if(!scope||args.context!==scope||!mount||args.request.actionId!==actionId||args.request.generation!==mount.generation||
            args.releaseVersion!==scope.activation.releaseVersion||args.selectionRevision!==scope.activation.selectionOccurrence||
            canonical(args.request.input)!==canonical(scope.input)||!await allowed(scope))return;
          return {actor:scope.subject.actorId,permissions:[actionId]};
        },
        close(){stages.close();broker.close();},
      };
    },
  };
}
