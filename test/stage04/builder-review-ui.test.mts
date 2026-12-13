import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {mkdtempSync,readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {startStage04BuilderWorkspace} from '../../src/stage04/builder/launch.ts';
import {filmPracticeBrief,qualifyFilmPracticeReview} from '../../scripts/stage04-film-practice-fixture.mts';
import {readWindowsWorkerPolicy} from '../../src/stage04/worker/windows-helper/policy.mjs';
const pin=(path:string)=>({path,digest:'sha256:'+createHash('sha256').update(readFileSync(path)).digest('hex')});
const bin=(name:string)=>pin(execFileSync('which',[name],{encoding:'utf8'}).trim());
const workerPolicy = () => process.platform === 'win32' ?
  readWindowsWorkerPolicy(process.env.TORI_STAGE04_WINDOWS_WORKER) : {unshare:bin('unshare'),bwrap:bin('bwrap'),prlimit:bin('prlimit'),node:pin(process.execPath),
  libraries:[...new Set(execFileSync('ldd',[process.execPath],{encoding:'utf8'}).match(/\/lib(?:64)?\/[^\s]+/gu))].map(pin),
  cpuSeconds:3,addressBytes:1073741824,openFiles:64,wallMs:8000,heapMiB:64,messageBytes:262144};
const packageSetDigest=JSON.parse(execFileSync(process.execPath,['scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json'],{encoding:'utf8'})).packageSetDigest;

test('real Chromium approves Builder preparation in chat and installation separately in native Settings',
  {timeout:70000,skip:!process.env.TORI_BUILDER_PROOF_CHROMIUM},async t=>{
  const scratch=mkdtempSync(join(tmpdir(),'tori-stage04-form-proof-'));
  const inherited={TMPDIR:process.env.TMPDIR,TMP:process.env.TMP,TEMP:process.env.TEMP};
  for(const key of Object.keys(inherited))process.env[key]=scratch;
  t.after(async()=>{
    for(const [key,value] of Object.entries(inherited)){
      if(value===undefined)delete process.env[key];
      else process.env[key]=value;
    }
    await rm(scratch,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  });
  const {prompt}=filmPracticeBrief;
  const completed:any[]=[];
  const app=await startStage04BuilderWorkspace({assetsDir:resolve('var/browser-build'),workerPolicy:workerPolicy(),
    authorPolicy:{wallMs:10000,messageBytes:524288},packageSetDigest,historyPageSize:1,reviewValidityMs:100000,interactivePreviewValidityMs:30000,
    offlineChat:filmPracticeBrief,
    qualifyForOwnerReview:e=>{
      completed.push(e);
      return qualifyFilmPracticeReview(e);
    }});
  const child=spawn('python',['test/stage04/builder-review-ui.py'],{stdio:['pipe','inherit','inherit']});
  const browser=new Promise<void>((resolve,reject)=>{
    child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('Actual handoff browser failed')));
  });
  void browser.catch(()=>{});
  child.stdin.end(JSON.stringify({bootstrap:app.server.bootstrapUrl,origin:app.server.origin,chromium:process.env.TORI_BUILDER_PROOF_CHROMIUM,prompt,scratch,directory:app.directory}));
  try{
    await browser;
    assert.equal(completed.length,1);
    const durable=new DatabaseSync(join(app.directory,'stage04-worker.sqlite'),{readOnly:true});
    try{
      assert.equal(durable.prepare("SELECT count(*) AS n FROM tori_worker_commit_v1 WHERE kind='artifact.append'").get()?.n,0,
        'preview records must not appear in the newly selected workspace');
    }finally{durable.close();}
    assert.equal((await app.inspection())?.layers.installed.state,'current');
  }finally{if(child.exitCode===null)child.kill('SIGKILL');await app.close();}
});
