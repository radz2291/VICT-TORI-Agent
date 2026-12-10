import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as sleep} from 'node:timers/promises';
import test from 'node:test';
import {canonicalArgDigest} from '@victframework/mastra';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {syntheticChatWriteApprover,type SyntheticChatWriteOperator} from '../../src/host/stage04-chat-write.ts';
import type {NativeActionReceipt} from '@victframework/application';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {action,createWriteProof,extensionId,note,prompt} from '../fixtures/stage04-write-proof/adapter.ts';

async function until<T>(read:()=>T|Promise<T>){
  for(let i=0;i<200;i++){const value=await read();if(value)return value;await sleep(25);}
  throw Error('Timed out waiting for a durable fixture milestone');
}
test('installed chat write waits for the exact distinct native approval and acknowledges only one scoped write', {timeout:60_000},async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-chat-write-'));
  const receipts:NativeActionReceipt[]=[],replays:number[]=[],refusals:string[]=[];
  let hold:PromiseWithResolvers<boolean>|undefined;
  const fixture=createWriteProof({
    onReceipt:r=>receipts.push(r),onReplay:n=>replays.push(n),onDirectDenial:c=>refusals.push(c),
    async beforeCommit(signal){
      if(!hold)return;
      const current=hold;
      current.resolve(true);
      await new Promise<void>(resolve=>signal.aborted?resolve():signal.addEventListener('abort',()=>resolve(),{once:true}));
    },
  });
  let decide:Parameters<SyntheticChatWriteOperator['bind']>[0]|undefined;
  const opts={directory,assetsDir:resolve('var/browser-build'),vaultKey:new Uint8Array(32).fill(101),generatedChatCard:{actionId:action},
    syntheticChatWriteOperator:{bind(next:NonNullable<typeof decide>){decide=next;}}};
  const wrong=mkdtempSync(join(tmpdir(),'tori-stage04-write-mismatch-'));
  try{
    await assert.rejects(startStage02Preview({...opts,directory:wrong,isolatedDevelopmentGlm:true,workspaceExtensions:[fixture]}),
      /TORI_SYNTHETIC_WRITE_OPERATOR_OFFLINE_ONLY/);
    await assert.rejects(startStage02Preview({...opts,directory:wrong,workspaceExtensions:[createWriteProof({pinRevision:'2'})]}),
      /TORI_EXTENSION_CHAT_WRITE_MANIFEST_MISMATCH/);
  }finally{rmSync(wrong,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
  let app=await startStage02Preview({...opts,workspaceExtensions:[fixture]});
  let cookie:string;
  const settings='/api/environment/extensions',workspace='/api/workspace';
  async function auth(){
    const r=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(r.status,303);
    cookie=r.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  async function request(path:string,body?:object,expected=200){
    const origin=app.server.origin;
    const response=await fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    const value=await response.json();
    assert.equal(response.status,expected,JSON.stringify(value));
    return value;
  }
  const setting=async(command:object,status=200)=>request(settings,{...command,expectedRevision:(await request(settings)).revision},status);
  async function send(text=prompt){
    const p=(await request(workspace)).nativeConversation.projection;
    await request(workspace,{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text});
    return p;
  }
  async function browserSend(){
    const child=spawn('python',['test/fixtures/stage04-write-proof/browser.py'],{stdio:['pipe','ignore','pipe']});
    child.stdin.end(JSON.stringify({origin:app.server.origin,cookie,prompt}));
    let stderr='';
    child.stderr.on('data',buf=>stderr+=buf.toString());
    await new Promise<void>((resolve,reject)=>{
      child.once('error',reject);
      child.once('close',code=>code===0?resolve():reject(Error(stderr.split('\n').slice(-14).join('\n'))));
    });
  }
  async function stop(){
    const p=(await request(workspace)).nativeConversation.projection;
    assert.ok(p.activeRunId);
    await request(workspace,{action:'native-conversation',actionId:'tori.conversation.stop',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,runId:p.activeRunId});
  }
  function rows(){
    const db=new DatabaseSync(join(directory,'chat-write-proof.sqlite'),{readOnly:true});
    try{return db.prepare('SELECT * FROM artifact ORDER BY invocation').all();}finally{db.close();}
  }
  let stores=createSqliteAgentControlStores({path:join(directory,'switch-control.sqlite')});
  try{
    assert.deepEqual(rows(),[]);
    const approverId=syntheticChatWriteApprover;
    const seen=new Set<string>();
    async function pending(){
      const row=await until(async()=>(await stores.approvals.listOpenApprovals()).find(r=>!seen.has(r.approvalId)));
      seen.add(row.approvalId);
      const invocation=await stores.invocations.getInvocation(row.invocationId);
      const turn=await stores.turns.getTurn(row.turnId);
      assert.ok(turn&&invocation);
      assert.equal(row.status,'pending');
      assert.equal(row.effect,'write');
      assert.equal(row.capabilityId,action);
      assert.equal(row.capabilityRevision,'1');
      assert.equal(row.argDigest,canonicalArgDigest({note}));
      assert.equal(row.actorId,turn.actorId);
      assert.equal(row.actorId,invocation.actorId);
      assert.notEqual(row.actorId,approverId);
      assert.equal(row.agentProfileVersion,turn.agentProfileVersion);
      assert.equal(row.argDigest,invocation.argDigest);
      assert.equal(row.toolCallId,invocation.toolCallId);
      assert.equal(invocation.approvalRequired,true);
      assert.equal(invocation.approvalDisposition,'default-effect-policy');
      assert.equal((await request(workspace)).nativeConversation.projection.activeRunId,row.turnId);
      return {row,invocation,turn};
    }
    const verdict=(row:Awaited<ReturnType<typeof pending>>['row'],decision:'approved'|'declined')=>{
      assert.ok(decide);
      return decide({approvalId:row.approvalId,invocationId:row.invocationId,turnId:row.turnId,argDigest:row.argDigest,decision});
    };
    await auth();
    const proposed=await setting({kind:'prepare',action:'enable',extensionId});
    await setting({kind:'approve',candidateId:proposed.candidate.id});

    const session=await send();
    const denied=await pending();
    assert.deepEqual(rows(),[],'installation is not approval to write');
    assert.ok(decide);
    await assert.rejects(decide({approvalId:denied.row.approvalId,invocationId:denied.row.invocationId,turnId:denied.row.turnId,
      argDigest:canonicalArgDigest({note:'Unapproved bytes'}),decision:'approved'}),/TORI_SYNTHETIC_WRITE_DECISION_DENIED/);
    await verdict(denied.row,'declined');
    await until(async()=>(await stores.turns.getTurn(denied.turn.turnId))?.status==='completed');
    assert.equal((await stores.invocations.getInvocation(denied.invocation.invocationId))?.status,'declined');
    assert.deepEqual(rows(),[]);

    const chromium=!!process.env.TORI_WRITE_PROOF_CHROMIUM;
    const browser=chromium?browserSend():send();
    void browser.catch(()=>{});
    const accepted=await (chromium?Promise.race([pending(),browser.then(()=>{throw Error("Browser completed before approval");})]):pending());
    assert.equal((await stores.invocations.getInvocation(accepted.invocation.invocationId))?.status,'intent');
    assert.deepEqual(rows(),[],'only this new invocation may consume this new decision');
    assert.equal((await verdict(accepted.row,'approved')).approverActorId,approverId);
    await until(async()=>(await stores.turns.getTurn(accepted.turn.turnId))?.status==='completed');
    await browser;
    assert.equal((await stores.invocations.getInvocation(accepted.invocation.invocationId))?.status,'completed');
    const [value]=rows(),[receipt]=receipts;
    assert.equal(rows().length,1);
    assert.ok(value&&receipt);
    assert.equal(value.note,note);
    assert.equal(value.session,session.sessionId);
    assert.equal(value.release,accepted.turn.admission?.applicationReleaseVersion);
    assert.equal(value.occurrence,accepted.turn.admission?.releaseSelectionRevision);
    assert.equal(value.idempotencyKey,accepted.invocation.idempotencyKey);
    assert.equal(value.approval,accepted.row.approvalId);
    assert.equal(value.invocation,accepted.invocation.invocationId);
    assert.equal(value.activation,receipt.activationVersion);
    assert.equal(receipt.releaseVersion,value.release);
    assert.equal(receipt.actionId,action);
    // VICT promises native run completion here, not general proof of a
    // downstream effect. The keyed SQLite row is the separate broker proof.
    assert.equal(receipt.effect,'uncertain');
    assert.equal(receipt.runStatus,'completed');
    assert.ok(receipt.runId);
    assert.deepEqual(replays,[0],'same native invocation key cannot append another artifact');
    assert.deepEqual(refusals,['NATIVE_DENIED']);
    assert.ok((await stores.streamLedger.listEventsFrom(accepted.turn.streamId,0)).some(e=>e.kind==='tool.awaiting_approval'));
    const inspected=await app.inspect();
    assert.equal(inspected?.layers.installed.state,'current');

    hold=Promise.withResolvers<boolean>();
    await send();
    const stopped=await pending();
    await verdict(stopped.row,'approved');
    await until(async()=>Promise.race([hold!.promise,sleep(10).then(()=>false)]));
    await stop();
    await until(async()=>(await stores.turns.getTurn(stopped.turn.turnId))?.status==='cancelled');
    assert.deepEqual(rows(),[value],'Stop after approval and before commit prevents the write');
    hold=undefined;

    await send();
    const revoked=await pending();
    await setting({kind:'disable',extensionId});
    await assert.rejects(verdict(revoked.row,'approved'),/TORI_SYNTHETIC_WRITE_DECISION_DENIED/);
    await until(async()=>['completed','cancelled','failed'].includes((await stores.turns.getTurn(revoked.turn.turnId))?.status??''));
    assert.deepEqual(rows(),[value],'late approval cannot revive a revoked selection');
    await send();
    await until(async()=>!(await request(workspace)).nativeConversation.projection.activeRunId);
    assert.deepEqual(rows(),[value]);
    assert.equal(receipts.length,1);

    stores.close();
    await app.close();
    app=await startStage02Preview({...opts,workspaceExtensions:[fixture]});
    stores=createSqliteAgentControlStores({path:join(directory,'switch-control.sqlite')});
    await auth();
    assert.deepEqual(rows(),[value],'restart preserves the one accepted record');
    assert.equal((await stores.invocations.getInvocation(accepted.invocation.invocationId))?.status,'completed');
    console.log(JSON.stringify({synthetic:true,decision:accepted.row.effect,effectApproval:'default-effect-policy',
      runId:receipt.runId,release:receipt.releaseVersion,occurrence:value.occurrence,activation:receipt.activationVersion,
      layer:inspected?.layers.installed.state,chromium,approvals:'decline/approve/stop/revoke',rows:rows().length}));
  }finally{
    try{stores.close();}finally{
      try{await app.close();}finally{rmSync(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
    }
  }
});
