import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {digest} from '../../src/stage04/worker/program.mjs';
import {runStage04Worker} from '../../src/stage04/worker/isolate.mjs';
import {Stage04WorkerBroker} from '../../src/stage04/worker/broker.mjs';

const pin = path => ({path,digest:'sha256:'+createHash('sha256').update(readFileSync(path)).digest('hex')});
const bin = name => pin(execFileSync('which',[name],{encoding:'utf8'}).trim());
const policy = {
  unshare:bin('unshare'),bwrap:bin('bwrap'),prlimit:bin('prlimit'),node:pin(process.execPath),
  libraries:[...new Set(execFileSync('ldd',[process.execPath],{encoding:'utf8'}).match(/\/lib(?:64)?\/[^\s]+/gu))].map(pin),
  cpuSeconds:2,addressBytes:1073741824,openFiles:64,wallMs:3500,heapMiB:64,messageBytes:262144
};
const text = {codec:'text',required:true};
const program = {version:1,fields:{duration:text, date:{codec:'date',required:true},
  link:{codec:'https',required:false}}, output:{length:'duration',date:'date',source:'link'},
  effect:{kind:'artifact.append',resource:'tori.test-artifact-type'}};
const inputs = {duration:'Nine beats\n<not-markup> 🎬 '+ 'ü'.repeat(13000),date:'2024-02-29',
  link:'https://practice.example.invalid/demo'};
const invoke = (p=program,i=inputs,overrides={})=>runStage04Worker({program:p,inputs:i,policy,...overrides});

const bound = (p=program,i=inputs) => ({workspaceId:'sandbox-a',actorId:'actor-a',
  extensionId:'tori.test',actionId:'tori.test.save',actionRevision:'1',
  selection:{release:'release-authenticated',occurrence:'7'},activationId:'activation-current',
  operationId:'host-operation-a',nativeRunId:'native-run-a',programDigest:digest(p),inputDigest:digest(i),
  effect:p.effect.kind,resource:p.effect.resource});
const allow = ()=>'allow';
const scope = {actorId:'actor-a',workspaceId:'sandbox-a',extensionId:'tori.test',
  effect:program.effect.kind,resource:program.effect.resource};

test('native-bound broker preserves bytes, rejects stale/forged/changed/cancelled work, and recovers exact receipt', async () => {
  const dir = mkdtempSync(join(tmpdir(),'tori-stage04-worker-test-'));
  const db = join(dir,'broker.sqlite');
  let broker = new Stage04WorkerBroker(db);
  try {
    const result=await invoke();
    const invocation=bound();
    const commit=(options={})=>broker.commitStage04Intent({invocation,result,authorize:allow,...options});
    assert.throws(()=>commit({authorize:()=>false}),{code:'DENIED'});
    assert.throws(()=>commit({result:{...result}}),{code:'DENIED'});
    assert.throws(()=>commit({invocation:{...invocation,inputDigest:digest({different:true})}}),{code:'DENIED'});
    const controller=new AbortController();
    let checks=0;
    assert.throws(()=>commit({signal:controller.signal,authorize:()=>{
      if(++checks===2) controller.abort();
      return 'allow';
    }}),{code:'CANCELLED'});
    assert.equal(checks,2);
    const receipt=commit();
    assert.equal(receipt.nativeRunId,invocation.nativeRunId);
    broker.close();
    broker=new Stage04WorkerBroker(db);
    assert.deepEqual(commit(),receipt);
    assert.throws(()=>commit({authorize:()=> 'stale'}),{code:'STALE'});
    assert.deepEqual(broker.read({scope,recordId:receipt.recordId,authorize:allow}),{
      receipt,payload:{length:inputs.duration,date:inputs.date,source:inputs.link}
    });
    assert.equal(broker.read({scope:{...scope,workspaceId:'sandbox-b'},recordId:receipt.recordId,authorize:allow}),null);
    assert.throws(()=>broker.read({scope,recordId:receipt.recordId,authorize:()=>false}),{code:'DENIED'});
    const changed={...inputs,date:'2024-03-01'};
    const changedResult = await invoke(program,changed);
    assert.throws(()=>commit({invocation:bound(program,changed),result:changedResult}),{code:'REQUEST_CONFLICT'});
    assert.notEqual(commit({invocation:{...invocation,operationId:'host-operation-b'}}).recordId,receipt.recordId);
  } finally { broker.close(); rmSync(dir,{recursive:true,force:true}); }
});

test('can prepare only an authorized typed candidate record; invalid and unsupported requests fail closed',async()=>{
  await assert.rejects(invoke(program,{...inputs,date:'2026-02-29'}),{code:'INVALID'});
  await assert.rejects(invoke(program,{...inputs,link:'https://@practice.example.invalid/'}),{code:'INVALID'});
  await assert.rejects(invoke(program,{...inputs,workspaceId:'sandbox-b'}),{code:'INVALID'});
  await assert.rejects(invoke(program,inputs,{policy:{...policy,messageBytes:16}}),{code:'WORKER_BUDGET'});
  await assert.rejects(invoke(program,inputs,{policy:{...policy,node:{...policy.node,digest:'sha256:'+'0'.repeat(64)}}}),
    {code:'ISOLATION_UNAVAILABLE'});
  const ctl = new AbortController();
  const pending = invoke(program,inputs,{signal:ctl.signal});
  ctl.abort();
  await assert.rejects(pending,{code:'CANCELLED'});
  const p={...program,effect:{kind:'candidate.prepare',resource:'tori.candidate-brief'}};
  const result=await invoke(p);
  const broker=new Stage04WorkerBroker(':memory:');
  try {
    const invocation={...bound(p),proposalId:'host-proposal',candidateRevision:'1'};
    assert.throws(()=>broker.commitStage04Intent({invocation,result,authorize:()=> 'stale'}),{code:'STALE'});
    const receipt=broker.commitStage04Intent({invocation,result,authorize:allow});
    assert.equal(receipt.kind,'candidate.prepare');
  } finally {broker.close();}
});

test('unchanged launcher contains a test-only interpreter and rejects its forged output', async () => {
  const {copyFileSync, writeFileSync} = await import('node:fs');
  const {pathToFileURL} = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(),'tori-stage04-worker-boundary-'));
  const canary = join(dir,'host-only');
  const {createServer} = await import('node:net');
  const server = createServer(socket=>socket.end());
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  try {
    writeFileSync(canary,'fictional adjacent data');
    const {mkdirSync}=await import('node:fs');
    mkdirSync(join(dir,'backends'));
    for (const file of ['isolate.mjs','program.mjs','rules.mjs','backends/linux.mjs','backends/windows.mjs','backends/windows-guest.mjs']) {
      copyFileSync(new URL('../../src/stage04/worker/'+file,import.meta.url),join(dir,file));
    }
    writeFileSync(join(dir,'entry.mjs'),`
      import {runProgram} from './program.mjs';
      import fs from 'node:fs';
      import assert from 'node:assert/strict';
      import {connect} from 'node:net';
      assert.equal(process.env.TORI_WORKER_SYNTHETIC,undefined);
      assert.throws(()=>fs.readFileSync(${JSON.stringify(canary)}),{code:'ENOENT'});
      assert.throws(()=>fs.writeFileSync('/work/no-write','test'),{code:'EROFS'});
      assert.throws(()=>fs.statSync('/proc/1/environ'),{code:'ENOENT'});
      await assert.rejects(new Promise((resolve, reject) => {
        const socket = connect({port:${server.address().port},host:'127.0.0.1'});
        socket.once('error',reject);
        socket.once('connect',()=>{socket.end();resolve();});
      }),error=>['ENETUNREACH','ECONNREFUSED','EPERM','EHOSTUNREACH'].includes(error.code));
      const chunks=[];
      for await (const chunk of process.stdin) chunks.push(chunk);
      const {program, inputs}=JSON.parse(Buffer.concat(chunks));
      process.stdout.write(JSON.stringify({intent:runProgram(program,inputs)}));
    `);
    const {runStage04Worker: alternate}=await import(pathToFileURL(join(dir,'isolate.mjs')));
    process.env.TORI_WORKER_SYNTHETIC='fictional environment canary';
    const result=await alternate({program,inputs,policy});
    assert.equal(result.inputDigest,digest(inputs));
    const broker=new Stage04WorkerBroker(':memory:');
    try {
      assert.throws(()=>broker.commitStage04Intent({invocation:bound(),result,authorize:allow}),{code:'DENIED'});
    } finally {broker.close();}
    writeFileSync(join(dir,'entry.mjs'),`
      process.stdin.resume();
      process.stdin.on('end',()=>process.stdout.write(JSON.stringify({
        intent:{kind:'artifact.append',resource:'tori.test-artifact-type',data:{bad:'forged'}}
      })));
    `);
    await assert.rejects(alternate({program,inputs,policy}),{code:'WORKER_PROTOCOL'});
    const assertOutput = async (body, expected, budget={})=>{
      writeFileSync(join(dir,'entry.mjs'), `process.stdin.resume();process.stdin.on('end',()=>{${body}});`);
      await assert.rejects(alternate({program,inputs,policy:{...policy,...budget}}),{code:expected});
    };
    await assertOutput("process.stdout.write(Buffer.from([0xff]));", 'WORKER_PROTOCOL');
    await assertOutput("process.stdout.write('[]{}');", 'WORKER_PROTOCOL');
    await assertOutput("process.stdout.write('x'.repeat(320000));", 'WORKER_BUDGET');
    await assertOutput("process.exit(3);", 'ISOLATION_UNAVAILABLE');
    await assertOutput("setInterval(()=>{},1000);", 'WORKER_BUDGET',{wallMs:150});
  } finally {
    await new Promise(done=>server.close(done));
    delete process.env.TORI_WORKER_SYNTHETIC;
    rmSync(dir,{recursive:true,force:true});
  }
});

test('generic record listing pages only authorized actor/workspace/resource and preserves same-date entries',async()=>{
  const b=new Stage04WorkerBroker(':memory:');
  try{
    const first=await invoke();
    const add=(op,extra={})=>b.commitStage04Intent({invocation:{...bound(),operationId:op,...extra},result:first,authorize:allow});
    const one=add('one'),two=add('two'),outside=add('another',{workspaceId:'sandbox-b'});
    const a=b.list({scope,limit:1,authorize:allow});
    assert.equal(a.rows[0].receipt.recordId,two.recordId);
    assert.equal(a.nextCursor,two.recordId);
    const next=b.list({scope,afterCursor:a.nextCursor,limit:1,authorize:allow});
    assert.equal(next.rows[0].receipt.recordId,one.recordId);
    assert.equal(next.rows[0].payload.date,a.rows[0].payload.date);
    assert.equal(new Set([next.rows[0].payload.date,a.rows[0].payload.date]).size,1);
    assert.equal(next.nextCursor,null);
    assert.throws(()=>b.list({scope,afterCursor:outside.recordId,limit:1,authorize:allow}),{code:'DENIED'});
    assert.throws(()=>b.list({scope,limit:1,authorize:()=> 'stale'}),{code:'STALE'});
    assert.deepEqual(b.list({scope:{...scope,resource:'other'},limit:2,authorize:allow}),{rows:[],nextCursor:null});
    const newest={...inputs,date:'2026-11-18',duration:'Try a one-beat lead.'}, native=await invoke(program,newest);
    const three=b.commitStage04Intent({invocation:{...bound(program,newest),operationId:'different-date'},result:native,authorize:allow});
    const grouped=b.list({scope,limit:1,authorize:allow,orderBy:'date',summarize:{distinct:'date',latest:'length'}});
    assert.equal(grouped.rows[0].receipt.recordId,three.recordId);
    assert.deepEqual(grouped.summary,{distinctCount:2,latest:'Try a one-beat lead.'});
    const groupedNext=b.list({scope,afterCursor:grouped.nextCursor,limit:1,authorize:allow,orderBy:'date',summarize:{distinct:'date',latest:'length'}});
    assert.equal(groupedNext.rows[0].receipt.recordId,two.recordId);
    assert.deepEqual(groupedNext.summary,grouped.summary,'counts and next step apply to the entire authorized scope, not the page');

  }finally{b.close();}
});
