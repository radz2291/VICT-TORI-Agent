import test from 'node:test';
import assert from 'node:assert/strict';
import {chmodSync,linkSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,unlinkSync,writeFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {initializeChatGptPlanHostId,readChatGptPlanHostId} from '../../src/host/chatgpt-plan-host-id.ts';

const fileName='chatgpt-plan-host-identity.sqlite';
const denied=/TORI_CHATGPT_PLAN_HOST_ID_UNAVAILABLE/;
function sandbox(run:(dir:string)=>void){
  const dir=mkdtempSync(join(realpathSync(tmpdir()),'tori-host-id-'));
  try{run(dir);}finally{rmSync(dir,{recursive:true,force:true});}
}
test('explicit new enrollment yields one opaque UUID reused by a cold process; other workspace distinct',()=>{
  sandbox(parent=>{
    const first=join(parent,'first'), other=join(parent,'other');
    mkdirSync(first,{mode:0o700});mkdirSync(other,{mode:0o700});
    assert.equal(readChatGptPlanHostId(first),undefined);
    assert(!existsSync(join(first,fileName)));
    initializeChatGptPlanHostId(first);
    const original=readChatGptPlanHostId(first);assert(original);
    assert.match(original,/^urn:uuid:[0-9a-f-]{36}$/);
    const module=new URL('../../src/host/chatgpt-plan-host-id.ts',import.meta.url).href;
    const cold=execFileSync(process.execPath,['--disable-warning=ExperimentalWarning','--input-type=module','-e',
      'const {readChatGptPlanHostId:f}=await import(process.argv[1]);process.stdout.write(f(process.argv[2])??"");',module,first],{encoding:'utf8'});
    assert.equal(cold,original);
    initializeChatGptPlanHostId(other);
    assert.notEqual(readChatGptPlanHostId(other),original);
    assert.throws(()=>initializeChatGptPlanHostId(first),denied);
    assert.equal(readChatGptPlanHostId(first),original);
  });
});
test('deleting initialized file or starting an old workspace cannot cause enrollment or mutate files',()=>{
  sandbox(dir=>{
    const path=join(dir,fileName);
    initializeChatGptPlanHostId(dir);assert(readChatGptPlanHostId(dir));
    writeFileSync(join(dir,'standard-local-host.sqlite'),'synthetic prior stock marker');
    unlinkSync(path);
    assert.equal(readChatGptPlanHostId(dir),undefined);
    assert.throws(()=>initializeChatGptPlanHostId(dir),denied);
    assert(!existsSync(path));
    assert.equal(readFileSync(join(dir,'standard-local-host.sqlite'),'utf8'),'synthetic prior stock marker');
  });
});
test('corruption, incomplete reservation, stale journal and mode/layout negatives do not recover or replace identity',()=>{
  sandbox(dir=>{
    const path=join(dir,fileName);
    writeFileSync(path,'',{mode:0o600}); // Simulated crash after exclusive reservation.
    assert.equal(readChatGptPlanHostId(dir),undefined);
    assert.throws(()=>initializeChatGptPlanHostId(dir),denied);
    assert.equal(readFileSync(path).length,0);
    unlinkSync(path);
    initializeChatGptPlanHostId(dir);assert(readChatGptPlanHostId(dir));
    if(process.platform!=='win32'){
      chmodSync(path,0o644);assert.equal(readChatGptPlanHostId(dir),undefined);chmodSync(path,0o600);
    }
    const other=join(dir,'other');linkSync(path,other);
    assert.equal(readChatGptPlanHostId(dir),undefined);unlinkSync(other);
    writeFileSync(path+'-journal','synthetic hot journal',{mode:0o600});
    assert.equal(readChatGptPlanHostId(dir),undefined);assert(existsSync(path+'-journal'));
    unlinkSync(path+'-journal');
    const raw=new DatabaseSync(path);raw.exec("UPDATE host_identity SET host_id='bad';");raw.close();
    const preserved=readFileSync(path);
    assert.equal(readChatGptPlanHostId(dir),undefined);assert.throws(()=>initializeChatGptPlanHostId(dir),denied);
    assert.deepEqual(readFileSync(path),preserved);
    if(process.platform!=='win32'){
      unlinkSync(path);writeFileSync(other,preserved,{mode:0o600});symlinkSync(other,path);
      assert.equal(readChatGptPlanHostId(dir),undefined);assert.deepEqual(readFileSync(other),preserved);
    }
  });
});

test('rejects benign closed WAL headers and never creates sidecars',()=>{
  sandbox(dir=>{
    initializeChatGptPlanHostId(dir);
    const path=join(dir,fileName);
    const raw=new DatabaseSync(path);raw.exec('PRAGMA journal_mode=WAL;');raw.close();
    const before=readFileSync(path);
    assert.deepEqual([...before.subarray(18,20)],[2,2]);
    for(const tail of ['-wal','-shm','-journal'])assert(!existsSync(path+tail));
    assert.equal(readChatGptPlanHostId(dir),undefined);
    for(const tail of ['-wal','-shm','-journal'])assert(!existsSync(path+tail));
    assert.deepEqual(readFileSync(path),before);
  });
});
