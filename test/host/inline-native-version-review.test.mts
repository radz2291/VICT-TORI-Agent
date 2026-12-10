import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareArchivedTreeQualification,type CompleteNativeTreeSnapshot} from '../../src/host/inline-archive-scope.ts';
import {openInlinePaths} from '../../src/host/inline-path-review.ts';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {createDeterministicOfflineModel,OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';

const directory=await mkdtemp(join(tmpdir(),'tori-inline-native-review-'));
const vaultKey=randomBytes(32);
const prompts:string[]=[];
let softProviderFailure=false;
const fixture=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:(_,k)=>({kind:'text',text:'Synthetic reply for '+String(k)})})});
const options={directory,vaultKey,sharedConversation:true,experimentalInlineVersionReview:true as const,modeId:'chat-only',
  adapters:[{routeId:'synthetic-native',providerId:OFFLINE_MODEL_PROVIDER,models:[{id:OFFLINE_MODEL_ID}],
    async probe(){return 'passed' as const;},
    async prepare(){if(softProviderFailure)throw new Error('synthetic provider unavailable');return {...fixture,async doStream(r:Parameters<typeof fixture.doStream>[0]){
      prompts.push(JSON.stringify(r.prompt));return fixture.doStream(r);
    }};}
  }]};
let runtime=await openOwnerConfiguredNativeConversation(options);
const port=()=>runtime.inlineVersions!;
const done=async(turn:Awaited<ReturnType<typeof runtime.start>>)=>{
  const result=await turn.outcomePromise;
  assert.equal(result.status,'completed',result.errorCode);
  return result;
};
try{
  const settings=runtime.providerConnections!;
  const initial=await settings.view(),routeId=initial.routes[0]!.id,modelId=OFFLINE_MODEL_ID;
  const {view:added}=await settings.mutate({action:'add',revision:initial.revision,label:'Synthetic',routeId,modelIds:[modelId],secret:'fake'});
  const connectionId=added.connections[0]!.id;
  const {view:enabled}=await settings.mutate({action:'set-enabled',revision:added.revision,connectionId,enabled:true});
  await settings.mutate({action:'set-default',revision:enabled.revision,selection:{connectionId,modelId,modeId:'chat-only',tools:[]}});
  const logical=runtime.sessions()[0]!.id, original=port().active(logical);
  const first=await done(await runtime.start(logical,'ORIGINAL_FIRST',{idempotencyKey:'root-send'}));
  const post=await done(await runtime.start(logical,'ORIGINAL_POST',{idempotencyKey:'root-post'}));
  const originalRows=await runtime.history(logical), anchorId=originalRows[0]!.id;
  assert.deepEqual(originalRows.filter(row=>row.role==='assistant').map(row=>row.replyToRun),[first.turnId,post.turnId]);
  const req={sourceId:original,anchorId,text:'REVISED_FIRST',requestId:'review-edit-first'};
  const revised=await done(await port().save(logical,req));
  const child=port().active(logical);
  assert.notEqual(child,original);
  assert.notEqual(first.threadId,revised.threadId);
  assert.deepEqual(runtime.sessions().map(row=>row.id),[logical]);
  const revisedRows=await runtime.history(logical);
  assert.deepEqual(revisedRows.filter(row=>row.role==='assistant').map(row=>row.replyToRun),[revised.turnId]);
  const current=revisedRows.map(row=>row.text).join(' ');
  assert.match(current,/REVISED_FIRST/);
  assert.doesNotMatch(current,/ORIGINAL_FIRST|ORIGINAL_POST/);
  const firstEditedPrompt=prompts.at(-1)!;
  assert.match(firstEditedPrompt,/REVISED_FIRST/);
  assert.doesNotMatch(firstEditedPrompt,/ORIGINAL_FIRST|ORIGINAL_POST/);
  assert.equal((await port().related(logical,child)).parent?.includeBranchPoint,false);
  const modelBefore=prompts.length;
  await port().select(logical,original);
  assert.deepEqual(await runtime.history(logical), originalRows);
  await port().select(logical,child);
  assert.equal(prompts.length,modelBefore);
  assert.equal((await done(await port().save(logical,req))).turnId,revised.turnId);
  assert.equal(prompts.length,modelBefore);
  await assert.rejects(port().save(logical,{...req,text:'DIFFERENT_SAME_KEY'}),/TORI_VERSION_SCOPE_DENIED/);
  const another=await runtime.createConversation!();
  await assert.rejects(port().select(another,child),/TORI_VERSION_SCOPE_DENIED/);
  await runtime.close();
  runtime=await openOwnerConfiguredNativeConversation(options);
  assert.equal(port().active(logical),child);
  assert.equal((await done(await port().save(logical,req))).turnId,revised.turnId);
  assert.equal(prompts.length,modelBefore);
  const revisedAnchor=(await runtime.history(logical))[0]!.id;
  await done(await port().save(logical,{sourceId:child,anchorId:revisedAnchor,text:'NESTED_REVISION',requestId:'nested-revision'}));
  const nested=port().active(logical);
  assert.equal((await port().related(logical,nested)).parent?.parentConversationId,child);
  await assert.rejects(port().save(logical,req),/TORI_VERSION_SCOPE_DENIED/);
  assert.equal(port().active(logical),nested,'replaying a stale Save cannot change a later selection');
  assert.doesNotMatch(prompts.at(-1)!,/ORIGINAL_FIRST|ORIGINAL_POST|REVISED_FIRST/);
  assert.match(prompts.at(-1)!,/NESTED_REVISION/);
  assert.deepEqual(runtime.sessions().map(row=>row.id).sort(),[logical,another].sort());
  const failureReq={sourceId:nested,anchorId:(await runtime.history(logical))[0]!.id,text:'RETRY_ONCE_AFTER_PROVIDER',requestId:'pre-admission-recovery'};
  const beforeFailure=prompts.length;
  softProviderFailure=true;
  await assert.rejects(port().save(logical,failureReq));
  assert.equal(prompts.length,beforeFailure);
  assert.equal(port().active(logical),nested);
  assert.match(JSON.stringify(await runtime.history(logical)),/NESTED_REVISION/);
  await runtime.close();
  runtime=await openOwnerConfiguredNativeConversation(options);
  assert.equal(port().active(logical),nested);
  softProviderFailure=false;
  const recovered=await done(await port().save(logical,failureReq));
  const readyChild=port().active(logical);
  assert.notEqual(readyChild,nested);
  assert.equal(prompts.length,beforeFailure+1);
  assert.equal((await done(await port().save(logical,failureReq))).turnId,recovered.turnId);
  assert.equal(prompts.length,beforeFailure+1);
  // Archive through the installed VICT action, then re-read real durable
  // Tori membership. The native complete-snapshot port is a separate review.
  assert.throws(()=>port().archivedTreeScope(logical,0),/ARCHIVED_TREE_SCOPE_DENIED/);
  assert.equal(await runtime.installedConversation!.manageChat!({sessionId:logical,operation:'archive',expectedRevision:0}),true);
  const scope=port().archivedTreeScope(logical,1);
  assert.deepEqual(scope.members.map(row=>row.id).sort(),[first.threadId,revised.threadId,recovered.threadId,
    scope.members.find(row=>row.parentId===revised.threadId)!.id].sort());
  assert.equal(scope.members.filter(row=>row.parentId===null)[0]!.id,first.threadId);
  assert.throws(()=>port().archivedTreeScope(another,1),/ARCHIVED_TREE_SCOPE_DENIED/);
  assert.throws(()=>port().archivedTreeScope(logical,0),/ARCHIVED_TREE_SCOPE_DENIED/);
  const snapshot:CompleteNativeTreeSnapshot={completeness:'transactionally-complete',rootId:scope.rootId,
    resourceId:scope.resourceId,revision:1n,nodes:scope.members.map(member=>({...member,resourceId:scope.resourceId,state:'ready'}))};
  const prep=prepareArchivedTreeQualification(scope,snapshot,'test-reserve-not-called');
  assert.deepEqual(prep.authorizedThreadIds,scope.members.map(member=>member.id).sort());
  for(const nodes of [
    snapshot.nodes.slice(1),
    [...snapshot.nodes,{id:'same-owner-unknown-path',parentId:scope.rootId,resourceId:scope.resourceId,state:'ready' as const}],
    snapshot.nodes.map((node,index)=>index===1?{...node,state:'pending' as const}:node),
    snapshot.nodes.map((node,index)=>index===1?{...node,resourceId:'foreign'}:node),
    snapshot.nodes.map((node,index)=>index===1?{...node,parentId:node.id}:node),
  ])assert.throws(()=>prepareArchivedTreeQualification(scope,{...snapshot,nodes},'test'),/ARCHIVED_TREE_SCOPE_DENIED/);
  const busyDirectory=await mkdtemp(join(tmpdir(),'tori-inline-incomplete-membership-'));
  const paths=openInlinePaths(busyDirectory);
  try{
    paths.root('test-chat','test-root');
    paths.begin('test-chat',{requestId:'unfinished',sourceId:'test-root',anchorId:'real-row',text:'not saved'});
    assert.throws(()=>paths.archivedMembership('test-chat','test-root'),/VERSION_SCOPE_DENIED/);
  }finally{paths.close();}
  await runtime.close();
  runtime=await openOwnerConfiguredNativeConversation(options);
  assert.deepEqual(port().archivedTreeScope(logical,1),scope);
  assert.equal(await runtime.installedConversation!.manageChat!({sessionId:logical,operation:'restore',expectedRevision:1}),true);
  assert.throws(()=>port().archivedTreeScope(logical,1),/ARCHIVED_TREE_SCOPE_DENIED/);
  assert.equal(prompts.length,beforeFailure+1,'scope inspection must not dispatch');
  console.log('PASS exact archived owner checkout, restart, stale restore; native completeness tested as contract only');
  console.log('PASS: Tori host first-message Save, same-chat selection, nested edits, stale replay refusal, and exact pre-admission failure/restart retry');
}finally{await runtime.close();vaultKey.fill(0);}
