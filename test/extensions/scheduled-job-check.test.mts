import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {createInMemoryStores,createRuntime} from '@victframework/runtime';
import {
  currentNativeScheduleTick,type NativeScheduleDeclaration,type NativeScheduleResult,
} from '@victframework/application';
import {
  createScheduledJobCheckCapability,scheduledJobCheckActionId,scheduledJobCheckBindings,
  scheduledJobCheckCapabilityId,scheduledJobCheckGrant,scheduledJobCheckInput,scheduledJobCheckOutput,
  scheduledJobCheckPermission,scheduledJobCheckScheduleId,scheduledJobCheckWorkflowId,
  type ScheduledJobCheckResult,type ScheduledJobObservation,
} from '../../extensions/scheduled-job-check/capability.ts';
import {ExtensionResolutionError,loadExtensionPackage,resolveExtensionCandidate,type ExtensionKit} from '../../src/extensions/index.ts';
import {compileExtensionComposition} from '../../src/host/extension-composition.ts';
import {openStage02ScheduleJournal} from '../../src/host/stage02-schedule-journal.ts';

const declarationRoot=fileURLToPath(new URL('../../declaration',import.meta.url));
const packageDir=fileURLToPath(new URL('../../extensions/scheduled-job-check',import.meta.url));
const date='2026-12-10T00:30:00.000Z';
const now=new Date('2026-12-10T00:35:05.000Z');
const current='2026-12-10T00:35:00.000Z';
const manifest=loadExtensionPackage(packageDir);

function hash(file:string){
  return 'sha256:'+createHash('sha256').update(readFileSync(join(packageDir,file))).digest('hex');
}
// Derive the positive kit from the active application and renderer pins, not
// the extension manifest under test or the retired Stage 02 overlay.
const {packages:activeLock}=JSON.parse(readFileSync(new URL('../../package-lock.json',import.meta.url),'utf8')) as {
  packages:Record<string,{version:string}>;
};
const activeCompatibility:ExtensionKit={
  extensionApi:'1.0.0',vict:activeLock['node_modules/@victframework/application']!.version,
  renderer:activeLock['node_modules/@victframework/ui-svelte']!.version,
  packageSetDigest:'sha256:'+'3'.repeat(64), // fixture binding; installed bytes are verified by verify:r0-packages
};
function compile(compatibility:ExtensionKit=activeCompatibility){
  const resolved=resolveExtensionCandidate({
    packages:[{snapshot:manifest}],
    compatibility,
    registry:{contributions:scheduledJobCheckBindings(hash('capability.ts')),grants:[scheduledJobCheckGrant]},
    expected:{release:null,occurrence:0},
  });
  return compileExtensionComposition({baseRoot:declarationRoot,modules:resolved.modules,catalog:{
    contracts:[scheduledJobCheckInput,scheduledJobCheckOutput].map(({id,revision})=>({id,revision})),
    capabilities:[{id:scheduledJobCheckCapabilityId,revision:'1'}],
  }});
}
test('exact extension package composes a metadata-only workflow and 08:35 MYT native schedule with no agent delegate',()=>{
  const compiled=compile();
  const candidate=compiled.built.candidate.assembly;
  const [workflow]=candidate.workflows;
  const [schedule]=candidate.triggers;
  assert.equal(candidate.agents.length,2);
  assert.equal(workflow?.id,scheduledJobCheckWorkflowId);
  assert.equal(workflow?.actionId,scheduledJobCheckActionId);
  assert.equal(workflow?.agent,undefined);
  assert.ok(schedule);
  assert.equal(schedule.id,scheduledJobCheckScheduleId);
  assert.equal(schedule.actionId,scheduledJobCheckActionId);
  assert.equal(currentNativeScheduleTick('generation',schedule,now)?.scheduledAt,current);
  assert.equal(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuching',hour:'2-digit',minute:'2-digit'}).format(new Date(current)),'08:35');
  assert.deepEqual(manifest.manifest.grants,[scheduledJobCheckGrant]);
  assert.deepEqual(manifest.manifest.secretSlots,[]);
  assert.ok(compiled.built.sourceEvidence.files.some(file=>file.file===compiled.moduleOrigins[0]?.file));
});

test('retired RC1 application or renderer pins refuse the active Scheduled Job Check package',()=>{
  for(const old of [{vict:'0.4.0-rc.1'},{renderer:'0.4.0-rc.1'}]){
    assert.throws(()=>compile({...activeCompatibility,...old}),
      (error:unknown)=>error instanceof ExtensionResolutionError&&error.code==='EXTENSION_INCOMPATIBLE_KIT');
  }
});

test('real scoped journal distinguishes alerts from quiet states; native retries are absent and output is stable',async t=>{
  const root=mkdtempSync(join(tmpdir(),'tori-job-check-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const path=join(root,'journal.sqlite');
  let journal=openStage02ScheduleJournal(path);
  const scope=(scheduleId:string,workspaceId='workspace.test')=>({workspaceId,appId:'tori.test',scheduleId});
  const schedule=(id:string):NativeScheduleDeclaration=>({
    id,revision:'1',kind:'utc-interval',actionId:id+'.run',intervalSeconds:86400,phaseSeconds:1800,
    windowSeconds:15,permission:'fixture.clock.tick',producer:{id:'fixture.clock',revision:'1'},
  });
  const enabledAt='2026-12-09T04:00:00.000Z';
  const tracked=['timer.missed','timer.paused','timer.unknown','timer.failed','timer.uncertain','timer.refused','timer.completed'];
  const summaries=tracked.map(schedule);
  try{
    for(const id of tracked){
      if(id==='timer.unknown')continue;
      journal.recordPolicy(scope(id),schedule(id),{state:id==='timer.paused'?'paused':'enabled',effectiveAt:enabledAt});
    }
    journal.recordPolicy(scope('timer.other','workspace.other'),schedule('timer.other'),{state:'enabled',effectiveAt:enabledAt});
    for(const id of ['timer.failed','timer.uncertain','timer.refused','timer.completed']){
      const key='ns1_'+createHash('sha256').update(id).digest('hex');
      const declared=schedule(id),actor=scope(id);
      assert.equal(await journal.claimStore(actor).claim({occurrenceKey:key,appId:actor.appId,scheduleId:id,scheduledAt:date}),true);
      const tick=currentNativeScheduleTick('generation',declared,new Date(date))!;
      if(id==='timer.uncertain')continue;
      if(id==='timer.refused'){
        journal.recordOutcome(actor,declared,tick,{ok:false,code:'NATIVE_SCHEDULE_DENIED',occurrenceKey:key});
        continue;
      }
      const receipt={actionId:declared.actionId,generation:'generation',releaseVersion:'release',
        runId:id+'.run-receipt',activationVersion:'activation',effect:'uncertain',
        runStatus:id==='timer.failed'?'not-completed':'completed'} as const;
      const result={ok:true,occurrenceKey:key,
        selection:{generation:'generation',releaseVersion:'release',assemblyVersion:'assembly'},
        result:{ok:true,value:{payload:'PRIVATE_PAYLOAD_CANARY'},receipt},
      } satisfies NativeScheduleResult;
      journal.recordOutcome(actor,declared,tick,result);
    }
    journal.close();journal=openStage02ScheduleJournal(path);
    let reads=0;
    const cap=createScheduledJobCheckCapability({readWorkspaceOccurrences(){
      reads++;
      const rows=summaries.map(declared=>({scheduleId:declared.id,scheduledAt:date,
        observation:journal.inspectOccurrence(scope(declared.id),declared,date,now)}));
      const missed=rows[0]!;
      return [...rows,missed]; // re-observation cannot double the alert.
    }});
    const scoped=compile();
    const graph=scoped.built.candidate.assembly.workflows[0]!.graph;
    const permitted=createRuntime({stores:createInMemoryStores(),authority:{grants:[scheduledJobCheckPermission]}});
    permitted.registerCapability(cap);
    assert.equal((await permitted.activate(graph)).ok,true);
    const first=await permitted.run<ScheduledJobCheckResult>({});
    assert.equal(first.status,'completed');
    assert.ok(first.output);
    assert.equal(first.output.status,'attention');
    assert.equal(first.output.coverage,'partial');
    assert.deepEqual(first.output.issues.map(({scheduleId,kind})=>[scheduleId,kind]),[
      ['timer.failed','not-completed'],['timer.missed','missed'],['timer.refused','not-dispatched'],['timer.uncertain','claimed-uncertain'],
    ]);
    assert.ok(first.output.issues.some(issue=>issue.kind==='not-completed'&&issue.runId==='timer.failed.run-receipt'));
    assert.doesNotMatch(JSON.stringify(first.output),/PRIVATE_PAYLOAD_CANARY|workspace.other|timer.other|timer.paused|timer.completed/);
    const second=await permitted.run<ScheduledJobCheckResult>({});
    assert.deepEqual(second.output,first.output);
    assert.equal(reads,2);

    const denied=createRuntime({stores:createInMemoryStores(),authority:{grants:[]}});
    denied.registerCapability(cap);
    const activated=await denied.activate(graph);
    if(activated.ok)assert.notEqual((await denied.run({})).status,'completed');
    assert.equal(reads,2);
    assert.notEqual((await permitted.run({workspaceId:'workspace.other'})).status,'completed');
    assert.equal(reads,2);
  }finally{journal.close();}
});

test('manual and native inputs are closed; quiet does not turn unknown evidence into a failed or successful job',async()=>{
  const tuple={occurrenceKey:'ns1_'+'a'.repeat(64),scheduledAt:current,scheduleId:scheduledJobCheckScheduleId,scheduleRevision:'1'};
  assert.equal(scheduledJobCheckInput.parse(tuple).ok,true);
  assert.equal(scheduledJobCheckInput.parse({}).ok,true);
  assert.equal(scheduledJobCheckInput.parse({...tuple,scheduleId:'timer.other'}).ok,false);
  assert.equal(scheduledJobCheckInput.parse({workspaceId:'workspace.other'}).ok,false);
  assert.equal(scheduledJobCheckInput.parse({...tuple,jobIds:['timer.other']}).ok,false);
  assert.equal(scheduledJobCheckInput.parse({scheduledAt:'2026-12-10T00:35:01.000Z'}).ok,false);
  assert.equal(scheduledJobCheckOutput.parse({status:'attention',coverage:'partial',issues:[]}).ok,false);
  const rows:ScheduledJobObservation[]=[
    {scheduleId:'timer.pending',scheduledAt:date,observation:{state:'window-open'}},
    {scheduleId:'timer.paused',scheduledAt:date,observation:{state:'paused'}},
    {scheduleId:'timer.unknown',scheduledAt:date,observation:{state:'policy-unknown'}},
    {scheduleId:scheduledJobCheckScheduleId,scheduledAt:current,observation:{state:'claimed-uncertain',occurrenceKey:'ns1_'+'b'.repeat(64)}},
  ];
  const cap=createScheduledJobCheckCapability({readWorkspaceOccurrences:()=>rows});
  const runtime=createRuntime({stores:createInMemoryStores(),authority:{grants:[scheduledJobCheckPermission]}});
  runtime.registerCapability(cap);
  assert.equal((await runtime.activate(compile().built.candidate.assembly.workflows[0]!.graph)).ok,true);
  const run=await runtime.run<ScheduledJobCheckResult>(tuple);
  assert.equal(run.status,'completed');
  assert.deepEqual(run.output,{status:'quiet',coverage:'partial',issues:[]});
});
