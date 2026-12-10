import assert from 'node:assert/strict';
import {rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview,GENERATED_GUARDED_PROVIDER_ROUTE} from '../../src/host/dedicated-branch-tree-launcher.ts';
import {startGeneratedGuardedStage02} from '../../src/host/stage02-guarded-qualification.ts';

test('same guarded entry serves chat and Extensions before and after governed restart',async()=>{
  const directory=createDisposableBranchTreeReviewDirectory();
  const assetsDir=resolve('var/browser-build');
  let hold=false;
  let observedStop:AbortSignal|undefined;
  let releaseTestHold:(()=>void)|undefined;
  const options={directory,assetsDir,async beforeToolContinuation(signal:AbortSignal|undefined){
    if(!hold)return;
    assert.ok(signal);
    observedStop=signal;
    signal.throwIfAborted();
    await new Promise<void>((resolve,reject)=>{releaseTestHold=resolve;signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});
  }};
  let launcher=await startDisposableBranchTreeReview(directory,assetsDir);
  const endpoint='/api/environment/extensions';
  async function login(){
    const {origin,issueBootstrapUrl}=launcher.host.server;
    const boot=await fetch(issueBootstrapUrl(),{redirect:'manual'});
    assert.equal(boot.status,303);
    const cookie=boot.headers.getSetCookie()[0]!.split(';')[0]!;
    async function call(path:string,request?:object,status=200){
      const res=await fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
        ...(request?{method:'POST',body:JSON.stringify(request)}:{})});
      const body=await res.json();
      assert.equal(res.status,status,JSON.stringify(body));
      return body;
    }
    return call;
  }
  try{
    let call=await login();
    const initial=await call('/api/workspace');
    assert.notEqual(initial.stage02,true);
    const current=initial.nativeConversation.projection;
    await call('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
      requestId:crypto.randomUUID(),sessionId:current.sessionId,projectionRevision:current.revision,
      release:current.release,text:'Generated before approved restart'});
    let settled;
    for(let i=0;i<150;i++){
      settled=await call('/api/workspace');
      if(settled?.run?.phase==='completed')break;
      await delay(20);
    }
    assert.equal(settled?.run?.phase,'completed');
    const original=settled.messages;
    assert.match(original.at(-1).text,/Local tree qualification response/i);
    const oldProvider=await launcher.host.runtime.providerConnections!.view();
    assert.ok(oldProvider.defaultSelection);
    assert.equal(oldProvider.connections.find(c=>c.id===oldProvider.defaultSelection!.connectionId)?.routeId,GENERATED_GUARDED_PROVIDER_ROUTE);
    await launcher.close();
    launcher=await startGeneratedGuardedStage02(options);
    call=await login();
    assert.deepEqual(await launcher.host.runtime.providerConnections!.view(),oldProvider);
    const newView=await call('/api/workspace');
    assert.equal(newView.stage02,true);
    assert.deepEqual(newView.messages,original);
    const peer=await login();
    const idle=await call(endpoint);
    const candidate=await call(endpoint,{kind:'prepare',extensionId:'tori.daily-brief',action:'enable',expectedRevision:idle.revision});
    assert.ok(candidate.candidate);
    const temporary=await call('/api/workspace',{action:'create-conversation'});
    const draft=temporary.nativeConversation.projection;
    await call('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
      requestId:crypto.randomUUID(),sessionId:draft.sessionId,projectionRevision:draft.revision,
      release:draft.release,text:'Generated archived chat used by preflight'});
    let archivedReady=false;
    for(let i=0;i<150;i++){
      if((await call('/api/workspace')).run?.phase==='completed'){archivedReady=true;break;}
      await delay(20);
    }
    assert.equal(archivedReady,true);
    await call('/api/workspace',{action:'manage-conversation',operation:'archive',sessionId:temporary.sessionId,expectedRevision:0});
    const deletion={chatId:temporary.sessionId,archiveRevision:1};
    const grant=await call('/api/conversation-deletion',{...deletion,operation:'prepare'});
    assert.equal(grant.status,'confirmation-required');
    const rejected=await call(endpoint,{kind:'approve',candidateId:candidate.candidate.id,expectedRevision:candidate.revision},423);
    assert.equal(rejected.error,'BUSY');
    assert.equal((await call(endpoint)).candidate.id,candidate.candidate.id);
    const cancelled=await call('/api/conversation-deletion',{...deletion,operation:'cancel',receiptId:grant.receiptId});
    assert.equal(cancelled.status,'cancelled');
    await call('/api/workspace',{action:'select-session',id:current.sessionId});
    const approved=await call(endpoint,{kind:'approve',candidateId:candidate.candidate.id,expectedRevision:candidate.revision});
    assert.equal(approved.restartRequired,true);
    assert.equal(approved.entries.find((entry:{id:string})=>entry.id==='tori.daily-brief').state,'unavailable');
    await peer('/api/workspace',{action:'create-conversation'},423);
    assert.deepEqual((await peer('/api/workspace')).messages,original);
    await launcher.close();
    launcher=await startGeneratedGuardedStage02(options);
    call=await login();
    assert.deepEqual(await launcher.host.runtime.providerConnections!.view(),oldProvider);
    const live=await call(endpoint);
    assert.equal(live.restartRequired,undefined);
    assert.equal(live.entries.find((entry:{id:string})=>entry.id==='tori.daily-brief').state,'enabled');
    assert.deepEqual((await call('/api/workspace')).messages,original);
    const proof=await call('/api/inspection/native');
    assert.equal(proof.deleteOwnerCommand.releaseVersion,candidate.candidate.releaseVersion);
    const ran=await call(endpoint,{kind:'run',extensionId:'tori.daily-brief',expectedRevision:live.revision});
    assert.equal(ran.activity[0].status,'completed');
    assert.match(ran.activity[0].detail,/generated rehearsal note/i);
    const q=(await call('/api/workspace')).nativeConversation.projection;
    await call('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
      requestId:crypto.randomUUID(),sessionId:q.sessionId,projectionRevision:q.revision,release:q.release,text:'Run Daily Brief'});
    let chat;
    for(const end=Date.now()+20000;Date.now()<end;){
      chat=await call('/api/workspace');
      if(chat.run?.phase!=='running')break;
      await delay(25);
    }
    assert.equal(chat.run?.phase,'completed');
    assert.match(chat.messages.at(-1).text,/Daily Brief request has settled/);
    const chatActivity=await call(endpoint);
    assert.equal(chatActivity.activity.length,2);
    assert.equal(chatActivity.activity[0].status,'completed');
    assert.notEqual(chatActivity.activity[0].runId,ran.activity[0].runId);
    hold=true;
    const waiting=(await call('/api/workspace')).nativeConversation.projection;
    await call('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
      requestId:crypto.randomUUID(),sessionId:waiting.sessionId,projectionRevision:waiting.revision,
      release:waiting.release,text:'Run Daily Brief and hold before the generated final'});
    for(const end=Date.now()+20000;!observedStop&&Date.now()<end;)await delay(50);
    assert.ok(observedStop,'qualification must hold the provider continuation after the admitted effect');
    const inFlight=await call('/api/workspace');
    assert.equal(inFlight.run.phase,'running');
    const receipt=(await call(endpoint)).activity[0];
    assert.equal(receipt.status,'completed');
    assert.notEqual(receipt.runId,chatActivity.activity[0].runId);
    const closeScope=inFlight.nativeConversation.projection;
    await call('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.stop',
      runId:inFlight.run.id,sessionId:closeScope.sessionId,projectionRevision:closeScope.revision,release:closeScope.release});
    for(const end=Date.now()+20000;Date.now()<end;){
      chat=await call('/api/workspace');
      if(chat.run?.phase!=='running')break;
      await delay(25);
    }
    assert.equal(chat.run.phase,'cancelled');
    assert.ok(observedStop.aborted);
    assert.equal(chat.messages.some(item=>item.text==='Run Daily Brief and hold before the generated final'),false);
    assert.deepEqual((await call(endpoint)).activity[0],receipt);
    hold=false;
    const following=chat.nativeConversation.projection;
    await call('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
      requestId:crypto.randomUUID(),sessionId:following.sessionId,projectionRevision:following.revision,
      release:following.release,text:'Continue with an ordinary reply'});
    for(const end=Date.now()+20000;Date.now()<end;){
      chat=await call('/api/workspace');
      if(chat.run?.phase==='completed')break;
      await delay(25);
    }
    assert.equal(chat.run.phase,'completed');
    assert.match(chat.messages.at(-1).text,/generated Tori preview response/i);
    assert.equal((await call(endpoint)).activity.length,3);
    const paused=await call(endpoint,{kind:'pause',extensionId:'tori.daily-brief',expectedRevision:ran.revision});
    const upgrade=await call(endpoint,{kind:'prepare',extensionId:'tori.daily-brief',action:'upgrade',expectedRevision:paused.revision});
    assert.equal(upgrade.candidate.version,'1.1.0');
    assert.equal((await call(endpoint,{kind:'approve',candidateId:upgrade.candidate.id,expectedRevision:upgrade.revision})).restartRequired,true);
    await launcher.close();
    launcher=await startGeneratedGuardedStage02(options);
    call=await login();
    assert.deepEqual(await launcher.host.runtime.providerConnections!.view(),oldProvider);
    const newer=await call(endpoint);
    const brief=newer.entries.find((entry:{id:string})=>entry.id==='tori.daily-brief');
    assert.equal(brief.version,'1.1.0');
    assert.equal(brief.state,'paused');
    assert.match(brief.scheduleLabel,/08:32/);
    assert.ok(newer.activity.some(item=>item.runId===ran.activity[0].runId));
    assert.deepEqual((await call('/api/workspace')).messages,chat.messages);
  }finally{hold=false;releaseTestHold?.();await launcher.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
});
