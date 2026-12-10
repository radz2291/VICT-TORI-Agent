import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync,mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createSqliteAgentControlStores } from '@victframework/store-sqlite';
import { openNativeFixture } from '../../src/host/native-fixture.ts';

test('native local fixture persists a governed offline turn and scopes histories and Stop by session',async()=>{
  const base=join(process.cwd(),'.local-vict');
  mkdirSync(base,{recursive:true});
  const directory=mkdtempSync(join(base,'native-runtime-proof-'));
  const options={directory,vaultKey:randomBytes(32)};
  const fixture=await openNativeFixture(options);
  let ids:readonly string[]=[];
  let turnId:string|undefined;
  try {
    const [primary,reviewer]=fixture.sessions();
    assert.ok(primary&&reviewer);
    ids=[primary.id,reviewer.id];
    const started=await fixture.start(primary.id,'Test a private message.');
    turnId=started.turn.turnId;
    const settled=await started.outcomePromise;
    assert.equal(settled.status,'completed',JSON.stringify(settled));
    assert.equal(settled.admission?.providerId,'offline-fixture');
    await assert.rejects(fixture.stop(reviewer.id,started.turn.turnId),/SCOPE_DENIED/);
    assert.deepEqual(await fixture.history(reviewer.id),[]);
    const history=await fixture.history(primary.id);
    assert.deepEqual(history.map(m=>m.role),['user','assistant']);
    assert.equal(history[0]?.text,'Test a private message.');
    assert.match(history[1]?.text??'',/offline qualification fixture/);
    await assert.rejects(fixture.history('unknown'),/SCOPE_DENIED/);
  }finally {await fixture.close();}
  assert.ok(turnId);
  const governance=createSqliteAgentControlStores({path:join(directory,"fixture-control.sqlite")});
  try {
    const receipt=await governance.turns.getTurn(turnId);
    assert.equal(receipt?.status,"completed");
    assert.equal(receipt?.admission?.providerId,"offline-fixture");
    assert.deepEqual(receipt?.admission?.allowedTools,[]);
    assert.doesNotMatch(JSON.stringify(receipt),/Test a private message/);
  }finally{governance.close();}
  const reopened=await openNativeFixture(options);
  try{
    assert.deepEqual(reopened.sessions().map(s=>s.id),ids);
    assert.equal((await reopened.history(ids[0]!)).length,2);
    assert.deepEqual(await reopened.history(ids[1]!),[]);
    const reviewerTurn=await reopened.start(ids[1]!,'Review this.');
    assert.equal((await reviewerTurn.outcomePromise).status,'completed');
    assert.match((await reopened.history(ids[1]!))[1]?.text??'',/^Reviewer received/);
  }finally {await reopened.close();}
});
