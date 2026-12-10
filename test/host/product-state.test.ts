import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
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
