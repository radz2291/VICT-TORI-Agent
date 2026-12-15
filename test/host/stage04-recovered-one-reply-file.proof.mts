import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('ordinary Tori shares only explicitly selected current text or note for one native reply',async(t)=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),'tori-fictional-file-reply-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fixture.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional Tori file reply</html>');
  const originalFetch=globalThis.fetch,wires:string[]=[];
  const canary='Fictional cobalt continuity reference 4567.';
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.hostname==='127.0.0.1'&&url.protocol==='http:')return originalFetch(input,init);
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const body=JSON.parse(String(init?.body));
    assert.equal(body.model,'glm-5.3-flash');
    wires.push(JSON.stringify(body.messages));
    const chunk=(delta,finish_reason)=>'data: '+JSON.stringify({id:'tori-fictional-file',model:'glm-5.3-flash',
      object:'chat.completion.chunk',created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    return new Response(chunk({role:'assistant',content:'Fictional reply.'},null)+chunk({},'stop')+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
  });
  let host,origin:string,cookie:string;
  async function open(){
    host=await startStandardLocalHost({settings:{workspaceDirectory,assetsDirectory,vaultKeyFile}});
    origin=host.server.origin;
    const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});assert.equal(boot.status,303);
    cookie=boot.headers.getSetCookie()[0].split(';')[0];
  }
  try{
    await open();
    const raw=(path,body?,overrides={})=>fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json',...overrides},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    const ok=async(path,body?)=>{const res=await raw(path,body),result=await res.json();assert(res.ok,JSON.stringify({path,status:res.status,result}));return result;};
    const connections='/api/environment/connections',workspace='/api/workspace',files='/api/environment/files';
    let config=await ok(connections);
    config=(await ok(connections,{action:'add',revision:config.revision,label:'Fictional GLM',
      routeId:'mastra-api:zai-coding-plan',modelIds:['glm-5.3-flash'],secret:'obviously-fictional.not-a-key'})).view;
    const connectionId=config.connections[0].id;
    config=(await ok(connections,{action:'set-enabled',revision:config.revision,connectionId,enabled:true})).view;
    config=(await ok(connections,{action:'set-default',revision:config.revision,
      selection:{connectionId,modelId:'glm-5.3-flash',modeId:'chat-only',tools:[]}})).view;
    const consent={mode:'file-only',connectionId,modelId:'glm-5.3-flash',settingsRevision:config.revision};
    const state=await ok(workspace),sessionId=state.sessionId;
    const picked=(await ok(files,{sessionId,operation:'upload',name:'Continuity.md',text:canary})).file;
    const ignored=(await ok(files,{sessionId,operation:'upload',name:'Unchosen.txt',text:'CANARY_NOT_SELECTED'})).file;
    const refs=[{fileId:picked.fileId,revision:picked.revision}];
    async function intent(text,extra={}){
      const before=await ok(workspace), p=before.nativeConversation.projection;
      return {action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
        sessionId:p.sessionId,projectionRevision:p.revision,requestId:randomUUID(),text,...extra};
    }
    async function settle(){
      for(let i=0;i<120;i++){
        const view=await ok(workspace);
        if(view.run&&['completed','failed'].includes(view.run.phase))return view;
        await delay(20);
      }
      assert.fail('Turn did not settle');
    }
    const selected={attachments:refs,attachmentConsent:consent};
    assert.equal((await raw(workspace,await intent('Invalid revision.',{...selected,
      attachmentConsent:{...consent,settingsRevision:consent.settingsRevision-1}}))).status,409);
    assert.equal((await raw(workspace,await intent('Raw bytes not a reference.',{...selected,
      attachments:[{...refs[0],text:'NO_RAW_BODY'}]}))).status,400);
    assert.equal((await raw(workspace,await intent('Foreign origin.',selected),{origin:'http://fixture.invalid'})).status,403);
    assert.equal(wires.length,0);
    const firstFileIntent=await intent('Read only my selected reference.',selected);
    await ok(workspace,firstFileIntent);
    const firstSettled=await settle();
    assert.equal(firstSettled.run.phase,'completed');
    const selectedTurnId=firstSettled.run.id;
    assert.equal(wires.length,1);
    assert(wires[0].includes(canary));
    assert(!wires[0].includes(ignored.fileId)&&!wires[0].includes(picked.fileId)&&!wires[0].includes('CANARY_NOT_SELECTED'));
    await ok(workspace,await intent('Send a plain reply without the file.'));
    const later=await settle();
    assert.equal(later.run.phase,'completed');
    assert.equal(wires.length,2);
    assert(!wires[1].includes(canary)&&!JSON.stringify(later).includes(canary));
    await ok(files,{sessionId,operation:'edit',fileId:picked.fileId,revision:picked.revision,text:'A different version.'});
    assert.equal((await raw(workspace,await intent('Stale revision must refuse.',selected))).status,409);
    const historical=(turnId:string,file=refs[0])=>files+'/recorded-revision?'+new URLSearchParams({sessionId,turnId,...file});
    const original=await raw(historical(selectedTurnId));
    assert.equal(original.status,200);
    assert.equal(await original.text(),canary);
    assert.equal((await raw(historical(later.run.id))).status,404);
    assert.equal((await raw(historical(selectedTurnId,{fileId:ignored.fileId,revision:ignored.revision}))).status,404);
    assert.equal(wires.length,2);
    await ok(workspace,{action:'create-conversation'});
    assert.equal((await raw(historical(selectedTurnId))).status,404);
    assert.equal((await raw(workspace,await intent('Cross chat reference.',selected))).status,409);
    assert.equal(wires.length,2);
    await ok(workspace,{action:'select-session',id:sessionId});
    const notes='/api/environment/working-memory';
    const n=await ok(notes+'?'+new URLSearchParams({sessionId}));
    const enabled=await ok(notes,{sessionId,action:'set-enabled',revision:n.revision,enabled:true});
    const saved=await ok(notes,{sessionId,action:'replace',revision:enabled.revision,text:'Fictional private stale note.'});
    const staleTicket=(await ok(workspace)).nativeConversation.projection.workingMemoryChoice.ticket;
    const noteCanary='Fictional private camera note 7389.';
    const current=await ok(notes,{sessionId,action:'replace',revision:saved.revision,text:noteCanary});
    const noteTicket=(await ok(workspace)).nativeConversation.projection.workingMemoryChoice.ticket;
    assert.notEqual(staleTicket,noteTicket);
    assert.equal((await raw(workspace,await intent('Stale note must refuse.',{workingMemoryTicket:staleTicket}))).status,409);
    assert.equal((await raw(workspace,await intent('Do not combine file and note.',{...selected,workingMemoryTicket:noteTicket}))).status,400);
    assert.equal(wires.length,2);
    await ok(workspace,await intent('Plain with a saved local note.'));
    assert.equal((await settle()).run.phase,'completed');
    assert.equal(wires.length,3);
    assert(!wires[2].includes(noteCanary));
    await ok(workspace,await intent('Use exactly the selected local note.',{workingMemoryTicket:noteTicket}));
    const noteRun=await settle();
    assert.equal(noteRun.run.phase,'completed');
    assert.equal(wires.length,4);
    assert(wires[3].includes(noteCanary));
    assert(!wires[3].includes(canary)&&!JSON.stringify(noteRun).includes(noteCanary));
    await ok(workspace,await intent('Plain after sharing a local note.'));
    assert.equal((await settle()).run.phase,'completed');
    assert.equal(wires.length,5);
    assert(!wires[4].includes(noteCanary));
    const off=await ok(notes,{sessionId,action:'set-enabled',revision:current.revision,enabled:false});
    assert.equal((await raw(workspace,await intent('Disabled note must refuse.',{workingMemoryTicket:noteTicket}))).status,409);
    assert.equal(wires.length,5);
    // Re-enable the saved local note to challenge default egress after a cold reopen.
    await ok(notes,{sessionId,action:'set-enabled',revision:off.revision,enabled:true});
    await host.close();host=undefined;await open();
    await ok(workspace,{action:'select-session',id:sessionId});
    const afterReopen=await raw(historical(selectedTurnId));
    assert.equal(afterReopen.status,200);
    assert.equal(await afterReopen.text(),canary);
    const replay={...await intent(firstFileIntent.text,selected),requestId:firstFileIntent.requestId};
    const replayStatus=(await raw(workspace,replay)).status;
    assert([200,409].includes(replayStatus),'historical receipt or visible refusal, never a new model call');
    assert.equal(wires.length,5);
    await ok(workspace,await intent('Plain reply after a cold restart.'));
    assert.equal((await settle()).run.phase,'completed');
    assert.equal(wires.length,6);
    assert(!wires[5].includes(noteCanary)&&!wires[5].includes(canary)&&!wires[5].includes('A different version.'));
    const firstVersion=await ok(workspace);
    const firstMessage=firstVersion.messages.find(row=>row.role==='user');
    assert(firstMessage);
    const originalRevision=firstVersion.nativeConversation.projection.recordedFiles[firstMessage.id];
    assert.deepEqual(originalRevision,{turnId:selectedTurnId,files:[{...refs[0],name:'Continuity.md'}]});
    const command=(view,operation,messageId,fields={})=>({action:'inline-version',sessionId:view.sessionId,
      projectionRevision:view.revision,release:view.nativeConversation.projection.release,operation,messageId,...fields});
    await ok(workspace,command(firstVersion,'save',firstMessage.id,{
      requestId:randomUUID(),text:'Edited first message, without resending its original attachment.',
    }));
    const edited=await settle();
    assert.equal(edited.run.phase,'completed');
    assert.equal(edited.sessionId,sessionId);
    assert.equal(wires.length,7);
    assert(!wires[6].includes(noteCanary)&&!wires[6].includes(canary)&&!wires[6].includes('A different version.'));
    const editedFirst=edited.messages.find(row=>row.role==='user');
    assert.match(editedFirst.text,/Edited first message/);
    assert.equal(edited.nativeConversation.projection.recordedFiles,undefined);
    assert.equal((await raw(historical(selectedTurnId))).status,404);
    const restored=await ok(workspace,command(edited,'previous',editedFirst.id));
    assert.equal(restored.sessionId,sessionId);
    assert.deepEqual(restored.nativeConversation.projection.recordedFiles[firstMessage.id],originalRevision);
    const originalRestored=await raw(historical(selectedTurnId));
    assert.equal(originalRestored.status,200);
    assert.equal(await originalRestored.text(),canary);
    assert.equal(wires.length,7);

  }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
