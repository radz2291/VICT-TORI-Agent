import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createInteractivePreviews,parsePreviewCommand} from '../../src/stage04/builder/interactive.ts';
const scope={actorId:'fictional-owner',workspaceId:'fictional-workspace',sessionId:'chat-a'};
const candidate={candidateId:'a'.repeat(32),revision:'1' as const,treeDigest:'sha256:'+'b'.repeat(64)};
const empty={columns:[{key:'practice',label:'Practice'}],rows:[],nextCursor:null};
test('preview tokens are private to candidate and session; close, revoke, expiry and forging fail closed',async()=>{
  let now=1,opened=0,closed=0,saved=0,reads=0,eligible=true;
  const service=createInteractivePreviews({now:()=>now,validityMs:1000,async open(selected,owner){
    assert.deepEqual(selected,candidate);
    assert.deepEqual(owner,scope);
    opened++;
    return {form:{} as never,async readRecords(cursor){
      reads++;
      if(cursor==='authorization-changed')eligible=false;
      return empty;
    },actionId:'tori.generated.save',async submit(_id,input){
      if(input==='invalid')return {status:422,fieldErrors:{source:'Use an https:// link or leave this blank.'}};
      if(input==='unavailable')return {status:409};
      saved++;
      return {status:200};
    },
      async verifiedEvidence(){return 'isolated evidence';},async close(){closed++;}};
  }});
  try{
    const run=(cmd:Parameters<typeof service.handle>[2],override=scope)=>service.handle(candidate,override,cmd,()=>eligible);
    const start={kind:'try-form' as const,candidateId:candidate.candidateId};
    const a=await run(start),again=await run(start);
    assert.equal(a.status,200);assert.equal(opened,1);
    const id=(a.body as {previewId:string}).previewId;
    assert.equal((again.body as {previewId:string}).previewId,id);
    const read={kind:'read-records' as const,candidateId:candidate.candidateId,previewId:id};
    assert.deepEqual(parsePreviewCommand(read),read);
    assert.deepEqual(parsePreviewCommand({...read,cursor:'cursor'}),{...read,cursor:'cursor'});
    assert.equal(parsePreviewCommand({...read,target:'unrelated'}),undefined);
    assert.equal((await run(read,{...scope,sessionId:'chat-b'})).status,409);
    assert.equal((await run(read,{...scope,workspaceId:'other'})).status,409);
    assert.equal((await run(read,{...scope,actorId:'other'})).status,409);
    assert.equal(reads,0);
    assert.deepEqual(await run(read),{status:200,body:{ok:true,projection:empty}});
    assert.equal(reads,1);
    const replaced={...candidate,treeDigest:'sha256:'+'c'.repeat(64)};
    assert.equal((await service.handle(replaced,scope,read,()=>eligible)).status,409);
    assert.equal(reads,1);
    assert.deepEqual(await run({...read,cursor:'authorization-changed'}),{status:409,body:{code:'BUILDER_PREVIEW_STALE'}});
    eligible=true;
    const write={kind:'save-form' as const,candidateId:candidate.candidateId,previewId:id,requestId:randomUUID(),actionId:'tori.generated.save',input:{}};
    assert.equal((await run(write,{...scope,sessionId:'chat-b'})).status,409);
    assert.equal((await run(write,{...scope,actorId:'other'})).status,409);
    assert.equal((await run({...write,actionId:'arbitrary.action'})).status,404);
    eligible=false;assert.equal((await run(write)).status,404);eligible=true;
    const invalid=await run({...write,input:'invalid'});
    assert.deepEqual(invalid,{status:422,body:{ok:false,code:'CONTRACT_REJECTED',
      fieldErrors:{source:'Use an https:// link or leave this blank.'}}});
    assert.equal(saved,0);
    assert.equal((await run(write)).status,200);assert.equal(saved,1);
    assert.deepEqual(await run({...write,input:'unavailable'}),{status:409,body:{code:'BUILDER_PREVIEW_SAVE_UNAVAILABLE'}});
    now=1002;
    assert.deepEqual(await run(write),{status:409,body:{code:'BUILDER_PREVIEW_STALE'}});
    assert.equal((await run(read)).status,409);
    assert.equal(reads,2);
    assert.equal(closed,1);
    const fresh=await run(start);
    const freshId=(fresh.body as {previewId:string}).previewId;
    assert.notEqual(freshId,id);
    assert.equal((await run({kind:'close-form',candidateId:candidate.candidateId,previewId:freshId})).status,200);
    assert.equal((await run({...write,previewId:freshId})).status,409);
    assert.equal(closed,2);
    assert.equal(parsePreviewCommand({...start,url:'https://example.invalid'}),undefined);
  }finally{await service.close();}
});
