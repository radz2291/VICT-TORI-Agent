import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync,mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { openNativeFixture } from '../../src/host/native-fixture.ts';

test('native duplicate Send binds to the same turn without a second dispatch, even after restart',async()=>{
  const root=join(process.cwd(),'.local-vict');
  mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'native-retry-proof-'));
  const vaultKey=randomBytes(32);
  let dispatches=0;
  const beforeStream=async(_profile:string,signal:AbortSignal|undefined)=>{
    dispatches++;
    await delay(350,undefined,{signal});
  };
  const options={directory,vaultKey,beforeStream};
  const first=await openNativeFixture(options);
  const [primary,reviewer]=first.sessions();
  assert.ok(primary&&reviewer);
  const request={idempotencyKey:'retry.qualification.one'};
  const prompt='Please check this retry fixture.';
  let turnId='';
  try{
    const original=await first.start(primary.id,prompt,request);
    turnId=original.turn.turnId;
    const retry=await first.start(primary.id,prompt,request);
    assert.equal(retry.turn.turnId,turnId);
    await assert.rejects(first.start(primary.id,'Different request.',request),{code:'VICT_COMMAND_IDEMPOTENCY_CONFLICT'});
    await assert.rejects(first.start(reviewer.id,prompt,request),{code:'VICT_COMMAND_IDEMPOTENCY_CONFLICT'});
    assert.equal((await original.outcomePromise).status,'completed');
    assert.equal((await retry.outcomePromise).status,'completed');
    assert.equal(dispatches,1);
    assert.deepEqual((await first.history(primary.id)).map(m=>m.role),['user','assistant']);
    assert.deepEqual(await first.history(reviewer.id),[]);
  }finally{await first.close();}
  const reopened=await openNativeFixture(options);
  try{
    const recovered=await reopened.start(primary.id,prompt,request);
    assert.equal(recovered.turn.turnId,turnId);
    assert.equal((await recovered.outcomePromise).status,'completed');
    assert.equal(dispatches,1);
    assert.deepEqual((await reopened.history(primary.id)).map(m=>m.role),['user','assistant']);
  }finally{await reopened.close();vaultKey.fill(0);}
});
