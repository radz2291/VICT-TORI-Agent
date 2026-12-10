import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { currentNativeScheduleTick, type NativeScheduleDeclaration, type NativeScheduleResult } from '@victframework/application';
import { openStage02ScheduleJournal } from '../../src/host/stage02-schedule-journal.ts';

const scope = { workspaceId:'workspace.main', appId:'tori.stage02', scheduleId:'daily-brief.tick' };
const otherScope = { ...scope,workspaceId:'workspace.unrelated' };
const date = '2026-12-10T00:30:00.000Z';
const later = new Date('2026-12-10T00:40:00.000Z');
const schedule: NativeScheduleDeclaration = {
  id:scope.scheduleId,revision:'1',actionId:'daily-brief.run',kind:'utc-interval',
  producer:{id:'tori.internal-clock',revision:'1'},permission:'daily-brief.tick',intervalSeconds:86400,
  phaseSeconds:1800,windowSeconds:20,
};
const tick = currentNativeScheduleTick('gen:1',schedule,new Date(date))!;
const claim = {
  appId:scope.appId,scheduleId:scope.scheduleId,scheduledAt:date,
  occurrenceKey:'ns1_'+createHash('sha256').update(JSON.stringify([scope.appId,scope.scheduleId,date])).digest('hex'),
};
const running = <T,>(fn: (path: string) => Promise<T>) => {
  const dir = mkdtempSync(join(tmpdir(),'tori-stage02-journal-'));
  return fn(join(dir,'journal.db')).finally(() => rmSync(dir,{recursive:true,force:true}));
};

test('distinguishes explicitly paused, expected missed, unknown and open occurrences after reopen', () => running(async (path)=>{
  let journal = openStage02ScheduleJournal(path);
  try {
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,later),{state:'policy-unknown'});
    journal.recordPolicy(scope,schedule,{state:'enabled',effectiveAt:'2026-12-09T04:00:00.000Z'});
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,new Date('2026-12-10T00:29:59.000Z')),{state:'upcoming'});
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,new Date('2026-12-10T00:30:19.999Z')),{state:'window-open'});
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,new Date('2026-12-10T00:30:20.000Z')),{state:'missed'});
    journal.recordPolicy(scope,schedule,{state:'paused',effectiveAt:'2026-12-10T02:00:00.001Z'});
    journal.recordPolicy(scope,schedule,{state:'paused',effectiveAt:'2026-12-10T02:00:00.001Z'});
    assert.throws(() => journal.recordPolicy(scope,schedule,{state:'enabled',effectiveAt:'2026-12-10T02:00:00.001Z'}),
      /TORI_SCHEDULE_EVIDENCE_INVALID/);
    journal.close(); journal = openStage02ScheduleJournal(path);
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,later),{state:'missed'});
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,'2026-12-11T00:30:00.000Z',new Date('2026-12-11T01:00:00.000Z')),
      {state:'paused'});
    assert.deepEqual(journal.inspectOccurrence(otherScope,schedule,date,later),{state:'policy-unknown'});
    assert.equal(journal.policyAt(scope, schedule, date),'enabled');
    assert.equal(journal.policyAt(scope, {...schedule,revision:'2'}, date),'unknown');
    assert.deepEqual(journal.inspectOccurrence(scope,{...schedule,windowSeconds:21},date,later),{state:'policy-unknown'});
    assert.throws(() => journal.inspectOccurrence(scope,schedule,'2026-12-10T00:30:01.000Z',later),
      /TORI_SCHEDULE_EVIDENCE_INVALID/);
  } finally { journal.close(); }
}));

test('a durable claim with no receipt remains uncertain; scope and replay cannot erase evidence', () => running(async (path)=>{
  let journal = openStage02ScheduleJournal(path);
  try {
    journal.recordPolicy(scope,schedule,{state:'enabled',effectiveAt:'2026-12-09T04:00:00.000Z'});
    const concurrent = openStage02ScheduleJournal(path);
    try {
      const result = await Promise.all([journal.claimStore(scope).claim(claim),concurrent.claimStore(scope).claim(claim)]);
      assert.deepEqual(result,[true,false]);
    } finally { concurrent.close(); }
    journal.close(); journal = openStage02ScheduleJournal(path);
    const uncertain = {state:'claimed-uncertain',occurrenceKey:claim.occurrenceKey};
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,later),uncertain);
    await assert.rejects(journal.claimStore(otherScope).claim(claim),/TORI_SCHEDULE_EVIDENCE_INVALID/);
    assert.equal(await journal.claimStore(scope).claim(claim),false);
    journal.recordOutcome(scope,schedule,tick,{ok:false,code:'NATIVE_SCHEDULE_REPLAY',occurrenceKey:claim.occurrenceKey});
    journal.recordOutcome(scope,schedule,tick,{ok:false,code:'NATIVE_SCHEDULE_DISPATCH',occurrenceKey:claim.occurrenceKey});
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,later),uncertain);
    journal.recordOutcome(scope,schedule,tick,{ok:false,code:'NATIVE_SCHEDULE_DENIED',occurrenceKey:claim.occurrenceKey});
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,later),{
      state:'not-dispatched',code:'NATIVE_SCHEDULE_DENIED',occurrenceKey:claim.occurrenceKey,
    });
    assert.deepEqual(journal.inspectOccurrence(otherScope,schedule,date,later),{state:'policy-unknown'});
  } finally { journal.close(); }
}));

test('only exact VICT callback metadata settles; result payload and arbitrary failure cannot leak into journal', () => running(async (path)=>{
  let journal = openStage02ScheduleJournal(path);
  try {
    await journal.claimStore(scope).claim(claim);
    const receipt = {
      actionId:schedule.actionId,generation:tick.generation,releaseVersion:'release:1',runId:'run:1',
      activationVersion:'activation:1',effect:'uncertain',runStatus:'completed',
    } as const;
    const outcome = {
      ok:true,occurrenceKey:claim.occurrenceKey,
      selection:{generation:tick.generation,releaseVersion:receipt.releaseVersion,assemblyVersion:'assembly:1'},
      result:{ok:true, value:{secret:'not journalled'}, receipt},
    } satisfies NativeScheduleResult;
    assert.throws(() => journal.recordOutcome(scope,schedule,tick,{
      ...outcome,result:{...outcome.result,receipt:{...receipt,actionId:'wrong.action'}},
    }),/TORI_SCHEDULE_EVIDENCE_INVALID/);
    journal.recordOutcome(scope,schedule,tick,outcome);
    journal.recordOutcome(scope,schedule,tick,outcome);
    journal.close(); journal = openStage02ScheduleJournal(path);
    const { runStatus: _status, ...sanitized } = receipt;
    assert.deepEqual(journal.inspectOccurrence(scope,schedule,date,later),{
      occurrenceKey:claim.occurrenceKey,state:'completed',receipt:sanitized,
    });
    assert.throws(() => journal.recordOutcome(scope,schedule,tick,{
      ok:false,code:'NATIVE_SCHEDULE_DENIED',occurrenceKey:claim.occurrenceKey,
    }),/TORI_SCHEDULE_EVIDENCE_INVALID/);
  } finally { journal.close(); }
}));
