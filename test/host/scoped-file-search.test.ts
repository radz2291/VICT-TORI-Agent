import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createConversationFilesPort } from '../../src/host/conversation-files-port.ts';
import { localFileSearchBudget, searchCurrentScopedFiles } from '../../src/host/scoped-file-search.ts';
import { openScopedTextFiles, type TextFileRequest } from '../../src/host/scoped-text-files.ts';

const primary = { ownerId: 'fixture-owner', workspaceId: 'fixture-workspace', conversationId: 'fixture-chat' };
const request:TextFileRequest = { scope: primary, allow: () => true };
const body=(text:string)=>Buffer.from(text,'utf8');

test('Mastra Workspace keyword search resolves current exact revisions through native scoped storage across reopen',async t=>{
  const root=await mkdtemp(join(tmpdir(),'vict-scoped-native-file-search-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  let store=await openScopedTextFiles(root,{maxBytes:8192});
  const signal=new AbortController().signal;
  let active=true;
  const port=()=>createConversationFilesPort(store,id=>id===primary.conversationId?primary:undefined);
  try{
    const a=await store.create(request,{name:'Fictional Notes.md',bytes:body('Introduction\nThe native bluefinch is in this scene.'),origin:'upload'});
    const b=await store.create(request,{name:'Related report.txt',bytes:body('Bluefinch bluefinch illustration'),origin:'generated'});
    const otherRequest={...request,scope:{...primary,ownerId:'fixture-outsider'}};
    const outsider=await store.create(otherRequest,{name:'Hidden outsider.txt',bytes:body('bluefinch unseenmarker'),origin:'upload'});
    await store.create({...request,scope:{...primary,conversationId:'foreign-chat'}},
      {name:'Other chat.txt',bytes:body('bluefinch foreigncontent'),origin:'upload'});
    const first=await port().search({sessionId:primary.conversationId,operation:'search',query:'BLUEFINCH'},()=>active,signal);
    assert.equal(first.hits.length,2);
    assert(first.hits.some(hit=>hit.fileId===b.fileId&&hit.revision===b.revision));
    assert.deepEqual(first.hits.find(hit=>hit.fileId===a.fileId),{
      fileId:a.fileId,revision:a.revision,name:a.name,line:2,excerpt:'The native bluefinch is in this scene.',
    });
    assert(!JSON.stringify(first.hits).includes(outsider.fileId));
    assert.equal(first.stillCurrent(),true);
    assert.throws(()=>port().search({sessionId:'foreign-chat',operation:'search',query:'bluefinch'},()=>active,signal),
      {code:'NOT_FOUND'});
    assert.throws(()=>port().search({sessionId:primary.conversationId,operation:'search',query:'bluefinch',revisions:[a]},
      ()=>active,signal),{code:'INVALID_INPUT'});
    const edited=await store.edit(request,a,body('New content with goldenbeak only.'));
    assert.equal(first.stillCurrent(),false);
    store.remove(request,b);
    store.close();
    store=await openScopedTextFiles(root,{maxBytes:8192});
    const old=(await port().search({sessionId:primary.conversationId,operation:'search',query:'bluefinch'},()=>active,signal));
    assert.deepEqual(old.hits,[]);
    const current=(await port().search({sessionId:primary.conversationId,operation:'search',query:'goldenbeak'},()=>active,signal));
    assert.deepEqual(current.hits.map(({fileId,revision})=>({fileId,revision})),[{fileId:a.fileId,revision:edited.revision}]);
    assert.deepEqual((await readdir(root)).sort(),['content','file-revisions.sqlite']);
    active=false;
    assert.equal(current.stillCurrent(),false);
  }finally{store.close();}
});

test('scope changes during search, per-file revocation and oversized corpus all refuse without a partial result',async t=>{
  const root=await mkdtemp(join(tmpdir(),'vict-scoped-native-file-search-race-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const store=await openScopedTextFiles(root,{maxBytes:8192});
  try{
    const ref=await store.create(request,{name:'Fixture.txt',bytes:body('riverrock riverrock'),origin:'upload'});
    const second=await store.create(request,{name:'Second.txt',bytes:body('riverrock sandstone'),origin:'upload'});
    let reads=0;
    const simple={
      list:store.list,
      async download(...args:Parameters<typeof store.download>){reads++;return store.download(...args);},
    };
    await assert.rejects(searchCurrentScopedFiles(simple,request,'riverrock',{...localFileSearchBudget,maxDocuments:1}),
      {code:'FILE_TOO_LARGE'});
    await assert.rejects(searchCurrentScopedFiles(simple,request,'riverrock',{...localFileSearchBudget,maxSourceBytes:27}),
      {code:'FILE_TOO_LARGE'});
    await assert.rejects(searchCurrentScopedFiles(simple,request,'riverrock',{...localFileSearchBudget,maxQueryBytes:1}),
      {code:'FILE_TOO_LARGE'});
    await assert.rejects(searchCurrentScopedFiles(simple,request,'\u0000'),{code:'INVALID_INPUT'});
    assert.equal(reads,0,'a budget refusal cannot read file bytes');
    let allowed=true;
    const selective={...request,allow:(_s,op,entry)=>op==='list'||entry?.fileId!==second.fileId||allowed} satisfies TextFileRequest;
    const revoking={
      list:store.list,
      async download(...args:Parameters<typeof store.download>){
        const current=await store.download(...args);
        if(current.metadata.fileId===second.fileId)allowed=false;
        return current;
      },
    };
    await assert.rejects(searchCurrentScopedFiles(revoking,selective,'riverrock'),{code:'CONFLICT'});
    assert.deepEqual((await searchCurrentScopedFiles(store,selective,'riverrock')).hits.map(hit=>hit.fileId),[ref.fileId]);
    const editing={
      list:store.list,
      async download(...args:Parameters<typeof store.download>){
        const current=await store.download(...args);
        if(current.metadata.fileId===ref.fileId)await store.edit(request,ref,body('replacement text'));
        return current;
      },
    };
    await assert.rejects(searchCurrentScopedFiles(editing,selective,'riverrock'),{code:'CONFLICT'});
    const abort=new AbortController();abort.abort();
    await assert.rejects(searchCurrentScopedFiles(store,{...request,signal:abort.signal},'riverrock'),{code:'CANCELLED'});
  }finally{store.close();}
});
