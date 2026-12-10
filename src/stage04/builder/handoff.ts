import {DatabaseSync} from 'node:sqlite';
import type {NativeFormSurfaceView} from '../../extensions/ui-contract.ts';
import {verifyPacket} from './staging.mjs';
import {names,modulePath,parseBrief} from './author.mjs';
import {parseStage04ReviewId} from '../operator/owner-port.ts';

export const builderSurface='tori.builder.workspace';
export const validCandidateId=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
export type BuilderCandidate=Readonly<{candidateId:string;revision:'1';treeDigest:string}>;
type Scope=Readonly<{actorId:string;workspaceId:string;sessionId:string}>;
type Handoff=Readonly<BuilderCandidate & {runId:string;reviewId?:string}>;
export type BuilderReviewView=Readonly<BuilderCandidate & {
  title:string;description:string;base:Readonly<{release:string;occurrence:number}>;
  requestedAccess:readonly string[];preview:NativeFormSurfaceView;declaration:string;reviewId?:string;canTry?:boolean;
}>;
export function isBuilderCandidate(value:unknown):value is BuilderCandidate{
  if(!value||typeof value!=='object')return false;
  const v=value as Record<string,unknown>;
  return validCandidateId(v.candidateId)&&v.revision==='1'&&typeof v.treeDigest==='string'&&/^sha256:[a-f0-9]{64}$/.test(v.treeDigest);
}
export function openBuilderHandoffs(path:string){
  const db=new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS tori_builder_handoff_v1 (
    actor TEXT NOT NULL, workspace TEXT NOT NULL, session TEXT NOT NULL,
    candidate TEXT NOT NULL, revision TEXT NOT NULL, digest TEXT NOT NULL, run TEXT NOT NULL,
    review TEXT, PRIMARY KEY(actor,workspace,session,candidate)) STRICT`);
  const scope=(x:Scope)=>[x.actorId,x.workspaceId,x.sessionId] as const;
  const select='SELECT candidate,revision,digest,run,review FROM tori_builder_handoff_v1 WHERE actor=? AND workspace=? AND session=?';
  return {
    close:()=>db.close(),
    publish(x:Scope,record:Handoff,authorize:()=>boolean){
      if(!isBuilderCandidate(record)||!record.runId||
        record.reviewId!==undefined&&!parseStage04ReviewId(record.reviewId))throw Error('BUILDER_HANDOFF_INVALID');
      try{
        db.exec('BEGIN IMMEDIATE');
        if(!authorize())throw Error('BUILDER_HANDOFF_STALE');
        const key=[...scope(x),record.candidateId] as const,prior=db.prepare(select+' AND candidate=?').get(...key);
        if(prior&&(prior.revision!==record.revision||prior.digest!==record.treeDigest||prior.run!==record.runId||
          (record.reviewId!==undefined&&prior.review!==null&&prior.review!==record.reviewId)))throw Error('BUILDER_HANDOFF_CONFLICT');
        if(!prior)db.prepare('INSERT INTO tori_builder_handoff_v1 VALUES (?,?,?,?,?,?,?,?)')
          .run(...key,record.revision,record.treeDigest,record.runId,record.reviewId??null);
        else if(record.reviewId!==undefined&&prior.review===null)
          db.prepare('UPDATE tori_builder_handoff_v1 SET review=? WHERE actor=? AND workspace=? AND session=? AND candidate=?')
            .run(record.reviewId,...key);
        db.exec('COMMIT');
      }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
    },
    read(x:Scope,candidateId:string|undefined,authorize:()=>boolean):Handoff|undefined{
      if(!authorize()||candidateId!==undefined&&!validCandidateId(candidateId))return;
      const row=candidateId===undefined?db.prepare(select+' ORDER BY rowid DESC LIMIT 1').get(...scope(x)):
        db.prepare(select+' AND candidate=?').get(...scope(x),candidateId);
      if(!row||!authorize()||typeof row.run!=='string')return;
      const body={candidateId:row.candidate,revision:row.revision,treeDigest:row.digest};
      if(!isBuilderCandidate(body))return;
      return {...body,runId:row.run,...(parseStage04ReviewId(row.review)?{reviewId:row.review}:{})};
    },
  };
}
export function builderReviewView(packet:any,entry:Handoff):BuilderReviewView|undefined{
  verifyPacket(packet);
  const e=packet.envelope;
  if(e.candidateId!==entry.candidateId||e.revision!==entry.revision||e.treeDigest!==entry.treeDigest)return;
  const {title,description}=parseBrief(JSON.parse(packet.files['presentation.json']));
  const preview=JSON.parse(packet.files['preview.json']) as NativeFormSurfaceView;
  const n=names(e.extensionId);
  if(preview.plan.applicationVersion!==e.compiled.structure||preview.plan.routes.length!==1||
    !preview.plan.routes.some(r=>r.route.id===n.route&&r.route.path===preview.path)||
    Object.keys(preview.plan.actions).length!==1||!Object.hasOwn(preview.plan.actions,n.action))return;
  return {title,description,candidateId:entry.candidateId,revision:'1',treeDigest:e.treeDigest,base:e.base,
    requestedAccess:e.grants,preview,declaration:packet.files[modulePath],...(entry.reviewId?{reviewId:entry.reviewId}:{})};
}
