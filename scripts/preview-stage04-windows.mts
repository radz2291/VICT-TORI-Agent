import {execFileSync} from 'node:child_process';
import {existsSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {startStage04BuilderWorkspace} from '../src/stage04/builder/launch.ts';
import {readWindowsWorkerPolicy} from '../src/stage04/worker/windows-helper/policy.mjs';
import type {SyntheticChatWriteOperator} from '../src/host/stage04-chat-write.ts';
import {actionId} from '../extensions/builder/adapter.ts';
import {filmPracticeBrief,qualifyFilmPracticeReview} from './stage04-film-practice-fixture.mts';

// Local owner walkthrough with an exact, fictional model response.
if(process.argv.length!==4)throw Error('Pass the prepared worker directory and a private ready-file path.');
const workerPolicy=readWindowsWorkerPolicy(process.argv[2]);
const ready=resolve(process.argv[3]);
const stop=ready+'.stop';
if(existsSync(ready)||existsSync(stop))throw Error('Choose a fresh ready-file path.');
const packageSetDigest=JSON.parse(execFileSync(process.execPath,[
  'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
],{encoding:'utf8'})).packageSetDigest;
let decide:Parameters<SyntheticChatWriteOperator['bind']>[0]|undefined;
const app=await startStage04BuilderWorkspace({
  assetsDir:resolve('var/browser-build'),workerPolicy,packageSetDigest,
  authorPolicy:{wallMs:10000,messageBytes:524288},historyPageSize:10,
  reviewValidityMs:30*60*1000,interactivePreviewValidityMs:15*60*1000,
  offlineChat:filmPracticeBrief,qualifyForOwnerReview:qualifyFilmPracticeReview,
  syntheticChatWriteOperator:{bind(next){decide=next;}},
});
let stopping=false;
const shutdown=()=>{stopping=true;};
process.on('SIGINT',shutdown);
process.on('SIGTERM',shutdown);
const ctl=createSqliteAgentControlStores({path:join(app.directory,'switch-control.sqlite')});
try{
  writeFileSync(ready,JSON.stringify({bootstrap:app.server.bootstrapUrl,origin:app.server.origin,pid:process.pid}),{flag:'wx',mode:0o600});
  while(!stopping&&!existsSync(stop)){
    for(const a of await ctl.approvals.listOpenApprovals()){
      // Exercise the native write decision for this fixture only. Settings
      // approval for the candidate is a separate owner action in the browser.
      if(decide&&a.capabilityId===actionId&&a.effect==='write'){
        try {
          await decide({approvalId:a.approvalId,invocationId:a.invocationId,turnId:a.turnId,argDigest:a.argDigest,decision:'approved'});
        } catch (error) {
          if(!(error instanceof Error)||error.message!=='TORI_SYNTHETIC_WRITE_DECISION_DENIED')throw error;
        }
      }
    }
    await sleep(200);
  }
}finally{
  ctl.close();
  try{await app.close();}finally{
    await rm(ready,{force:true});
    await rm(stop,{force:true});
  }
}
