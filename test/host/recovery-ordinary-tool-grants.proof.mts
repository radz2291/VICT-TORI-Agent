import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('ordinary Scene Review is default-deny, scoped to explicitly assigned built-ins and revoked before a pending offer',async t=>{
 const root=await mkdtemp(join(await realpath(tmpdir()),'tori-b1-recovered-proof-'));
 const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fictional.key');
 await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
 await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional gate</html>');await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
 const settings={workspaceDirectory,assetsDirectory,vaultKeyFile},rawFetch=globalThis.fetch;
 const toolName='tori_scene-review_card_offer',observed:string[][]=[],toolResults:boolean[]=[];
 let pause:Readonly<{ready:()=>void;resume:Promise<void>}>|undefined;
 t.mock.method(globalThis,'fetch',async(input,init)=>{
   const url=new URL(input instanceof Request?input.url:String(input));
   if(url.hostname==='127.0.0.1'&&url.protocol==='http:')return rawFetch(input,init);
   assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
   const wire=JSON.parse(String(init?.body)),names=(wire.tools??[]).map(x=>x.function.name);
   observed.push(names);
   const last=wire.messages.at(-1);
   const chunk=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fictional-b1-recovery',model:'glm-5.3-flash',object:'chat.completion.chunk',created:1,
     choices:[{index:0,delta,finish_reason}]})+'\n\n';
   const reply=(delta,finish='stop')=>new Response(chunk(delta,null)+chunk({},finish)+'data: [DONE]\n\n',
     {headers:{'content-type':'text/event-stream'}});
   if(last.role==='tool'){toolResults.push(String(last.content).includes('"offered":true'));return reply({role:'assistant',content:'Fictional result.'});}
   if(!names.length)return reply({role:'assistant',content:'Fictional plain result.'});
   assert.deepEqual(names,[toolName]);
   if(pause){const held=pause;pause=undefined;held.ready();await held.resume;}
   return reply({role:'assistant',tool_calls:[{index:0,id:randomUUID(),type:'function',
     function:{name:toolName,arguments:JSON.stringify({note:'Fictional camera framing.'})}}]},'tool_calls');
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
   assert(!initialCatalog.tools.some(row=>row.id==='tori.scene-review.card.offer'));
   let ev=await app.ok(e);
   ev=await app.ok(e,{kind:'prepare',action:'enable',extensionId:'tori.scene-review',expectedRevision:ev.revision});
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
     for(let i=0;i<100;i++){
       const state=await app.ok(w);
       if(state.run?.id!==before.run?.id&&['completed','failed'].includes(state.run?.phase))return state;
       await delay(25);
     }
     assert.fail('Fictional run did not settle');
   };
   const choose=async id=>{const s=await app.ok(w);await app.ok(w,{action:'select-agent',id,sessionId:s.sessionId,responderRevision:s.responderRevision});};
   const grant=async(profileId:string,enabled:boolean)=>{
     const state=await app.ok(g),row=state.tools[0];
     const intent={action:'set-agent-grant',revision:state.revision,toolId:row.id,toolRevision:row.revision,profileId,enabled};
     assert.equal((await app.result(g,intent,'http://fixture.invalid')).status,403);
     const updated=await app.ok(g,intent);
     assert.equal((await app.result(g,intent)).status,409);
     return updated;
   };
   const initial=await app.ok(g);
   assert.deepEqual(initial.profiles.map(x=>x.id),['tori','tori.reviewer']);
   assert.deepEqual(initial.tools[0].grantedProfileIds,[]);
   assert.equal((await send()).run.phase,'completed');assert.deepEqual(observed.at(-1),[]);
   await grant('tori',true);
   assert.equal((await send()).run.phase,'completed');assert.equal(toolResults.at(-1),true);
   await choose('tori.reviewer');
   assert.equal((await send()).run.phase,'completed');assert.deepEqual(observed.at(-1),[]);
   await grant('tori.reviewer',true);
   assert.equal((await send()).run.phase,'completed');assert.equal(toolResults.at(-1),true);
   const entered=Promise.withResolvers<void>(),resume=Promise.withResolvers<void>();
   pause={ready:entered.resolve,resume:resume.promise};
   const cardCount=()=>{
     const db=new DatabaseSync(join(workspaceDirectory,'chat-extension-cards.sqlite'),{readOnly:true});
     try{return Number(db.prepare('SELECT count(*) AS n FROM tori_chat_extension_card').get()?.n);}
     finally{db.close();}
   };
   const before=toolResults.filter(Boolean).length,cardsBefore=cardCount(),pending=send();
   try{
     await Promise.race([entered.promise,delay(5000,undefined,{ref:false}).then(()=>assert.fail('pending provider never entered'))]);
     await grant('tori.reviewer',false);
   }finally{resume.resolve();}
   await pending;
   assert.equal(toolResults.filter(Boolean).length,before);assert.equal(cardCount(),cardsBefore);
   await host.close();host=undefined;app=await launch();
   assert.deepEqual((await app.ok(g)).tools[0].grantedProfileIds,['tori']);
   ev=await app.ok(e);
   ev=await app.ok(e,{kind:'disable',extensionId:'tori.scene-review',expectedRevision:ev.revision});
   assert.equal((await app.ok(g)).tools[0].available,false);
   assert.deepEqual((await grant('tori',false)).tools[0].grantedProfileIds,[]);
   await app.ok(e,{kind:'reenable',extensionId:'tori.scene-review',expectedRevision:ev.revision});
   assert.deepEqual((await app.ok(g)).tools[0].grantedProfileIds,[]);
 }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
