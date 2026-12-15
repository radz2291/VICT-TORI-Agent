import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';
import {createConversationPngPort} from '../../src/host/conversation-png-port.ts';

test('recorded binary download rechecks visible path after async selection resolution and fences final selection',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tori-fictional-recorded-response-fence-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'index.html'),'<title>Fictional download fence</title>');
  let scenario:'path'|'chat'|'clean'='path',pathVisible=true,selection='fixture-chat',lookups=0;
  const bytes=Buffer.from('fictional test body');
  const host=await startLocalWorkspaceServer({assetsDir:root,createWorkspacePort(){
    return {
      async currentSessionId(){
        if(++lookups===2&&scenario==='path')pathVisible=false;
        return selection;
      },
      peekCurrentSessionId:()=>selection,
      async read(){return {revision:1,sessions:[],agents:[],sessionId:selection,agentId:null,messages:[],run:null};},
      subscribe:()=>()=>{},
      async selectSession(){},async selectAgent(){},async send(){},async stop(){},
    };
  },conversationImages:{
    list(){throw Error('unexpected list');},async change(){throw Error('unexpected change');},
    async download(){throw Error('unexpected unrecorded download');},
    async downloadByReceipt(){
      return {
        bytes,metadata:{} as never,headers:{'Content-Type':'image/png','Content-Disposition':'attachment; filename="fixture.png"',
          'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'},
        stillPresent:()=>true,
        async recheck(){if(scenario==='chat')selection='different-chat';return pathVisible;},
      };
    },
  }});
  t.after(()=>host.close());
  const boot=await fetch(host.bootstrapUrl,{redirect:'manual'});
  assert.equal(boot.status,303);
  const Cookie=boot.headers.getSetCookie()[0].split(';')[0];
  const url=host.origin+'/api/environment/images/recorded-revision?sessionId=fixture-chat&turnId=fixture&fileId=fixture&revision=fixture';
  for(const run of ['path','chat','clean'] as const){
    scenario=run;pathVisible=true;selection='fixture-chat';lookups=0;
    const response=await fetch(url,{headers:{Cookie}});
    assert.equal(response.status,run==='clean'?200:404);
    const body=Buffer.from(await response.arrayBuffer());
    if(run==='clean')assert.deepEqual(body,bytes);
    else assert(!body.equals(bytes));
  }
});

test('binary path snapshot denies a branch swap after final receipt promise resolves in the same chat',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tori-fictional-final-native-path-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'index.html'),'<title>Fictional native path fence</title>');
  const sessionId='fixture-chat',scope={conversationId:sessionId,workspaceId:'fictional-space',ownerId:'fictional-owner'};
  const fileId='11111111-1111-4111-8111-111111111111',revision='22222222-2222-4222-8222-222222222222';
  const fixtureBytes=Buffer.from('fictional test body'),metadata={fileId,revision,state:'present' as const};
  let nativeThread='native-original',swap=true;
  const files=createConversationPngPort({
    list:()=>[metadata],
    async readCurrent(){return {bytes:fixtureBytes,metadata,headers:{'Content-Type':'image/png'}};},
  } as Parameters<typeof createConversationPngPort>[0],id=>id===sessionId?scope:undefined,
  async()=>nativeThread==='native-original',id=>{
    if(id!==sessionId)return;
    const selected=nativeThread;
    return ()=>nativeThread===selected;
  });
  const host=await startLocalWorkspaceServer({assetsDir:root,createWorkspacePort(){
    return {
      async currentSessionId(){return sessionId;},
      peekCurrentSessionId:()=>sessionId,
      async read(){return {revision:1,sessions:[],agents:[],sessionId,agentId:null,messages:[],run:null};},
      subscribe:()=>()=>{},
      async selectSession(){},async selectAgent(){},async send(){},async stop(){},
    };
  },conversationImages:{...files,async downloadByReceipt(...args){
    const result=await files.downloadByReceipt(...args);
    return {...result,async recheck(){
      const admitted=await result.recheck();
      assert.equal(admitted,true);
      if(swap)nativeThread='native-other-same-session';
      return admitted;
    }};
  }}});
  t.after(()=>host.close());
  const boot=await fetch(host.bootstrapUrl,{redirect:'manual'});
  const Cookie=boot.headers.getSetCookie()[0].split(';')[0];
  const url=host.origin+'/api/environment/images/recorded-revision?'+new URLSearchParams({
    sessionId,turnId:'admitted:'+'a'.repeat(64),fileId,revision,
  });
  const stale=await fetch(url,{headers:{Cookie}});
  assert.equal(stale.status,404);
  assert(!Buffer.from(await stale.arrayBuffer()).equals(fixtureBytes));
  swap=false;nativeThread='native-original';
  const fresh=await fetch(url,{headers:{Cookie}});
  assert.equal(fresh.status,200);
  assert.deepEqual(Buffer.from(await fresh.arrayBuffer()),fixtureBytes);
});
