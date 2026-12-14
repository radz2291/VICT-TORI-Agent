import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { openToriProductState } from '../../src/host/product-state.ts';

test('app-owned sessions, settings and encrypted credentials reopen together',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-product-state-'));
  const key=randomBytes(32);
  const catalog={routes:[{id:'fixture',models:[{id:'model-a'}]}],modes:[{id:'normal',capabilities:[]}]};
  const options={directory,ownerActorId:'owner',vaultKey:key,catalog};
  let state:ReturnType<typeof openToriProductState>|undefined;
  try{
    state=openToriProductState(options);
    assert.throws(()=>state!.forOwner({actorId:'foreign'}),/TORI_STATE_SCOPE_DENIED/);
    const owner=state.forOwner({actorId:'owner'});
    const session=owner.createSession('tori','Notes');
    const added=await owner.settings.add(0,{label:'Fixture',routeId:'fixture',modelIds:['model-a']},'synthetic-key-only');
    const conn=added.connections[0]!;
    assert.equal(JSON.stringify(added).includes('synthetic-key-only'),false);
    await owner.settings.setEnabled(1,conn.id,true);
    await owner.settings.setDefault(2,{connectionId:conn.id,modelId:'model-a',modeId:'normal',tools:[]});
    state.close();
    state=openToriProductState(options);
    const reopened=state.forOwner({actorId:'owner'});
    assert.equal(reopened.workspace.id,owner.workspace.id);
    assert.equal(reopened.resolveThread(session.threadId).id,session.id);
    assert.equal((await reopened.settings.view()).defaultSelection?.modelId,'model-a');
    const selection=await reopened.settings.resolveAppliedSelection(3);
    assert.equal(await state.credentials.get(selection.credentialRef),'synthetic-key-only');
  }finally{
    state?.close();
    key.fill(0);
    for(const f of readdirSync(directory)) unlinkSync(join(directory,f));
    rmdirSync(directory);
  }
});
test('encrypted owner diagnostic is accessible only by its exact reply after reopening',()=>{
 const directory=mkdtempSync(join(tmpdir(),'tori-r04-scoped-thinking-'));
 const key=randomBytes(32);
 const options={directory,ownerActorId:'owner',vaultKey:key,
   sharedConversation:true,retainDisplayDiagnostics:true as const,catalog:{routes:[],modes:[{id:'normal',capabilities:[]}]}};
 const token='SYNTHETIC-APPROVED-THINKING-ONLY-ON-REPLY';
 let state:ReturnType<typeof openToriProductState>|undefined;
 try{
   state=openToriProductState(options);
   const owner=state.forOwner({actorId:'owner'});
   const a=owner.createSession('tori','A');
   const b=owner.createSession('tori','B');
   const reply={id:'answer-a',turnId:'turn-a'};
   owner.saveThinking(a.id,reply,{displayKind:'summary',text:token});
   assert.equal(owner.readThinking(b.id,[reply]).length,0);
   assert.equal(owner.readThinking(a.id,[{...reply,turnId:'old-turn'}]).length,0);
   assert.equal(owner.readThinking(a.id,[{...reply,id:'forged-reply'}]).length,0);
   assert.throws(()=>state!.forOwner({actorId:'different-owner'}),/TORI_STATE_SCOPE_DENIED/);
   state.close();
   const hasRaw=readdirSync(directory,{withFileTypes:true}).filter(x=>x.isFile()).some(f=>readFileSync(join(directory,f.name)).includes(Buffer.from(token)));
   assert.equal(hasRaw,false);
   state=openToriProductState(options);
   const fresh=state.forOwner({actorId:'owner'});
   assert.deepEqual(fresh.readThinking(a.id,[reply]),[{replyId:reply.id,displayKind:'summary',text:token}]);
   assert.equal(fresh.readThinking(b.id,[reply]).length,0);
 }finally{state?.close();key.fill(0);}
});
