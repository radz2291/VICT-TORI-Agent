import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { openNativeFixture } from '../../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../../src/host/workspace-projection.ts';

async function until<T>(read:()=>Promise<T>, ok:(value:T)=>boolean):Promise<T>{
  const deadline=Date.now()+5_000;
  do { const value=await read(); if(ok(value)) return value; await delay(20); }
  while(Date.now()<deadline);
  throw new Error('Qualification did not reach the expected state');
}

test('two actual offline VICT runs overlap; Stop settles only the selected session',async()=>{
  const base=join(process.cwd(),'var');
  mkdirSync(base,{recursive:true});
  const entered=new Map<string,AbortSignal>();
  const release=new AbortController();
  const key=randomBytes(32);
  const native=await openNativeFixture({
    directory:mkdtempSync(join(base,'overlap-proof-')),vaultKey:key,
    async beforeStream(profileId,signal){
      assert.ok(signal,'Mastra must pass the native cancellation signal');
      entered.set(profileId,signal);
      const breaker=AbortSignal.any([signal,release.signal]);
      try { await delay(12_000,undefined,{signal:breaker}); }
      catch(error) { signal.throwIfAborted(); if(!release.signal.aborted) throw error; }
    },
  });
  key.fill(0);
  try{
    const port=createWorkspacePorts(native,{qualificationMode:'synthetic'});
    const one=port('offline-overlap-a'), other=port('offline-overlap-b');
    const initial=await one.read();
    const reviewer=initial.sessions.find(s=>s.id!==initial.sessionId);
    assert.ok(reviewer);
    await other.selectSession(reviewer.id);
    await Promise.all([one.send('One, private.'),other.send('Two, private.')]);
    await until(async()=>entered.size,size=>size===2);
    assert.equal((await one.read()).run?.phase,'running');
    assert.equal((await other.read()).run?.phase,'running');
    assert.deepEqual((await one.read()).messages.map(m=>m.text),['One, private.']);
    assert.deepEqual((await other.read()).messages.map(m=>m.text),['Two, private.']);
    await one.stop();
    await until(one.read,v=>v.run?.phase==='cancelled');
    await until(async()=>entered.get('tori')?.aborted,aborted=>aborted===true);
    assert.equal(entered.get('tori.reviewer')?.aborted,false);
    assert.equal((await other.read()).run?.phase,'running');
    release.abort();
    const done=await until(other.read,v=>v.run?.phase==='completed');
    assert.equal(done.messages[0]?.text,'Two, private.');
    assert.match(done.messages[1]?.text??'',/^Reviewer received/);
    assert.ok(!(await one.read()).messages.some(m=>m.role==='assistant'));
    assert.equal((await one.read()).run?.phase,'cancelled');
  }finally{
    release.abort();
    await native.close();
  }
});
