import type {AuthenticatedActorContext} from '@victframework/runtime';
import type {openStage04Operator,Stage04Review} from './index.ts';

export const stage04OwnerReviewEndpoint='/api/environment/extension-review';
export const stage04ReviewFragment='#extensions-review/';
export type Stage04OwnerApproval=Readonly<{id:string;hash:string}>;
export type Stage04OwnerReviewView=Readonly<{
  id:string;hash:string;candidateId:string;revision:string;kind:'install'|'rollback';
  candidateDigest:string;release:string;occurrence:number;targetRelease:string;expiresAt:number;
  grantedCapabilities:readonly string[];configDiff:unknown;dataTransition:unknown;
}>;
export type Stage04OwnerReviewPort=Readonly<{
  read(id?:string):Promise<Stage04OwnerReviewView|undefined>;
  canPrepareRollback?():Promise<boolean>;
  prepareRollback?():Promise<{status:number;body:unknown}>;
  approve(input:Stage04OwnerApproval):Promise<{status:number;body:unknown}>;
}>;
export const parseStage04ReviewId=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
export function parseStage04OwnerApproval(value:unknown):Stage04OwnerApproval|undefined {
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const row=value as Record<string,unknown>;
  if(Object.keys(row).length===2&&parseStage04ReviewId(row.id)&&typeof row.hash==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(row.hash))
    return {id:row.id,hash:row.hash};
}

/** Use only for the same owner workspace as this local bootstrap cookie.
 * Browser does not choose owner, evidence, grants, target or occurrence. */
export function bindStage04OwnerReview(input:Readonly<{
  operator:Pick<ReturnType<typeof openStage04Operator>,'approve'>;
  owner():Promise<AuthenticatedActorContext|undefined>;
  reviewed(id?:string):Promise<Readonly<{review:Stage04Review;view:Stage04OwnerReviewView}>|undefined>;
  canPrepareRollback?():Promise<boolean>;
  prepareRollback?():Promise<Stage04OwnerReviewView>;
}>):Stage04OwnerReviewPort {
  return Object.freeze({
    async read(id){
      if(!await input.owner()||id!==undefined&&!parseStage04ReviewId(id))return;
      const found=await input.reviewed(id);
      return found&&(id===undefined||found.review.id===id&&found.view.id===id)?found.view:undefined;
    },
    ...(input.prepareRollback?{
      async canPrepareRollback(){return !!await input.owner()&&!!await input.canPrepareRollback?.();},
      async prepareRollback(){
        if(!await input.owner())return {status:403,body:{error:'DENIED'}};
        try{return {status:200,body:{review:await input.prepareRollback!()}};}
        catch{return {status:409,body:{error:'STALE'}};}
      },
    }:{}),
    async approve(intent){
      const owner=await input.owner();
      if(!owner)return {status:403,body:{error:'DENIED'}};
      const found=await input.reviewed(intent.id);
      if(!found||found.review.id!==intent.id||found.review.hash!==intent.hash||
         found.view.id!==intent.id||found.view.hash!==intent.hash)
        return {status:409,body:{error:'STALE'}};
      try{
        const result=await input.operator.approve(owner,found.review);
        return {status:result.status==='selected-unavailable'?503:200,body:result};
      }catch(error){
        const code=error instanceof Error?error.message:'';
        if(code==='TORI_STAGE04_OWNER_REQUIRED')return {status:403,body:{error:'DENIED'}};
        if(/^TORI_STAGE04_(CHANGED_REVIEW|STALE|UNPUBLISHED|CANDIDATE|AUTHORITY_OR_EVIDENCE)$/.test(code))
          return {status:409,body:{error:'STALE'}};
        return {status:503,body:{error:'UNAVAILABLE'}};
      }
    }
  });
}
