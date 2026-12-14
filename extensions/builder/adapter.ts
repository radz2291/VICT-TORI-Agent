import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineContract} from '@victframework/sdk';
import type {InputValidationFeedbackPolicy} from '@victframework/mastra';
import type {NativeWorkspaceChatTool} from '../../src/host/native-fixture.ts';
import type {ExtensionActivation,ExtensionSurfaceResponse,TrustedWorkspaceExtension} from '../../src/extensions/ui-contract.ts';
import {BuilderFieldNameIssue,builderFieldNamePattern,builderSlugPattern,parseBrief} from '../../src/stage04/builder/author.mjs';
import {parsePreviewCommand,type PreviewCommand} from '../../src/stage04/builder/interactive.ts';
import {builderReviewView,builderSurface,isBuilderCandidate,openBuilderHandoffs,validCandidateId,type BuilderCandidate} from '../../src/stage04/builder/handoff.ts';
import {runNativeAuthor,CandidateStaging} from '../../src/stage04/builder/staging.mjs';
import {Stage04WorkerBroker} from '../../src/stage04/worker/broker.mjs';
import {canonical,digest} from '../../src/stage04/worker/program.mjs';
import {runStage04Worker} from '../../src/stage04/worker/isolate.mjs';

export const extensionId='tori.builder',actionId=extensionId+'.prepare',capabilityId=actionId+'.effect',revision='1';
const denied={ok:false,code:'BUILDER_NOT_ADMITTED',message:'Candidate preparation was not admitted.'} as const;
const invalid={ok:false,issues:[{code:'invalid_type',path:'$',message:'Use a supported typed extension brief.'}]} as const;
const fieldNameHint='Start with a lowercase letter and use only letters or digits, for example practiceDate.';
const uniqueFieldNameHint='Use a unique field name. The names id, constructor and prototype are reserved.';
const builderInputFeedback:InputValidationFeedbackPolicy={
  fields:['fields','name'],
  expectedHints:[fieldNameHint,uniqueFieldNameHint],
  format(issues){
    return {code:'VICT_TOOL_INPUT_INVALID',issues:issues.flatMap(({path,rule})=>
      path.length===3&&path[0]==='fields'&&typeof path[1]==='number'&&path[2]==='name'&&
      (rule==='invalid_format'||rule==='invalid_value') ? [{
        path,rule,expected:rule==='invalid_format'?fieldNameHint:uniqueFieldNameHint,
      }] : [])};
  },
};
const program={version:1,fields:{brief:{codec:'text',required:true}},output:{brief:'brief'},
  effect:{kind:'candidate.prepare',resource:'tori.extension-candidate'}};
export const briefContract=defineContract({
  id:actionId+'.input',revision,expected:'A typed extension brief without authority data',
  descriptiveJsonSchema:{type:'object',additionalProperties:false,required:['slug','title','description','fields'],
    properties:{
      slug:{type:'string',pattern:builderSlugPattern},
      title:{type:'string',description:'A nonblank title.'},
      description:{type:'string',description:'A nonblank description.'},
      fields:{type:'array',minItems:1,description:'Use at least one required field.',items:{
        type:'object',additionalProperties:false,required:['name','label','codec','required'],
        properties:{
          name:{type:'string',pattern:builderFieldNamePattern,description:fieldNameHint+' '+uniqueFieldNameHint},
          label:{type:'string',description:'A nonblank form label.'},
          codec:{enum:['text','date','https']},
          required:{type:'boolean'},
          role:{enum:['group-date','next-step'],description:'Use each role at most once. Group-date needs a required date field. Next-step needs a text field.'},
        },
      }},
    }},
  parse(value){
    try{return {ok:true,value:parseBrief(value)};}
    catch(error){
      if(error instanceof BuilderFieldNameIssue)return {ok:false,issues:[{
        code:error.code,path:error.path,message:'Use a valid Builder field name.',
      }]};
      return invalid;
    }
  },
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
  packageSetDigest:string;allowedRoute?:NativeWorkspaceChatTool['modelRouteSupported'];onReceipt?:(receipt:unknown)=>void;
  chatModelHint?:string;
  previewForm?:(candidate:BuilderCandidate,scope:{actorId:string;workspaceId:string;sessionId:string},
    command:PreviewCommand,authorizes:()=>boolean|Promise<boolean>)=>Promise<ExtensionSurfaceResponse>;
  /** Trusted integration; must verify detached evidence and prepare a native proposal only. */
  prepareOwnerReview?:(candidate:BuilderCandidate,scope:{actorId:string;workspaceId:string;sessionId:string},signal:AbortSignal)=>
    Promise<Readonly<{id:string;candidateId:string;revision:string;kind:'install'|'rollback'}>|undefined>;
}>):TrustedWorkspaceExtension {
  const providerRequirement=options.allowedRoute
    ?{modelRouteSupported:options.allowedRoute}
    :{requiredProviderCapabilities:['chat','nativeTools'] as const};
  const instructions=readFileSync(new URL('./runtime-skill/SKILL.md',import.meta.url),'utf8');
  const workflow=readFileSync(new URL('./runtime-skill/references/workflow.md',import.meta.url),'utf8');
  const runtimeSkill=Object.freeze({
    name:'tori-extension-builder',extensionId,revision:digest({instructions,workflow}),
    description:'Build or try a workspace log such as Daily Reset or Film Practice Log.',
    instructions,references:Object.freeze({'workflow.md':workflow}),
  });
  const files=[new URL(import.meta.url),new URL('../../src/stage04/builder/author.mjs',import.meta.url),
    new URL('../../src/stage04/builder/author-entry.mjs',import.meta.url),new URL('../../src/stage04/builder/staging.mjs',import.meta.url),new URL('../../src/stage04/builder/handoff.ts',import.meta.url)];
  const implementationDigest=digest([runtimeSkill.revision,...files.map(file=>
    'sha256:'+createHash('sha256').update(readFileSync(file)).digest('hex'))]);
  return {
    directory:fileURLToPath(new URL('./',import.meta.url)), implementationDigest,title:'Extension Builder',
    description:'Prepare an inspectable native extension candidate without installing it.',
    open(host){
      const broker=new Stage04WorkerBroker(join(host.directory,'stage04-worker.sqlite'));
      const stages=new CandidateStaging(join(host.directory,'stage04-staging.sqlite'));
      const handoffs=openBuilderHandoffs(join(host.directory,'stage04-builder-handoff.sqlite'));
      const scopes=new AsyncLocalStorage<Scope>(),capture=()=>host.lifecycle.capture(extensionId);
      const principal=(sessionId:string)=>({actorId:host.ownerActorId,workspaceId:host.workspaceId,sessionId});
      async function readPreview(sessionId:string,candidateId?:string){
        const a=capture(),scope=principal(sessionId);
        if(!a||!await host.lifecycle.authorizes(a)||!await host.authorizeSession(scope.actorId,scope.workspaceId,sessionId))return;
        const current=()=>host.lifecycle.isCurrent(a), row=handoffs.read(scope,candidateId,current);
        if(!row)return;
        const packet=stages.read(scope,row.candidateId,row.revision,()=>current()?'allow':'stale');
        const shown=packet&&builderReviewView(packet,row);
        if(current()&&shown)return {...shown,canTry:!!options.previewForm&&
          shown.base.release===a.releaseVersion&&shown.base.occurrence===a.selectionOccurrence};
      }
      async function allowed(scope:Scope){
        const s=scope.subject;
        if(scopes.getStore()!==scope||!s.write||!s.signal||s.signal.aborted||
          s.epoch!==epoch(scope.activation)||!await host.lifecycle.authorizes(scope.activation))return false;
        const session=await host.authorizeSession(s.actorId,s.workspaceId,s.sessionId);
        return session?.threadId===s.threadId&&await s.write.authorizes()&&!s.signal.aborted&&host.lifecycle.isCurrent(scope.activation);
      }
      const tool:NativeWorkspaceChatTool={
        actionId,description:'Prepare an extension for a workspace log. Map its title, short description, and date, text, or HTTPS fields. Use roles group-date and next-step when requested. Cannot install it.',
        inputValidationFeedback:builderInputFeedback,
        input:briefContract,write:{capabilityId,capabilityRevision:revision,permissions:[actionId],output},...providerRequirement,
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
            if(result.ok&&result.receipt?.runStatus==='completed'&&result.receipt.actionId===actionId&&
              result.receipt.activationVersion===subject.write?.workflowActivationVersion&&
              result.receipt.releaseVersion===subject.releaseVersion&&result.receipt.generation===mount.generation&&
              isBuilderCandidate(result.value)&&subject.signal&&!subject.signal.aborted&&host.lifecycle.isCurrent(activation)){
              const scope=principal(subject.sessionId),candidate=result.value;
              const allowed=()=>!subject.signal?.aborted&&host.lifecycle.isCurrent(activation);
              const record={...candidate,runId:result.receipt.runId};
              handoffs.publish(scope,record,allowed);
              try{
                const review=await options.prepareOwnerReview?.(candidate,scope,subject.signal);
                if(review?.candidateId===candidate.candidateId&&review.revision===candidate.revision&&review.kind==='install'&&allowed())
                  handoffs.publish(scope,{...record,reviewId:review.id},allowed);
              }catch{/* Show the verified preview without an installation link. */}
              options.onReceipt?.(result.receipt);
            }
            return result;
          });
        },
      };
      return {documents:[],surfaces:[{id:builderSurface,revision,title:'Extension Builder',async handle(request){
          if(request.method==='POST'){
            const cmd=parsePreviewCommand(request.command);
            if(!cmd||request.tail||request.query.size||!options.previewForm)return {status:404,body:{code:'UNAVAILABLE'}};
            const staged=await readPreview(request.sessionId,cmd.candidateId);
            if(!staged?.canTry||!host.lifecycle.isCurrent(request.activation))return {status:404,body:{code:'UNAVAILABLE'}};
            const candidate={candidateId:staged.candidateId,revision:staged.revision,treeDigest:staged.treeDigest};
            const scope=principal(request.sessionId);
            const current=async()=>await host.lifecycle.authorizes(request.activation)&&
              !!await host.authorizeSession(scope.actorId,scope.workspaceId,scope.sessionId)&&host.lifecycle.isCurrent(request.activation);
            return options.previewForm(candidate,scope,cmd,current);
          }
          if(request.tail||[...request.query.keys()].some(k=>k!=='candidate')||
            request.query.getAll('candidate').length>1)return {status:404,body:{code:'UNAVAILABLE'}};
          const candidate=request.query.get('candidate');
          if(candidate!==null&&!validCandidateId(candidate))return {status:404,body:{code:'UNAVAILABLE'}};
          const review=await readPreview(request.sessionId,candidate??undefined);
          const chatModelHint=review?undefined:(await host.readChatToolStatus?.(request.sessionId,actionId)??options.chatModelHint);
          return candidate&&!review?{status:404,body:{code:'UNAVAILABLE'}}:{status:200,body:{review:review??null,
            ...(chatModelHint?{chatModelHint}:{})}};
        }}],
        async artifactReference(sessionId){
          const review=await readPreview(sessionId);
          if(review)return {surfaceId:builderSurface,artifactId:review.candidateId,label:'Preview '+review.title};
        },
        chatTools:[tool],
        chatSkills:[{
          id:extensionId+'.guidance',manifestRevision:revision,skill:runtimeSkill,...providerRequirement,
          admissionEpoch(){const a=capture();return a&&epoch(a);},
          async eligible(s){
            const a=capture();
            return !!a&&s.actorId===host.ownerActorId&&s.workspaceId===host.workspaceId&&s.profileId==='tori'&&
              s.releaseVersion===a.releaseVersion&&s.selectionRevision===a.selectionOccurrence&&await host.lifecycle.authorizes(a);
          },
        }],
        contracts:[briefContract,output],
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
            const current=()=>!s.signal?.aborted&&d.stillAssigned()&&host.lifecycle.isCurrent(scope.activation)?'allow':'stale';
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
        close(){try{handoffs.close();}finally{stages.close();broker.close();}},
      };
    },
  };
}
