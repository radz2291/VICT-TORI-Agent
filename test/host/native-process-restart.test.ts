import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync,realpathSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename,dirname,join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const childPath=fileURLToPath(new URL('../helpers/native-restart-child.ts',import.meta.url));
type ChildResult=Record<string,any>;
type WorkerMessage={ok:true;result:ChildResult}|{ok:false;code:string};

function runChild(work:Record<string,unknown>):Promise<ChildResult>{
  return new Promise((resolve,reject)=>{
    const child=fork(childPath,[],{execArgv:process.execArgv,stdio:['ignore','ignore','ignore','ipc']});
    let response:WorkerMessage|undefined;
    child.once('message',(message)=>{response=message as WorkerMessage;});
    child.once('error',reject);
    child.once('exit',(exitCode)=>{
      if(exitCode===0 && response?.ok) return resolve(response.result);
      reject(new Error(response?.ok===false?response.code:'FIXTURE_CHILD_EXIT_'+exitCode));
    });
    child.send(work,error=>{if(error)reject(error);});
  });
}

test('an offline VICT/Mastra host process restart preserves private history and never redispatches old turns',async()=>{
  const base=realpathSync(tmpdir());
  const directory=mkdtempSync(join(base,'tori-native-process-restart-'));
  const vaultKey=randomBytes(32);
  // Fictional workspace key through local test IPC only; no provider credentials.
  const state={directory,fixtureKey:vaultKey.toString('base64')};
  try {
    const first=await runChild({...state,phase:'initial'});
    assert.equal(first.terminal,'completed');
    assert.deepEqual(first.dispatches,['switch-a']);
    assert.equal(first.receipt.admission.modelId,'switch-a');
    const second=await runChild({...state,phase:'continue',firstTurn:first.receipt.id,
      firstRevision:first.firstRevision,secondRevision:first.secondRevision});
    assert.notEqual(second.pid,first.pid);
    assert.deepEqual(second.session,first.session);
    assert.deepEqual(second.beforeHistory,first.history);
    assert.deepEqual(second.recoveredA,first.receipt);
    assert.deepEqual(second.beforeDispatches,[]);
    assert.equal(second.duplicateTurn,first.receipt.id);
    assert.equal(second.duplicateStatus,'completed');
    assert.deepEqual(second.retryDispatches,[]);
    assert.equal(second.terminal,'completed');
    assert.deepEqual(second.dispatches,['switch-b']);
    assert.equal(second.receipt.threadId,first.receipt.threadId);
    assert.equal(second.receipt.admission.modelId,'switch-b');
    assert.equal(second.receipt.admission.applicationReleaseVersion,first.receipt.admission.applicationReleaseVersion);
    assert.notEqual(second.receipt.admission.activationVersion,first.receipt.admission.activationVersion);
    assert.deepEqual(second.history.map((entry:{role:string;text:string})=>[entry.role,entry.text]),[
      ['user','Process-restart synthetic question A'],['assistant','Synthetic reply from switch-a'],
      ['user','Process-restart synthetic question B'],['assistant','Synthetic reply from switch-b'],
    ]);
    const verified=await runChild({...state,phase:'verify',firstTurn:first.receipt.id,secondTurn:second.receipt.id});
    assert.notEqual(verified.pid,second.pid);
    assert.deepEqual(verified.session,first.session);
    assert.deepEqual(verified.recoveredA,first.receipt);
    assert.deepEqual(verified.recoveredB,second.receipt);
    assert.deepEqual(verified.history,second.history);
    assert.deepEqual(verified.dispatches,[]);
  } finally {
    vaultKey.fill(0);
    const resolved=realpathSync(directory);
    if(dirname(resolved)===base && basename(resolved).startsWith('tori-native-process-restart-')){
      rmSync(resolved,{recursive:true,maxRetries:2});
    }
  }
});

test('conversation export recovers all messages beyond the recall window after a process restart',async()=>{
  const base=realpathSync(tmpdir());
  const directory=mkdtempSync(join(base,'tori-native-process-restart-'));
  const vaultKey=randomBytes(32);
  const state={directory,fixtureKey:vaultKey.toString('base64')};
  try {
    const before=await runChild({...state,phase:'fill-history'});
    const after=await runChild({...state,phase:'read-history'});
    assert.notEqual(after.pid,before.pid);
    assert.deepEqual(before.dispatches,Array(12).fill('switch-a'));
    assert.deepEqual(after.dispatches,[]);
    assert.deepEqual(after.session,before.session);
    assert.deepEqual(after.history,before.history);
    assert.deepEqual(after.history.map((entry:{role:string;text:string})=>[entry.role,entry.text]),
      Array.from({length:12},(_,index)=>[
        ['user','Synthetic history item '+index],['assistant','Synthetic reply from switch-a'],
      ]).flat());
    assert.equal(new Set(after.history.map((entry:{id:string})=>entry.id)).size,24);
  } finally {
    vaultKey.fill(0);
    const resolved=realpathSync(directory);
    if(dirname(resolved)===base && basename(resolved).startsWith('tori-native-process-restart-')){
      rmSync(resolved,{recursive:true,maxRetries:2});
    }
  }
});
