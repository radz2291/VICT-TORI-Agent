import {randomUUID} from 'node:crypto';
import {isBuilderCandidate,validCandidateId,type BuilderCandidate} from './handoff.ts';
import {parseStage04ReviewId} from '../operator/owner-port.ts';
import {type openDetachedForm} from './detached.ts';

export type PreviewCommand=
  |Readonly<{kind:'try-form';candidateId:string}>
  |Readonly<{kind:'close-form';candidateId:string;previewId:string}>
  |Readonly<{kind:'save-form';candidateId:string;previewId:string;actionId:string;requestId:string;input:unknown}>;
type Scope=Readonly<{actorId:string;workspaceId:string;sessionId:string}>;
type Runtime=Awaited<ReturnType<typeof openDetachedForm>>;
type Entry={candidate:BuilderCandidate;id:string;expires:number;ctl:AbortController;worker:Promise<Runtime>;
  expiryTimer:ReturnType<typeof setTimeout>};

const unavailable={status:404,body:{code:'BUILDER_PREVIEW_UNAVAILABLE'}} as const;
const stale={status:409,body:{code:'BUILDER_PREVIEW_STALE'}} as const;
const ok={status:200,body:{ok:true}} as const;
const saveUnavailable={status:409,body:{code:'BUILDER_PREVIEW_SAVE_UNAVAILABLE'}} as const;
export function parsePreviewCommand(value:unknown):PreviewCommand|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const v=value as Record<string,unknown>,count=Object.keys(v).length;
  if(!validCandidateId(v.candidateId))return;
  if(v.kind==='try-form'&&count===2)return {kind:v.kind,candidateId:v.candidateId};
  if(!parseStage04ReviewId(v.previewId))return;
  const selected={candidateId:v.candidateId,previewId:v.previewId};
  if(v.kind==='close-form'&&count===3)return {kind:v.kind,...selected};
  if(v.kind==='save-form'&&count===6&&parseStage04ReviewId(v.requestId)&&
    typeof v.actionId==='string'&&Object.hasOwn(v,'input'))return {kind:v.kind,...selected,actionId:v.actionId,requestId:v.requestId,input:v.input};
}

export function createInteractivePreviews(options:{
  validityMs:number;now?:()=>number;
  open:(candidate:BuilderCandidate,scope:Scope,signal:AbortSignal)=>Promise<Runtime>;
}){
  if(!Number.isSafeInteger(options.validityMs)||options.validityMs<1||options.validityMs>2147483647)throw Error('BUILDER_PREVIEW_POLICY');
  const clock=options.now??Date.now,active=new Map<string,Entry>();
  let closed=false;
  const key=(s:Scope)=>JSON.stringify([s.actorId,s.workspaceId,s.sessionId]);
  const drop=async(k:string,entry:Entry)=>{
    if(active.get(k)===entry)active.delete(k);
    clearTimeout(entry.expiryTimer);entry.ctl.abort();
    try{await (await entry.worker).close();}catch{/* Failed opens clean up their own disposable process. */}
  };
  return {
    async close(){closed=true;await Promise.all([...active].map(([k,e])=>drop(k,e)));},
    async handle(candidate:BuilderCandidate,scope:Scope,command:PreviewCommand,authorize:()=>boolean){
      if(closed||!authorize()||!isBuilderCandidate(candidate)||command.candidateId!==candidate.candidateId)return unavailable;
      const k=key(scope);
      let old=active.get(k);
      if(old&&old.expires<=clock()){await drop(k,old);old=active.get(k);}
      if(closed||!authorize())return stale;
      if(command.kind==='try-form'){
        if(old&&old.candidate.treeDigest!==candidate.treeDigest){
          await drop(k,old);old=active.get(k);
          if(closed||!authorize())return stale;
        }
        if(old&&old.candidate.treeDigest!==candidate.treeDigest)return stale;
        if(!old){
          const ctl=new AbortController(), id=randomUUID(), expires=clock()+options.validityMs;
          const entry={} as Entry;
          Object.assign(entry,{candidate,id,expires,ctl,
            worker:Promise.resolve().then(()=>options.open(candidate,scope,ctl.signal)),
            expiryTimer:setTimeout(()=>void drop(k,entry),options.validityMs)});
          active.set(k,entry);old=entry;
        }
        try{
          const worker=await old.worker;
          if(closed||!authorize()||active.get(k)!==old||old.expires<=clock()){await drop(k,old);return stale;}
          return {status:200,body:{ok:true,previewId:old.id,expiresAt:old.expires,form:worker.form}};
        }catch{await drop(k,old);return unavailable;}
      }
      if(!old||old.id!==command.previewId||old.candidate.treeDigest!==candidate.treeDigest)return stale;
      if(command.kind==='close-form'){await drop(k,old);return ok;}
      const valid=()=>!closed&&authorize()&&active.get(k)===old&&old.expires>clock();
      try{
        const worker=await old.worker;
        if(!valid())return stale;
        if(worker.actionId!==command.actionId)return unavailable;
        const {status,fieldErrors}=await worker.submit(command.requestId,command.input);
        if(!valid())return stale;
        if(status===200)return ok;
        if(status===422)return {status:422,body:{ok:false,code:'CONTRACT_REJECTED',fieldErrors}};
        return saveUnavailable;
      }catch{return valid()?saveUnavailable:stale;}
    },
  };
}
