import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readdir,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

import {openStage02Coordinator} from '../../src/host/stage02-preview.ts';
import {createOwnerProviderSetup} from '../../src/host/owner-provider-setup.ts';
import {fixedMcpReviewedPilot} from '../fixtures/mcp-native-reviewed-receipt/registration.ts';
import type {TrustedWorkspaceExtension} from '../../src/extensions/ui-contract.ts';

test('malformed reviewed descriptor is never read or given connection storage',async()=>{
  const directory=await mkdtemp(join(await realpath(tmpdir()),'tori-malformed-reviewed-mcp-'));
  const db=new DatabaseSync(join(directory,'test-grants.sqlite'));
  let getterInvoked=false;
  const descriptor=Object.defineProperty({...fixedMcpReviewedPilot},'staticRead',{
    get(){getterInvoked=true;throw Error('Unvalidated getter was invoked');},
  }) as TrustedWorkspaceExtension;
  const {adapters,providerApprovedSummary,nativeThinking}=createOwnerProviderSetup();
  try{
    await assert.rejects(openStage02Coordinator({directory,vaultKey:randomBytes(32),toolAssignmentsDb:db,
      standardLocal:{adapters,providerApprovedSummary,nativeThinking},workspaceExtensions:[descriptor]}),
      /TORI_STATIC_EXTENSION_READ_INVALID/);
    assert.equal(getterInvoked,false);
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'dormant_mcp_%'").all().length,0);
  }finally{db.close();await rm(directory,{recursive:true,force:true});}
});

test('ordinary reviewed fixed connection changes from stdio to loopback only after fresh owner review and grant',async t=>{
 const root=await mkdtemp(join(await realpath(tmpdir()),'tori-b1-recovered-proof-'));
 const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fictional.key');
 await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
 await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional gate</html>');await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
 const settings={workspaceDirectory,assetsDirectory,vaultKeyFile},rawFetch=globalThis.fetch;
 const toolName='tori_mcp-fictional-reviewed-pilot_read-checklist',observed:string[][]=[],toolResults:boolean[]=[];
 let unsupportedObserved=0,invalidArgs=false;
 const altModel='~anthropic/claude-sonnet-latest';
 let pause:Readonly<{ready:()=>void;resume:Promise<void>}>|undefined;
 let holdResponse:Readonly<{ready:()=>void;resume:Promise<void>}>|undefined;
 t.mock.method(globalThis,'fetch',async(input,init)=>{
   const url=new URL(input instanceof Request?input.url:String(input));
   if(url.hostname==='127.0.0.1'&&url.protocol==='http:'){
     if(url.pathname==='/mcp'&&holdResponse){
       const request=new Request(input,init);
       if(request.method==='POST'&&(await request.clone().json()).method==='tools/call'){
         const held=holdResponse;holdResponse=undefined;
         const actual=await rawFetch(input,init);assert.equal(actual.status,200);
         held.ready();await held.resume;return actual;
       }
     }
     return rawFetch(input,init);
   }
   if(url.href==='https://openrouter.ai/api/v1/chat/completions'){
     const wire=await new Request(input,init).json();
     assert.equal(wire.model,altModel);
     assert.deepEqual(wire.tools??[],[],'the approved outside tool must not leak to an unqualified route');
     unsupportedObserved++;
     const frame=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fixture-plain-only',model:altModel,
       object:'chat.completion.chunk',created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
     return new Response(frame({role:'assistant',content:'Fictional plain-only reply.'},null)+frame({},'stop')+'data: [DONE]\n\n',
       {headers:{'content-type':'text/event-stream'}});
   }
   assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
   const wire=JSON.parse(String(init?.body)),names=(wire.tools??[]).map(x=>x.function.name);
   observed.push(names);
   const last=wire.messages.at(-1);
   const chunk=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fictional-b1-recovery',model:'glm-5.3-flash',object:'chat.completion.chunk',created:1,
     choices:[{index:0,delta,finish_reason}]})+'\n\n';
   const reply=(delta,finish='stop')=>new Response(chunk(delta,null)+chunk({},finish)+'data: [DONE]\n\n',
     {headers:{'content-type':'text/event-stream'}});
   if(last.role==='tool'){toolResults.push(String(last.content).includes('fixture-only'));return reply({role:'assistant',content:'Fictional result.'});}
   if(!names.length)return reply({role:'assistant',content:'Fictional plain result.'});
   assert.deepEqual(names,[toolName]);
   if(pause){const held=pause;pause=undefined;held.ready();await held.resume;}
   return reply({role:'assistant',tool_calls:[{index:0,id:randomUUID(),type:'function',
     function:{name:toolName,arguments:JSON.stringify(invalidArgs?{path:'unexpected'}:{})}}]},'tool_calls');
 });
 let host;
 const w='/api/workspace',e='/api/environment/extensions',c='/api/environment/connections',g='/api/environment/tools';
 async function launch(){
   host=await startStandardLocalHost({settings});
   const origin=host.server.origin;
   assert.equal((await fetch(origin+g)).status,401);
   const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});assert.equal(boot.status,303);
   const cookie=boot.headers.getSetCookie()[0].split(';')[0];
   const result=async(path:string,body?:unknown,requestOrigin=origin)=>fetch(origin+path,{headers:{origin:requestOrigin,cookie,'content-type':'application/json'},
     ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   const ok=async(path:string,body?:unknown)=>{const r=await result(path,body),v=await r.json();assert(r.ok,JSON.stringify({path,status:r.status,v}));return v;};
   return {ok,result};
 }
 try{
   let app=await launch();
   const initialCatalog=await app.ok(g);
   assert(!initialCatalog.tools.some(row=>row.id==='tori.mcp-fictional-reviewed-pilot.read-checklist'));
   let ev=await app.ok(e);
   ev=await app.ok(e,{kind:'prepare',action:'enable',extensionId:'tori.mcp-fictional-reviewed-pilot',expectedRevision:ev.revision});
   await app.ok(e,{kind:'approve',candidateId:ev.candidate.id,expectedRevision:ev.revision});
   let cv=await app.ok(c);
   cv=(await app.ok(c,{action:'add',revision:cv.revision,label:'Fictional Coding Plan',routeId:'mastra-api:zai-coding-plan',
     modelIds:['glm-5.3-flash'],secret:'fictional-credential.not-a-key'})).view;
   const cid=cv.connections[0].id;
   cv=(await app.ok(c,{action:'set-enabled',revision:cv.revision,connectionId:cid,enabled:true})).view;
   await app.ok(c,{action:'set-default',revision:cv.revision,selection:{connectionId:cid,modelId:'glm-5.3-flash',modeId:'chat-only',tools:[]}});
   const send=async()=>{
     const before=await app.ok(w),p=before.nativeConversation.projection;
     await app.ok(w,{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,sessionId:p.sessionId,
       projectionRevision:p.revision,requestId:randomUUID(),text:'Fictional review request.'});
     for(let i=0;i<800;i++){
       const state=await app.ok(w);
       if(state.run?.id!==before.run?.id&&['completed','failed'].includes(state.run?.phase))return state;
       await delay(25);
     }
     assert.fail('Fictional run did not settle');
   };
   const choose=async id=>{const s=await app.ok(w);await app.ok(w,{action:'select-agent',id,sessionId:s.sessionId,responderRevision:s.responderRevision});};
   const grant=async(profileId:string,enabled:boolean)=>{
     const state=await app.ok(g),row=state.tools.find(x=>x.id==='tori.mcp-fictional-reviewed-pilot.read-checklist');
     const intent={action:'set-agent-grant',revision:state.revision,toolId:row.id,toolRevision:row.revision,profileId,enabled};
     assert.equal((await app.result(g,intent,'http://fixture.invalid')).status,403);
     const updated=await app.ok(g,intent);
     assert.equal((await app.result(g,intent)).status,409);
     return updated;
   };
   const reviewView=async()=>(await app.ok(e)).reviewedMcp;
   const tool=async()=>(await app.ok(g)).tools.find(row=>row.id==='tori.mcp-fictional-reviewed-pilot.read-checklist');
   assert.equal((await tool()).available,false);
   assert.deepEqual(await reviewView(),{revision:0});
   assert.equal((await app.result(e,{kind:'prepare-reviewed-mcp',target:'a',expectedRevision:0,url:'http://127.0.0.1:9999/mcp'})).status,400);
   const proposalA=(await app.ok(e,{kind:'prepare-reviewed-mcp',target:'a',expectedRevision:0})).reviewedMcp.pending;
   assert(proposalA.fingerprint);assert.equal(proposalA.target,'a');assert.equal(proposalA.descriptor.transport,'stdio');assert.equal((await tool()).available,false);
   const approvalA={kind:'approve-reviewed-mcp',candidateId:proposalA.nonce};
   const denied=await fetch(host.server.origin+e,{method:'POST',headers:{origin:host.server.origin,'content-type':'application/json'},body:JSON.stringify(approvalA)});
   assert.equal(denied.status,401);
   assert.equal((await app.result(e,approvalA,'http://fixture.invalid')).status,403);
   assert.equal((await app.ok(e,approvalA)).reviewedMcp.active.revision,1);
   assert.equal((await app.result(e,approvalA)).status,409);
   const initial=await app.ok(g);
   assert.deepEqual(initial.profiles.map(x=>x.id),['tori','tori.reviewer']);
   assert.deepEqual((await tool()).grantedProfileIds,[]);
   assert.equal((await send()).run.phase,'completed');assert.deepEqual(observed.at(-1),[]);
   await grant('tori',true);
   assert.equal((await send()).run.phase,'completed');assert.equal(toolResults.at(-1),true);
   const previous=await tool();
   const proposalB=(await app.ok(e,{kind:'prepare-reviewed-mcp',expectedRevision:1,target:'b'})).reviewedMcp.pending;
   assert.equal((await reviewView()).active.target,'a');assert.equal((await tool()).revision,previous.revision);
   assert.notEqual(proposalA.fingerprint,proposalB.fingerprint);assert.equal(proposalB.descriptor.transport,'loopback');
   assert.equal((await app.ok(e,{kind:'approve-reviewed-mcp',candidateId:proposalB.nonce})).reviewedMcp.active.revision,2);
   const refreshed=await tool();
   assert.equal(refreshed.id,previous.id);assert.equal(refreshed.title,previous.title);
   assert.notEqual(refreshed.revision,previous.revision);assert.deepEqual(refreshed.grantedProfileIds,[]);
   assert.equal((await app.result(g,{action:'set-agent-grant',revision:(await app.ok(g)).revision,
     toolId:previous.id,toolRevision:previous.revision,profileId:'tori',enabled:true})).status,404);
   assert.equal((await send()).run.phase,'completed');assert.deepEqual(observed.at(-1),[]);
   await grant('tori',true);
   assert.equal((await send()).run.phase,'completed');assert.equal(toolResults.at(-1),true);
   await choose('tori.reviewer');
   assert.equal((await send()).run.phase,'completed');assert.deepEqual(observed.at(-1),[]);
   await grant('tori.reviewer',true);
   assert.equal((await send()).run.phase,'completed');assert.equal(toolResults.at(-1),true);
   const entered=Promise.withResolvers<void>(),resume=Promise.withResolvers<void>();
   const receipts=async()=>{
     const files=(await readdir(workspaceDirectory)).filter(name=>name.startsWith('runs-')&&name.endsWith('.sqlite'));
     return files.flatMap(name=>{
       const db=new DatabaseSync(join(workspaceDirectory,name),{readOnly:true});
       try{return db.prepare("SELECT run_id,status,steps FROM vict_run WHERE status='completed' AND graph_id=?").all('tori.mcp-fictional-reviewed-pilot.read-checklist.workflow');}
       finally{db.close();}
     });
   };
   const persisted=await receipts();
   assert.equal(persisted.length,3);
   assert(persisted.every(row=>row.run_id&&row.status==='completed'&&row.steps===1));
   let alt=await app.ok(c);
   alt=(await app.ok(c,{action:'add',revision:alt.revision,label:'Fictional Plain Route',routeId:'mastra-api:openrouter',
     modelIds:[altModel],secret:'fictional-not-a-real-token'})).view;
   const altId=alt.connections.find(x=>x.label==='Fictional Plain Route').id;
   await app.ok(c,{action:'set-enabled',revision:alt.revision,connectionId:altId,enabled:true});
   async function chooseConnection(connectionId:string|null){
     const state=await app.ok(w);
     const id=connectionId?'once.'+createHash('sha256').update(JSON.stringify([connectionId,altModel])).digest('hex'):null;
     await app.ok(w,{action:'select-conversation-model',sessionId:state.sessionId,id,settingsRevision:state.oneMessageModels.revision,
       projectionRevision:state.nativeConversation.projection.revision});
   }
   await chooseConnection(altId);
   assert.equal((await send()).run.phase,'completed');assert.equal(unsupportedObserved,1);
   assert.deepEqual(await receipts(),persisted);
   await chooseConnection(null);
   invalidArgs=true;
   try{await send();}finally{invalidArgs=false;}
   assert.deepEqual(await receipts(),persisted);
   pause={ready:entered.resolve,resume:resume.promise};
   const before=toolResults.filter(Boolean).length,pending=send();
   try{
     await Promise.race([entered.promise,delay(5000,undefined,{ref:false}).then(()=>assert.fail('pending provider never entered'))]);
     await grant('tori.reviewer',false);
   }finally{resume.resolve();}
   await pending;
   assert.equal(toolResults.filter(Boolean).length,before);
   assert.deepEqual(await receipts(),persisted);
   await host.close();host=undefined;app=await launch();
   assert.equal((await reviewView()).active.target,'b');
   await choose('tori');
   assert.deepEqual((await tool()).grantedProfileIds,['tori']);
   const began=Promise.withResolvers<void>(),returned=Promise.withResolvers<void>();
   holdResponse={ready:began.resolve,resume:returned.promise};
   const underway=send();
   try{
     await Promise.race([began.promise,delay(5000,undefined,{ref:false}).then(()=>assert.fail('real loopback response not reached'))]);
     const proposalAgain=(await app.ok(e,{kind:'prepare-reviewed-mcp',expectedRevision:2,target:'a'})).reviewedMcp.pending;
     assert.equal(proposalAgain.fingerprint,proposalA.fingerprint);
     const again=(await app.ok(e,{kind:'approve-reviewed-mcp',candidateId:proposalAgain.nonce})).reviewedMcp.active;
     assert.equal(again.revision,3);assert.deepEqual((await tool()).grantedProfileIds,[]);
   }finally{returned.resolve();}
   await underway;
   assert.equal(toolResults.filter(Boolean).length,before);
   assert.deepEqual(await receipts(),persisted);
   ev=await app.ok(e);
   ev=await app.ok(e,{kind:'disable',extensionId:'tori.mcp-fictional-reviewed-pilot',expectedRevision:ev.revision});
   assert.equal((await tool()).available,false);
   assert.equal((await reviewView()).active,undefined);
   await host.close();host=undefined;app=await launch();
   assert.deepEqual(await reviewView(),{revision:3});
   assert.equal((await tool()).available,false);
   assert.deepEqual((await tool()).grantedProfileIds,[]);
   assert.deepEqual((await tool()).grantedProfileIds,[]);
   await app.ok(e,{kind:'reenable',extensionId:'tori.mcp-fictional-reviewed-pilot',expectedRevision:ev.revision});
   assert.deepEqual((await tool()).grantedProfileIds,[]);
   const remove=await app.ok(e,{kind:'prepare',action:'remove',extensionId:'tori.mcp-fictional-reviewed-pilot',expectedRevision:(await app.ok(e)).revision});
   await app.ok(e,{kind:'approve',candidateId:remove.candidate.id,expectedRevision:remove.revision});
   assert(!(await app.ok(g)).tools.some(row=>row.id==='tori.mcp-fictional-reviewed-pilot.read-checklist'));
   console.log(JSON.stringify({approved:true,reviewedFixedTransports:true,refreshApproval:true,oldGrantDenied:true,actualResponseHeldAcrossABA:true,nativeToolReads:toolResults.filter(Boolean).length,
     profiles:['tori','tori.reviewer'],completedNativeReceipts:persisted.length,unqualifiedRouteNoTools:unsupportedObserved===1,invalidArgsNoReceipt:true,pendingRevocation:true,disabled:true,removed:true,providerIntercepted:true}));
 }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
