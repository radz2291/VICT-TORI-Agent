import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {loadExtensionPackage} from '../../extensions/index.ts';
import {canonical,digest} from '../worker/program.mjs';
import {hash,modulePath,treeDigest} from './author.mjs';

const paths=['extension.yaml',modulePath,'program.json','presentation.json','preview.json'];
const entry=fileURLToPath(new URL('./author-entry.mjs',import.meta.url));
const bad=(code='BUILDER_STAGING_MISMATCH')=>{throw Object.assign(Error(code),{code});};

export async function runNativeAuthor(input,{signal,wallMs,messageBytes}){
  if(!Number.isSafeInteger(wallMs)||wallMs<1||wallMs>2147483647||!Number.isSafeInteger(messageBytes)||messageBytes<1)bad('BUILDER_AUTHOR_POLICY');
  const bytes=canonical(input);
  if(Buffer.byteLength(bytes)>messageBytes)bad('BUILDER_AUTHOR_BUDGET');
  signal?.throwIfAborted();
  return await new Promise((resolve,reject)=>{
    const cp=spawn(process.execPath,[entry],{stdio:['pipe','pipe','ignore'],env:{}});
    let total=0,failure;
    const chunks=[],stop=code=>{failure??=code;cp.kill('SIGKILL');};
    const cancel=()=>stop('BUILDER_AUTHOR_CANCELLED');
    const timer=setTimeout(()=>stop('BUILDER_AUTHOR_BUDGET'),wallMs);
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted)cancel();
    cp.on('error',()=>stop('BUILDER_AUTHOR_UNAVAILABLE'));cp.stdin.on('error',()=>{});
    cp.stdout.on('data',chunk=>{total+=chunk.length;
      if(total>messageBytes)stop('BUILDER_AUTHOR_BUDGET');if(!failure)chunks.push(chunk);});
    cp.once('close',status=>{
      clearTimeout(timer);signal?.removeEventListener('abort',cancel);
      if(failure||status!==0)return reject(Error(failure??'BUILDER_AUTHOR_REFUSED'));
      try{resolve(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))));}
      catch{reject(Error('BUILDER_AUTHOR_PROTOCOL'));}
    });
    cp.stdin.end(bytes);
  });
}
export function verifyPacket(packet){
  const {envelope,files}=packet;
  if(!files||Object.keys(files).length!==paths.length||paths.some(p=>typeof files[p]!=='string')||!envelope||
    treeDigest(files)!==envelope.treeDigest||digest(JSON.parse(files['program.json']))!==envelope.programDigest||
    canonical(packet.brief)!==files['presentation.json'])bad();
}
export class CandidateStaging {
  #db;
  constructor(path){
    this.#db=new DatabaseSync(path);
    this.#db.exec(`CREATE TABLE IF NOT EXISTS tori_build_staging_v1 (
      workspace TEXT NOT NULL, actor TEXT NOT NULL, id TEXT NOT NULL, revision TEXT NOT NULL,
      bytes TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(workspace,actor,id,revision)) STRICT`);
  }
  close(){this.#db.close();}
  put(scope,packet,check,signal){
    if(signal?.aborted||check(scope)!=='allow')bad('BUILDER_STAGE_DENIED');
    verifyPacket(packet);
    const {envelope}=packet,bytes=canonical(packet),hashOf=hash(bytes);
    const key=[scope.workspaceId,scope.actorId,envelope.candidateId,envelope.revision];
    try{
      this.#db.exec('BEGIN IMMEDIATE');
      if(signal?.aborted||check(scope)!=='allow')bad('BUILDER_STAGE_DENIED');
      const prior=this.#db.prepare('SELECT digest FROM tori_build_staging_v1 WHERE workspace=? AND actor=? AND id=? AND revision=?').get(...key);
      if(prior&&prior.digest!==hashOf)bad('BUILDER_STAGE_CONFLICT');
      if(!prior)this.#db.prepare('INSERT INTO tori_build_staging_v1 VALUES (?,?,?,?,?,?)').run(...key,bytes,hashOf);
      this.#db.exec('COMMIT');
    }catch(error){if(this.#db.isTransaction)this.#db.exec('ROLLBACK');throw error;}
    return {candidateId:envelope.candidateId,revision:envelope.revision,treeDigest:envelope.treeDigest};
  }
  read(scope,candidateId,revision,check){
    if(check(scope)!=='allow')bad('BUILDER_STAGE_DENIED');
    const row=this.#db.prepare('SELECT bytes,digest FROM tori_build_staging_v1 WHERE workspace=? AND actor=? AND id=? AND revision=?').get(scope.workspaceId,scope.actorId,candidateId,revision);
    if(!row)return null;
    if(hash(row.bytes)!==row.digest)bad();
    const packet=JSON.parse(row.bytes);verifyPacket(packet);
    if(packet.envelope.candidateId!==candidateId||packet.envelope.revision!==revision)bad();
    return packet;
  }
}
export function readStagedCandidate(directory,candidate,scope,authorize){
  const stage=new CandidateStaging(join(directory,'stage04-staging.sqlite'));
  try{
    const packet=stage.read(scope,candidate.candidateId,candidate.revision,authorize);
    if(packet?.envelope.treeDigest===candidate.treeDigest)return packet;
  }finally{stage.close();}
}

export function materializeCandidate(packet,trustedRoot){
  verifyPacket(packet);
  const directory=mkdtempSync(join(trustedRoot,'candidate-'));
  try{
    for(const path of paths){const target=join(directory,path);
      mkdirSync(dirname(target),{recursive:true,mode:0o700});
      writeFileSync(target,packet.files[path],{encoding:'utf8',flag:'wx',mode:0o400});}
    const validate=()=>{
      if(treeDigest(Object.fromEntries(paths.map(path=>[path,readFileSync(join(directory,path),'utf8')])))!==packet.envelope.treeDigest)bad();
      const snapshot=loadExtensionPackage(directory);
      if(snapshot.manifest.id!==packet.envelope.extensionId||canonical(snapshot.manifest.grants)!==canonical(packet.envelope.grants))bad();
      return snapshot;
    };
    return {directory,snapshot:validate(),validate,remove:()=>rmSync(directory,{recursive:true,force:true})};
  }catch(error){rmSync(directory,{recursive:true,force:true});throw error;}
}
