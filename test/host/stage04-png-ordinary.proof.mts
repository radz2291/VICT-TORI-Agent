import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {crc32,deflateSync} from 'node:zlib';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

function chunk(name:string,data:Uint8Array){
  const body=Buffer.concat([Buffer.from(name,'ascii'),data]),result=Buffer.alloc(body.length+8);
  result.writeUInt32BE(data.length);body.copy(result,4);result.writeUInt32BE(crc32(body),result.length-4);return result;
}
const header=Buffer.alloc(13);
header.writeUInt32BE(1);header.writeUInt32BE(1,4);header[8]=8;header[9]=6;
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
  chunk('IDAT',deflateSync(Buffer.from([0,40,80,120,255]))),chunk('IEND',Buffer.alloc(0))]);

test('ordinary PNG storage, exact one-reply GLM image, and no later or cross-chat image egress',async t=>{
  const root=await mkdtemp(join(tmpdir(),'fictional-tori-png-host-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fixture.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  await writeFile(join(assetsDirectory,'index.html'),'<title>Fictional PNG test</title>');
  const originFetch=globalThis.fetch,captures:any[]=[];
  const base64=png.toString('base64');
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.protocol==='http:'&&url.hostname==='127.0.0.1')return originFetch(input,init);
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const req=JSON.parse(String(init?.body));assert.equal(req.model,'glm-5.3-flash');
    assert(!req.tools?.length);captures.push(req);
    const part=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fictional-png',model:req.model,
      object:'chat.completion.chunk',created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    return new Response(part({role:'assistant',content:'Fictional PNG reply.'},null)+part({},'stop')+'data: [DONE]\n\n',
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
    const raw=(p,body?)=>fetch(origin+p,{headers:{cookie,origin,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    const ok=async(path,body?)=>{const r=await raw(path,body),v=await r.json();assert(r.ok,JSON.stringify({path,status:r.status,v}));return v;};
    const c='/api/environment/connections',w='/api/workspace',i='/api/environment/images';
    let s=await ok(c);
    s=(await ok(c,{action:'add',revision:s.revision,label:'Fictional GLM',routeId:'mastra-api:zai-coding-plan',
      modelIds:['glm-5.3-flash'],secret:'fixture-only.invalid-key'})).view;
    const connectionId=s.connections[0].id;
    s=(await ok(c,{action:'set-enabled',revision:s.revision,connectionId,enabled:true})).view;
    await ok(c,{action:'set-default',revision:s.revision,selection:{connectionId,modelId:'glm-5.3-flash',modeId:'chat-only',tools:[]}});
    const v=await ok(w),sessionId=v.sessionId;
    const choice=v.nativeConversation.projection.fileAttachmentChoice;
    assert.equal(choice.pngAvailable,true);
    const upload={sessionId,operation:'upload',name:'Camera.png',base64};
    assert.equal((await raw(i,{...upload,base64:'cannot decode!'})).status,400);
    assert.equal((await raw(i,{...upload,base64:Buffer.from('not an image').toString('base64')})).status,422);
    const image=(await ok(i,upload)).image;
    const ref={fileId:image.fileId,revision:image.revision};
    assert.equal(image.mediaType,'image/png');
    const download=i+'/download?'+new URLSearchParams({sessionId,...ref});
    const local=await raw(download);
    assert.equal(local.status,200);assert.equal(local.headers.get('content-type'),'image/png');
    assert.deepEqual(Buffer.from(await local.arrayBuffer()),png);
    async function intent(text,extras={}){
      const state=await ok(w),p=state.nativeConversation.projection;
      return {action:'native-conversation',actionId:'tori.conversation.send',release:p.release,sessionId:p.sessionId,
        projectionRevision:p.revision,requestId:randomUUID(),text,...extras};
    }
    async function settle(){
      for(let n=0;n<100;n++){
        const state=await ok(w);
        if(state.run&&['completed','failed'].includes(state.run.phase))return state;
        await delay(25);
      }
      assert.fail('Image turn did not settle');
    }
    const selected={attachments:[ref],attachmentConsent:{mode:'image-only',connectionId,modelId:'glm-5.3-flash',settingsRevision:choice.settingsRevision}};
    assert.equal((await raw(w,await intent('Text intent cannot reinterpret a real PNG.',{
      ...selected,attachmentConsent:{...selected.attachmentConsent,mode:'file-only'},
    }))).status,409);
    assert.equal((await raw(w,await intent('Do not process two images.',{...selected,attachments:[ref,{...ref,fileId:randomUUID()}]}))).status,400);
    assert.equal(captures.length,0);
    await ok(w,await intent('Use my selected image for this one reply.',selected));
    const complete=await settle();assert.equal(complete.run.phase,'completed');
    assert.equal(captures.length,1);
    const user=captures[0].messages.filter(message=>message.role==='user').at(-1);
    assert.deepEqual(user.content.filter(part=>part.type==='image_url'),[{type:'image_url',image_url:{url:'data:image/png;base64,'+base64}}]);
    assert(!JSON.stringify(complete).includes(base64));

    const receiptTurn=complete.run.id;
    const recorded=(turnId=receiptTurn,ids=ref,endpoint=i,chat=sessionId)=>endpoint+'/recorded-revision?'+
      new URLSearchParams({sessionId:chat,turnId,...ids});
    const expectReceipt=async()=>{
      const got=await raw(recorded());
      assert.equal(got.status,200);
      assert.equal(got.headers.get('content-type'),'image/png');
      assert.equal(got.headers.get('cache-control'),'private, no-store');
      assert.equal(got.headers.get('x-content-type-options'),'nosniff');
      assert.match(got.headers.get('content-disposition')??'',/^attachment;/);
      assert.deepEqual(Buffer.from(await got.arrayBuffer()),png);
    };
    const originalMessage=complete.messages.find(row=>row.role==='user');
    assert(originalMessage);
    const originalReceipt=complete.nativeConversation.projection.recordedFiles[originalMessage.id];
    assert.deepEqual(originalReceipt,{turnId:receiptTurn,files:[{...ref,name:'Camera.png',mediaType:'image/png'}]});
    await expectReceipt();
    assert.equal((await raw(recorded(receiptTurn,{...ref,revision:randomUUID()}))).status,404);
    assert.equal((await raw(recorded(receiptTurn,{...ref,fileId:randomUUID()}))).status,404);
    assert.equal((await raw(recorded(receiptTurn,ref,'/api/environment/documents'))).status,404);
    assert.equal((await raw(recorded(receiptTurn,ref,'/api/environment/files'))).status,404);
    assert.equal((await raw(recorded(receiptTurn,ref,i,randomUUID()))).status,404);
    const noSession=await fetch(origin+recorded(),{redirect:'manual'});
    assert.equal(noSession.status,401);
    assert.equal(captures.length,1);
    await host.close();host=undefined;await open();
    assert.equal((await raw(download)).status,200);
    await expectReceipt();
    await ok(w,await intent('A plain reply after reopening.'));
    assert.equal((await settle()).run.phase,'completed');
    assert.equal(captures.length,2);
    assert(!JSON.stringify(captures[1]).includes(base64));

    const beforeBranch=await ok(w),oldFirst=beforeBranch.messages.find(row=>row.role==='user');
    assert(oldFirst);
    const versionCommand=(view,operation,messageId,fields={})=>({action:'inline-version',sessionId:view.sessionId,
      projectionRevision:view.revision,release:view.nativeConversation.projection.release,operation,messageId,...fields});
    await ok(w,versionCommand(beforeBranch,'save',oldFirst.id,{
      requestId:randomUUID(),text:'Edited first message, without sharing original binary.',
    }));
    const edited=await settle();
    assert.equal(edited.run.phase,'completed');
    assert(!JSON.stringify(captures.at(-1)).includes(base64));
    assert.equal(edited.nativeConversation.projection.recordedFiles,undefined);
    assert.equal((await raw(recorded())).status,404);
    const editedFirst=edited.messages.find(row=>row.role==='user');
    assert(editedFirst);
    const restored=await ok(w,versionCommand(edited,'previous',editedFirst.id));
    assert.deepEqual(restored.nativeConversation.projection.recordedFiles[originalMessage.id],originalReceipt);
    await expectReceipt();
    assert.equal(captures.length,3);
    await ok(w,{action:'create-conversation'});
    assert.equal((await raw(recorded())).status,404);
    assert.equal((await raw(download)).status,404);
    assert.equal((await raw(w,await intent('Refuse another chat’s image.',selected))).status,409);
    await ok(w,{action:'select-session',id:sessionId});
    await ok(i,{sessionId,operation:'remove',...ref});
    assert.equal((await raw(w,await intent('Refuse a removed image.',selected))).status,409);
    assert.equal((await raw(recorded())).status,404);
    const removed=await ok(w);
    assert.equal(removed.nativeConversation.projection.recordedFiles,undefined);
    assert.equal(captures.length,3);
  }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
