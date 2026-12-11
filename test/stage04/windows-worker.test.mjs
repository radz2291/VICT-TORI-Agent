import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {copyFileSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {test} from 'node:test';
import {Stage04WorkerBroker} from '../../src/stage04/worker/broker.mjs';
import {runStage04Worker} from '../../src/stage04/worker/isolate.mjs';
import {digest} from '../../src/stage04/worker/program.mjs';
import {readWindowsWorkerPolicy} from '../../src/stage04/worker/windows-helper/policy.mjs';

const available = process.platform === 'win32' && process.env.TORI_STAGE04_WINDOWS_WORKER;
const policy = () => readWindowsWorkerPolicy(process.env.TORI_STAGE04_WINDOWS_WORKER);

test('Windows worker preserves exact UTF-8 and native broker authority', {skip:!available}, async () => {
  const program = {version:1,fields:{
    lesson:{codec:'text',required:true},date:{codec:'date',required:true},link:{codec:'https',required:false},
  },output:{lesson:'lesson',date:'date',link:'link'},effect:{kind:'artifact.append',resource:'tori.test-record'}};
  const inputs = {lesson:'Nine beats\n🎬 '+'ü'.repeat(13000),date:'2024-02-29',link:'https://practice.example.invalid/scene'};
  const settings = policy();
  const run = (extra = {}) => runStage04Worker({program,inputs,policy:settings,...extra});
  const result = await run();
  const scope = {actorId:'test-actor',workspaceId:'test-workspace',extensionId:'tori.test',
    effect:program.effect.kind,resource:program.effect.resource};
  const invocation = {...scope,actionId:'tori.test.save',actionRevision:'1',
    selection:{release:'test-release',occurrence:'1'},activationId:'test-activation',
    operationId:'test-operation',nativeRunId:'test-run',programDigest:digest(program),inputDigest:digest(inputs)};
  const broker = new Stage04WorkerBroker(':memory:');
  try {
    const authorize = () => 'allow';
    const receipt = broker.commitStage04Intent({invocation,result,authorize});
    assert.deepEqual(broker.read({scope,recordId:receipt.recordId,authorize}).payload,inputs);
    assert.equal(broker.read({scope:{...scope,workspaceId:'other'},recordId:receipt.recordId,authorize}),null);
    assert.throws(() => broker.commitStage04Intent({invocation,result:{...result},authorize}),{code:'DENIED'});
    assert.throws(() => broker.commitStage04Intent({invocation,result,authorize:()=>'stale'}),{code:'STALE'});
    await assert.rejects(run({inputs:{...inputs,link:'https://@practice.example.invalid/'}}),{code:'INVALID'});
    await assert.rejects(run({policy:{...settings,guest:{...settings.guest,digest:'sha256:'+'0'.repeat(64)}}}),
      {code:'ISOLATION_UNAVAILABLE'});
    const controller = new AbortController();
    const cancelled = run({signal:controller.signal});
    controller.abort();
    await assert.rejects(cancelled,{code:'CANCELLED'});
  } finally { broker.close(); }
});

function launchCanary(settings,root,source,wallMs=settings.wallMs) {
  const runtime = join(root,'runtime');
  const profile = join(root,'empty');
  mkdirSync(runtime);mkdirSync(profile);
  const engine = join(runtime,'wasmtime.exe');
  const executable = join(root,'supervisor.exe');
  copyFileSync(settings.engine.path,engine);
  copyFileSync(settings.helper.path,executable);
  copyFileSync(settings.guest.path,join(runtime,'guest.cwasm'));
  const script = Buffer.from(source);
  const prefix = Buffer.alloc(4);
  prefix.writeInt32LE(script.length);
  const child = spawn(executable,[root,2,settings.messageBytes,wallMs,settings.cpuSeconds,settings.commitBytes,64*1024*1024].map(String),{
    cwd:runtime,windowsHide:true,stdio:['pipe','pipe','pipe'],
    env:{SystemRoot:process.env.SystemRoot,WINDIR:process.env.SystemRoot,LOCALAPPDATA:profile,
      USERPROFILE:profile,TEMP:profile,TMP:profile,TORI_STAGE04_SYNTHETIC_CREDENTIAL:'fictional'},
  });
  const output = [], errors = [];
  child.stdout.on('data',chunk=>output.push(chunk));
  child.stderr.on('data',chunk=>errors.push(chunk));
  child.stdin.on('error',()=>{});
  const done = new Promise((resolve,reject) => {
    child.once('error',reject);
    child.once('close',code => resolve({code,output:Buffer.concat(output).toString(),error:Buffer.concat(errors).toString()}));
  });
  child.stdin.write(Buffer.concat([prefix,script,Buffer.from('{}')]));
  return {child,done};
}

test('Windows guest has no preopens, ambient credentials, networking or subprocesses',
  {skip:!available,timeout:30000}, async () => {
    const root = mkdtempSync(join(tmpdir(),'tori-stage04-worker-'));
    const outside = join(root,'synthetic-owner.txt');
    writeFileSync(outside,'fictional outside file');
    try {
      const source = [
        'const result={};',
        'result.readDenied=std.loadFile('+JSON.stringify(outside)+')===null;',
        'result.runtimeFileDenied=std.loadFile('+JSON.stringify(join(root,'runtime','guest.cwasm'))+')===null;',
        'result.writeDenied=std.open('+JSON.stringify(outside+'.new')+',"wb")===null;',
        'result.credentialAbsent=std.getenv("TORI_STAGE04_SYNTHETIC_CREDENTIAL")==null;',
        'result.networkAbsent=typeof std.urlGet==="undefined";',
        'result.processAbsent=typeof std.popen==="undefined";',
        'std.out.puts(JSON.stringify(result));',
      ].join('');
      const {done} = launchCanary(policy(),root,source);
      const result = await done;
      assert.equal(result.code,0,result.error);
      assert.deepEqual(JSON.parse(result.output),{readDenied:true,runtimeFileDenied:true,writeDenied:true,
        credentialAbsent:true,networkAbsent:true,processAbsent:true});
    } finally { rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:50}); }
});

test('Windows guest is limited to its linear memory budget',{skip:!available,timeout:30000},async()=>{
  for (const [size,allowed] of [[8,true],[96,false]]) {
    const root = mkdtempSync(join(tmpdir(),'tori-stage04-worker-'));
    try {
      const source='const data=new Uint8Array('+size+'*1024*1024); data[data.length-1]=87; std.out.puts(String(data[data.length-1]));';
      const result=await launchCanary(policy(),root,source).done;
      if(allowed){assert.equal(result.code,0,result.error);assert.equal(result.output,'87');}
      else{assert.equal(result.code,66);assert.equal(result.output,'');}
    } finally { rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:50}); }
  }
});

test('Windows supervisor reaps a running guest when the request channel closes or its wall budget expires',
  {skip:!available,timeout:30000}, async () => {
    const settings = {...policy(),cpuSeconds:10};
    for (const mode of ['cancel','deadline']) {
      const root = mkdtempSync(join(tmpdir(),'tori-stage04-worker-'));
      const mark = launchCanary(settings,root,'while(true){}', mode==='deadline'?3500:settings.wallMs);
      try {
        if (mode==='cancel') {
          // A guest may start after profile setup. Allow time for it to run before
          // closing the trusted request channel that also handles parent exit.
          await sleep(1500);
          assert.equal(mark.child.exitCode,null);
          mark.child.stdin.destroy();
        }
        const ended = await mark.done;
        assert.equal(ended.code,mode==='cancel'?65:64,ended.error);
        assert.equal(ended.output,'');
        // The staged executable can be removed on Windows once the job has reaped it.
        rmSync(join(root,'runtime','wasmtime.exe'));
      } finally {
        mark.child.stdin.destroy();
        if (mark.child.exitCode===null) mark.child.kill();
        await mark.done;
        rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});
      }
    }
});
