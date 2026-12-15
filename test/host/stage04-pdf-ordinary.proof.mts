import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>',
  ];
  let content='%PDF-1.4\n';
  const offsets=objects.map((body,i)=>{
    const offset=content.length;
    content+=(i+1)+' 0 obj\n'+body+'\nendobj\n';
    return String(offset).padStart(10,'0');
  });
  const xref=content.length;
  content+='xref\n0 4\n0000000000 65535 f \n'+offsets.map(o=>o+' 00000 n \n').join('')+
    'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  const pdf=Buffer.from(content,'ascii');
test('ordinary PDF storage, exact one-reply OpenAI document, and no later or cross-chat document egress',async t=>{
  const root=await mkdtemp(join(tmpdir(),'fictional-tori-pdf-host-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fixture.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  await writeFile(join(assetsDirectory,'index.html'),'<title>Fictional PDF test</title>');
  const originFetch=globalThis.fetch,captures:any[]=[];
  const base64=pdf.toString('base64');
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.protocol==='http:'&&url.hostname==='127.0.0.1')return originFetch(input,init);
    assert.equal(url.href,'https://api.openai.com/v1/responses');
    const req=JSON.parse(String(init?.body));assert.equal(req.model,'gpt-4.1-mini');
    assert(!req.tools?.length);captures.push(req);
    const answer='Fictional file reply.';
    const item={type:'message',role:'assistant',id:'msg_fixture',status:'in_progress',content:[]};
    const content={type:'output_text',text:answer,annotations:[]};
    const usage={input_tokens:7,output_tokens:7,total_tokens:14,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}};
    const response={id:'resp_fixture',object:'response',model:req.model,created_at:1,status:'in_progress'};
    const events=[
      {type:'response.created',response},
      {type:'response.output_item.added',output_index:0,item},
      {type:'response.output_text.delta',item_id:item.id,output_index:0,content_index:0,delta:answer},
      {type:'response.output_item.done',output_index:0,item:{...item,status:'completed',content:[content]}},
      {type:'response.completed',response:{...response,status:'completed',usage}},
    ];
    return new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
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
    const c='/api/environment/connections',w='/api/workspace',i='/api/environment/documents';
    let s=await ok(c);
    s=(await ok(c,{action:'add',revision:s.revision,label:'Fictional OpenAI',routeId:'openai-api',
      modelIds:['gpt-4.1-mini'],secret:'sk-fictional-proof-no-network'})).view;
    const connectionId=s.connections[0].id;
    s=(await ok(c,{action:'set-enabled',revision:s.revision,connectionId,enabled:true})).view;
    await ok(c,{action:'set-default',revision:s.revision,selection:{connectionId,modelId:'gpt-4.1-mini',modeId:'chat-only',tools:[]}});
    const v=await ok(w),sessionId=v.sessionId;
    const choice=v.nativeConversation.projection.pdfAttachmentChoice;
    assert.equal(choice.mode,'document-only');
    const upload={sessionId,operation:'upload',name:'Camera.pdf',base64};
    assert.equal((await raw(i,{...upload,base64:'cannot decode!'})).status,400);
    assert.equal((await raw(i,{...upload,base64:Buffer.from('not an document').toString('base64')})).status,422);
    const document=(await ok(i,upload)).document;
    const ref={fileId:document.fileId,revision:document.revision};
    assert.equal(document.mediaType,'application/pdf');
    const download=i+'/download?'+new URLSearchParams({sessionId,...ref});
    const local=await raw(download);
    assert.equal(local.status,200);assert.equal(local.headers.get('content-type'),'application/pdf');
    assert.deepEqual(Buffer.from(await local.arrayBuffer()),pdf);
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
    const selected={attachments:[ref],attachmentConsent:{mode:'document-only',connectionId,modelId:'gpt-4.1-mini',settingsRevision:choice.settingsRevision,confirmationId:choice.confirmationId}};
    assert.equal((await raw(w,await intent('Text intent cannot reinterpret a real PDF.',{
      ...selected,attachmentConsent:{mode:'document-only',connectionId,modelId:'glm-5.3-flash',settingsRevision:choice.settingsRevision,confirmationId:choice.confirmationId},
    }))).status,400);
    assert.equal((await raw(w,await intent('Do not process two documents.',{...selected,attachments:[ref,{...ref,fileId:randomUUID()}]}))).status,400);
    assert.equal(captures.length,0);
    await ok(w,await intent('Use my selected document for this one reply.',selected));
    const complete=await settle();assert.equal(complete.run.phase,'completed');
    assert.equal(captures.length,1);
    const user=captures[0].input.filter(item=>item.role==='user').at(-1);
    assert.deepEqual(user.content.filter(part=>part.type==='input_file'),[
      {type:'input_file',filename:'attachment.pdf',file_data:'data:application/pdf;base64,'+base64},
    ]);
    assert.equal((await raw(w,await intent('Reusing a consumed confirmation must fail.',selected))).status,409);
    assert(!JSON.stringify(complete).includes(base64));

    const receiptTurn=complete.run.id;
    const recorded=(turnId=receiptTurn,ids=ref,endpoint=i,chat=sessionId)=>endpoint+'/recorded-revision?'+
      new URLSearchParams({sessionId:chat,turnId,...ids});
    const expectReceipt=async()=>{
      const got=await raw(recorded());
      assert.equal(got.status,200);
      assert.equal(got.headers.get('content-type'),'application/pdf');
      assert.equal(got.headers.get('cache-control'),'private, no-store');
      assert.equal(got.headers.get('x-content-type-options'),'nosniff');
      assert.match(got.headers.get('content-disposition')??'',/^attachment;/);
      assert.deepEqual(Buffer.from(await got.arrayBuffer()),pdf);
    };
    const originalMessage=complete.messages.find(row=>row.role==='user');
    assert(originalMessage);
    const originalReceipt=complete.nativeConversation.projection.recordedFiles[originalMessage.id];
    assert.deepEqual(originalReceipt,{turnId:receiptTurn,files:[{...ref,name:'Camera.pdf',mediaType:'application/pdf'}]});
    await expectReceipt();
    assert.equal((await raw(recorded(receiptTurn,{...ref,revision:randomUUID()}))).status,404);
    assert.equal((await raw(recorded(receiptTurn,{...ref,fileId:randomUUID()}))).status,404);
    assert.equal((await raw(recorded(receiptTurn,ref,'/api/environment/images'))).status,404);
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
    const renewed=(await ok(w)).nativeConversation.projection.pdfAttachmentChoice;
    const refreshed={...selected,attachmentConsent:{...selected.attachmentConsent,confirmationId:renewed.confirmationId}};
    assert.equal((await raw(w,await intent('A valid confirmation with a wrong revision is denied.',{
      ...refreshed,attachments:[{...ref,revision:randomUUID()}],
    }))).status,409);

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
    assert.equal((await raw(w,await intent('Refuse another chat’s document.',selected))).status,409);
    await ok(w,{action:'select-session',id:sessionId});
    await ok(i,{sessionId,operation:'remove',...ref});
    const fresh=(await ok(w)).nativeConversation.projection.pdfAttachmentChoice;
    assert.equal((await raw(w,await intent('Refuse a removed document.',{
      ...selected,attachmentConsent:{...selected.attachmentConsent,confirmationId:fresh.confirmationId},
    }))).status,409);
    assert.equal((await raw(recorded())).status,404);
    const removed=await ok(w);
    assert.equal(removed.nativeConversation.projection.recordedFiles,undefined);
    assert.equal(captures.length,3);
  }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
