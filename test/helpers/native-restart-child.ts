import { Buffer } from 'node:buffer';
import { openNativeModelSwitchQualification } from '../../src/host/native-fixture.ts';

type Work = {
  directory: string;
  fixtureKey: string;
  phase: 'initial'|'continue'|'verify'|'fill-history'|'read-history';
  firstTurn?: string;
  secondTurn?: string;
  firstRevision?: number;
  secondRevision?: number;
};
const promptA='Process-restart synthetic question A';
const promptB='Process-restart synthetic question B';
const keyA='process.restart.native.first';
const keyB='process.restart.native.second';

async function run(work:Work) {
  const dispatches:string[]=[];
  const vaultKey=Buffer.from(work.fixtureKey,'base64');
  let runtime:Awaited<ReturnType<typeof openNativeModelSwitchQualification>>|undefined;
  try {
    runtime=await openNativeModelSwitchQualification({directory:work.directory,vaultKey,
      observeDispatch:model=>dispatches.push(model)});
    const session=runtime.sessions()[0];
    if(!session) throw new Error('FIXTURE_SESSION_MISSING');
    if(work.phase==='fill-history'){
      const revision=(await runtime.instructions.view()).revision;
      for(let index=0;index<12;index++){
        const turn=await runtime.start(session.id,'Synthetic history item '+index,{
          idempotencyKey:'history-window-'+index,expectedSettingsRevision:String(revision),
        });
        if((await turn.outcomePromise).status!=='completed') throw new Error('FIXTURE_HISTORY_INCOMPLETE');
      }
      return {pid:process.pid,session,dispatches,history:await runtime.history(session.id)};
    }
    if(work.phase==='read-history'){
      return {pid:process.pid,session,dispatches,history:await runtime.history(session.id)};
    }
    if(work.phase==='initial'){
      const firstRevision=(await runtime.instructions.view()).revision;
      const started=await runtime.start(session.id,promptA,{idempotencyKey:keyA,
        expectedSettingsRevision:String(firstRevision)});
      const terminal=await started.outcomePromise;
      const receipt=await runtime.modelSwitch.receipt(session.id,started.turn.turnId);
      const secondRevision=(await runtime.modelSwitch.select(firstRevision,'switch-b')).revision;
      return {pid:process.pid,session,dispatches,terminal:terminal.status,receipt,
        firstRevision,secondRevision,history:await runtime.history(session.id)};
    }
    if(!work.firstTurn) throw new Error('FIXTURE_FIRST_RECEIPT_MISSING');
    const recoveredA=await runtime.modelSwitch.receipt(session.id,work.firstTurn);
    if(work.phase==='continue'){
      const beforeDispatches=[...dispatches];
      const beforeHistory=await runtime.history(session.id);
      const duplicate=await runtime.start(session.id,promptA,{idempotencyKey:keyA,
        expectedSettingsRevision:String(work.firstRevision)});
      const duplicateStatus=(await duplicate.outcomePromise).status;
      const retryDispatches=[...dispatches];
      const second=await runtime.start(session.id,promptB,{idempotencyKey:keyB,
        expectedSettingsRevision:String(work.secondRevision)});
      const terminal=await second.outcomePromise;
      const receipt=await runtime.modelSwitch.receipt(session.id,second.turn.turnId);
      return {pid:process.pid,session,dispatches,beforeDispatches,beforeHistory,
        recoveredA,retryDispatches,duplicateStatus,duplicateTurn:duplicate.turn.turnId,
        terminal:terminal.status,receipt,history:await runtime.history(session.id)};
    }
    if(!work.secondTurn) throw new Error('FIXTURE_SECOND_RECEIPT_MISSING');
    const recoveredB=await runtime.modelSwitch.receipt(session.id,work.secondTurn);
    return {pid:process.pid,session,dispatches,recoveredA,recoveredB,history:await runtime.history(session.id)};
  } finally {
    try { await runtime?.close(); }
    finally { vaultKey.fill(0); }
  }
}

process.once('message',async message=>{
  try { process.send?.({ok:true,result:await run(message as Work)}); }
  catch(error) {
    const candidate=error as {code?:unknown;message?:unknown};
    const code=[candidate.code,candidate.message].find(value=>typeof value==='string' && /^[A-Z_]{5,80}$/.test(value));
    process.send?.({ok:false,code:code??'FIXTURE_CHILD_FAILED'});
    process.exitCode=1;
  } finally { process.disconnect?.(); }
});
