import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import type {NativeActionResult} from '@victframework/application';
import type {CapabilityDefinition} from '@victframework/runtime';
import type {Contract} from '@victframework/sdk';
import type {NativeFormSubmission,TrustedWorkspaceExtension} from '../../../src/extensions/ui-contract.ts';

export const extensionId='tori.form-proof', surfaceId=extensionId+'.workspace', title='Practice form proof';
export const actionId=extensionId+'.save';
const capabilityId=extensionId+'.effect';
type Fields={day:string;note:string};
const inputId=extensionId+'.input', outputId=extensionId+'.result';
function object(value:unknown):Record<string,unknown>|undefined {
  return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:undefined;
}
function contract<T>(id:string, decode:(value:unknown)=>T|undefined):Contract<T>{
  return {id,revision:'1',expected:id,parse(value){
    const result=decode(value);
    return result===undefined?{ok:false,issues:[{code:'TYPE',path:'$',message:'Invalid fixture fields.'}]}:
      {ok:true,value:result,issues:[]};
  }};
}
function readFields(value:unknown):Fields|undefined{
  const row=object(value);
  if(!row||Object.keys(row).length!==2||typeof row.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(row.day)||
    typeof row.note!=='string'||!row.note.trim())return;
  try{if(new Date(row.day+'T00:00:00Z').toISOString().slice(0,10)!==row.day)return;}catch{return;}
  return {day:row.day,note:row.note};
}
const input=contract(inputId,readFields);
const output=contract(outputId,value=>{
  const row=object(value);
  return row?.ok===true&&Object.keys(row).length===1?{ok:true as const}:undefined;
});
const denied={ok:false,code:'NATIVE_DENIED',message:'Form request was not admitted.'} as const;

export const formExtension:TrustedWorkspaceExtension={
  directory:fileURLToPath(new URL('./',import.meta.url)),
  implementationDigest:'sha256:'+createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),
  title,description:'Fictional practice record with stock VICT form controls.',
  open(host){
    const store=new DatabaseSync(join(host.directory,'native-form-proof.sqlite'));
    store.exec('CREATE TABLE IF NOT EXISTS practice (workspace TEXT, request TEXT, day TEXT, note TEXT, run TEXT, PRIMARY KEY(workspace, request))');
    const prior=store.prepare('SELECT 1 FROM practice WHERE workspace=? AND request=?');
    const write=store.prepare('INSERT INTO practice(workspace,request,day,note,run) VALUES (?, ?, ?, ?, ?)');
    const scope=new AsyncLocalStorage<NativeFormSubmission>();
    async function authorized(submission:NativeFormSubmission){
      return submission.actionId===actionId&&submission.activation.extensionId===extensionId&&
        await host.lifecycle.authorizes(submission.activation)&&
        !!await host.authorizeSession(host.ownerActorId,host.workspaceId,submission.sessionId)&&
        host.lifecycle.isCurrent(submission.activation);
    }
    const capability:CapabilityDefinition<Fields,{ok:true}>={
      id:capabilityId, revision:'1',effect:'write',input,output, permissions:[actionId],
      async invoke(fields,ctx){
        const submission=scope.getStore(), bound=readFields(submission?.input);
        if(!submission||!bound||bound.day!==fields.day||bound.note!==fields.note||!await authorized(submission)||
          !host.lifecycle.isCurrent(submission.activation)||prior.get(host.workspaceId,submission.requestId))throw Error('FORM_NOT_ADMITTED');
        // No await between final lease check and durable insertion.
        write.run(host.workspaceId,submission.requestId,fields.day,fields.note,ctx.runId);
        return {ok:true};
      },
    };
    return {
      documents:[], capabilities:[capability],contracts:[input,output],
      compilerContracts:[{id:input.id,revision:'1',presentationFields:{day:'string',note:'string'}},{id:output.id,revision:'1'}],
      surfaces:[{id:surfaceId,revision:'1',title,nativeForm:{
        async submit(submission):Promise<NativeActionResult>{
          if(!await authorized(submission)||prior.get(host.workspaceId,submission.requestId))return denied;
          return scope.run(submission,()=>submission.dispatch(submission));
        },
      }}],
      async authorizeDispatch({request,context,selectionRevision,releaseVersion}){
        const submission=scope.getStore();
        if(!submission||submission!==context||request.input!==submission.input||request.actionId!==submission.actionId||
          selectionRevision!==submission.activation.selectionOccurrence||releaseVersion!==submission.activation.releaseVersion||
          !await authorized(submission))return;
        return {actor:host.ownerActorId,permissions:[actionId]};
      },
      close(){store.close();},
    };
  },
};
