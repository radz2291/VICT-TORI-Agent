import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { currentNativeScheduleTick } from '@victframework/application';
import type { CapabilityContext } from '@victframework/sdk';
import { createInMemoryStores, createRuntime } from '@victframework/runtime';
import { compileExtensionComposition } from '../../../src/host/extension-composition.ts';
import { ExtensionResolutionError, loadExtensionPackage, resolveExtensionCandidate, type ExtensionKit } from '../../../src/extensions/index.ts';
import {
  createDailyBriefCapability, DAILY_BRIEF as d, dailyBriefChatTool, dailyBriefInput, dailyBriefOutput,
  type DailyBriefActivity, type DailyBriefAuthorizedScope, type DailyBriefModelRequest, type DailyBriefRequest,
} from '../daily-brief.ts';

const time = '2026-12-10T00:30:00.000Z';
const since = '2026-12-09T00:30:00.000Z';
const received = { occurrenceKey: 'ns1_' + 'c'.repeat(64), scheduleId: d.scheduleId, scheduleRevision: d.revision, scheduledAt: time };
const workspaceId = 'fixture-workspace';
const activity: DailyBriefActivity = {
  workspaceId, kind: 'task', label: 'Generated test task', status: 'waiting', occurredAt: '2026-12-09T19:00:00.000Z',
};
const invocation: CapabilityContext = {
  runId:'fixture-native-run', graphId:d.workflowId, graphVersion:'fixture-graph', capabilitySetVersion:'fixture-capabilities',
  activationVersion:'fixture-activation', nodeId:'summarize', capabilityId:d.capabilityId, mode:'normal', step:1, invokedVia:'real',
};
const snapshotDir = fileURLToPath(new URL('../', import.meta.url));
const {packages:activeLock}=JSON.parse(readFileSync(new URL('../../../package-lock.json',import.meta.url),'utf8')) as {
  packages:Record<string,{version:string}>;
};
const activeCompatibility:ExtensionKit={
  extensionApi:'1.0.0',vict:activeLock['node_modules/@victframework/application']!.version,
  renderer:activeLock['node_modules/@victframework/ui-svelte']!.version,
  packageSetDigest:'sha256:'+'d'.repeat(64), // Fixture binding; verify:r0-packages checks the installed bytes.
};

function resolveDailyBrief(compatibility:ExtensionKit=activeCompatibility) {
  const snapshot=loadExtensionPackage(snapshotDir);
  const implementationDigest='sha256:'+createHash('sha256')
    .update(readFileSync(new URL('../daily-brief.ts',import.meta.url))).digest('hex');
  return resolveExtensionCandidate({
    packages:[{snapshot}],
    registry:{grants:[d.activityGrant],contributions:[{
      extensionId:d.id,id:d.capabilityId,revision:d.revision,kind:'capability',
      contract:d.inputId+'@'+d.revision,implementation:d.implementation,implementationDigest,effect:'read',scope:'workspace',
    }]},
    compatibility,
    expected:{release:null,occurrence:0},
  });
}

function fixture(
  { overrides = {}, signals = true }: { overrides?: Partial<DailyBriefAuthorizedScope>; signals?: boolean } = {},
) {
  const events: string[] = [];
  const modelCalls: DailyBriefModelRequest[] = [];
  const scope: DailyBriefAuthorizedScope = {
    workspaceId,
    now() {events.push('clock');return new Date(time);},
    assertCurrent() {events.push('scope');return signals;},
    async readActivity(window) {events.push('read');assert.deepEqual(window,{since,through:time});return [activity];},
    async summarize(model) {events.push('model');modelCalls.push(model);return {text:'**Waiting:** Generated test task.'};},
    ...overrides,
  };
  const capability = createDailyBriefCapability({
    openAuthorizedScope(binding) {
      events.push('open');
      assert.equal(binding.runId, invocation.runId);
      return scope;
    },
  });
  return {events,modelCalls,capability};
}

test('the exact VICT package compiles and retains source origin, sharing one action at 08:30 MYT',async()=>{
  const resolver=loadExtensionPackage(snapshotDir);
  const declared=resolver.manifest.contributions[0]!;
  assert.deepEqual(resolver.manifest.grants,[d.activityGrant]);
  assert.deepEqual(resolver.manifest.secretSlots,[]);
  const candidate=resolveDailyBrief();
  assert.equal(declared.implementation,d.implementation);
  assert.equal(candidate.config[d.id]?.localTime,'08:30');
  assert.equal(candidate.config[d.id]?.timeZone,'Asia/Kuching');
  const composition=compileExtensionComposition({
    baseRoot:fileURLToPath(new URL('../../../declaration/', import.meta.url)),
    modules:candidate.modules,catalog:{
      contracts:[dailyBriefInput,dailyBriefOutput].map(({id,revision})=>({id,revision})),
      capabilities:[{id:d.capabilityId,revision:d.revision}],
    },
  });
  const {assembly}=composition.built.candidate;
  assert.deepEqual(assembly.agents.map(a=>a.id),['tori','tori.reviewer']);
  assert.equal(assembly.workflows[0]?.id,d.workflowId);
  assert.equal(assembly.workflows[0]?.actionId,d.actionId);
  assert.deepEqual(assembly.workflows[0]?.agent,d.profile);
  const schedule=assembly.triggers[0]!;
  assert.equal(schedule.id,d.scheduleId);
  assert.equal(schedule.actionId,d.actionId);
  assert.deepEqual(schedule.producer,d.producer);
  const tick=currentNativeScheduleTick('fixture-generation',schedule,new Date(time));
  assert.equal(tick?.scheduledAt,time);
  assert.equal(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuching',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    .format(new Date(tick!.scheduledAt)),'08:30');
  assert.equal(composition.readSource(composition.moduleOrigins[0]!.file),candidate.modules[0]?.source);
  const graph=assembly.workflows[0]!.graph;
  for(const allowed of [false,true]){
    const f=fixture();
    const runtime=createRuntime({
      stores:createInMemoryStores(),authority:{grants:allowed?[d.executePermission]:[]},
      ids:{runId:()=>invocation.runId},
    });
    runtime.registerCapability(f.capability);
    const activation=await runtime.activate(graph);
    assert.equal(activation.ok,true);
    const run=await runtime.run({});
    assert.equal(run.graphId,d.workflowId);
    assert.equal((await runtime.getRun(run.runId))?.status,run.status);
    if(allowed){
      assert.equal(run.status,'completed');
      assert.equal(dailyBriefOutput.parse(run.output).ok,true);
      assert.equal(f.modelCalls.length,1);
    }else{
      assert.equal(run.status,'failed');
      assert.deepEqual(f.events,[]);
    }
  }

});

test('retired RC1 application or renderer pins refuse the active Daily Brief package',()=>{
  for(const old of [{vict:'0.4.0-rc.1'},{renderer:'0.4.0-rc.1'}]){
    assert.throws(()=>resolveDailyBrief({...activeCompatibility,...old}),
      (error:unknown)=>error instanceof ExtensionResolutionError&&error.code==='EXTENSION_INCOMPATIBLE_KIT');
  }
});

test('manual and native schedule requests yield identical granted content with distinct recorded timing',async()=>{
  for(const request of [{},received]){
    const f=fixture();
    const outcome=await f.capability.invoke(request,invocation);
    assert.equal(dailyBriefOutput.parse(outcome).ok,true);
    assert.deepEqual(outcome,{
      since,through:time,status:'ready',brief:'**Waiting:** Generated test task.',activityCount:1,
      ...('scheduledAt' in request?{scheduledAt:time}:{}),
    });
    assert.deepEqual(f.events,['open','scope',...('scheduledAt' in request?[]:['clock']),'read','scope','model','scope']);
    assert.deepEqual(f.modelCalls[0]?.profile,d.profile);
    assert.deepEqual(f.modelCalls[0]?.activity,[{
      kind:'task',label:'Generated test task',status:'waiting',occurredAt:activity.occurredAt,
    }]);
    assert.equal(JSON.stringify(f.modelCalls).includes(workspaceId),false);
  }
  assert.equal(dailyBriefChatTool.inputSchema.additionalProperties,false);
  assert.deepEqual(dailyBriefChatTool.inputSchema.properties,{});
});

test('rejects malformed or user-supplied scope fields before any host access',async()=>{
  const f=fixture();
  for(const input of [null,[],{workspaceId:'wrong'}, {actorId:'owner'}, {scheduledAt:time}, {...received,scheduleId:'wrong'},
    {...received,scheduledAt:'2026-12-10T00:31Z'}, {...received,occurrenceKey:'invented'}]){
    assert.equal(dailyBriefInput.parse(input).ok,false);
    await assert.rejects(async () => f.capability.invoke(input as DailyBriefRequest,invocation),{message:'DAILY_BRIEF_INVALID_REQUEST'});
  }
  assert.equal(f.events.length,0);
});

test('denies missing/stale grants and cannot summarize off-tenant or out-of-window rows',async()=>{
  const denied=fixture({signals:false});
  await assert.rejects(async () => denied.capability.invoke({},invocation),{message:'DAILY_BRIEF_DENIED'});
  assert.deepEqual(denied.events,['open','scope']);
  for(const changed of [
    {...activity,workspaceId:'other-workspace'},
    {...activity,occurredAt:'2026-12-10T00:30:00.001Z'},
    {...activity,occurredAt:since},
    {...activity,secret:'should-not-pass'},
  ]){
    const f=fixture({overrides:{async readActivity(){return [changed];}}});
    await assert.rejects(async () => f.capability.invoke({},invocation),{message:'DAILY_BRIEF_ACTIVITY_CONTRACT'});
    assert.equal(f.modelCalls.length,0);
  }

  let current=true;
  const revoked=fixture({overrides:{
    assertCurrent:()=>current,
    async readActivity(){current=false;return [activity];},
  }});
  await assert.rejects(async () => revoked.capability.invoke({},invocation),{message:'DAILY_BRIEF_DENIED'});
  assert.equal(revoked.modelCalls.length,0);
});

test('empty data avoids the model; model failures and stopped reads do not produce fake briefs',async()=>{
  const empty=fixture({overrides:{async readActivity(){return [];}}});
  assert.equal((await empty.capability.invoke({},invocation)).status,'no-activity');
  assert.equal(empty.modelCalls.length,0);
  const f=fixture({overrides:{async summarize(){throw Error('SOURCE_DETAIL_MUST_NOT_SURFACE');}}});
  await assert.rejects(async () => f.capability.invoke({},invocation),{message:'DAILY_BRIEF_MODEL_UNAVAILABLE'});
  const controller=new AbortController();
  const stopped=fixture({overrides:{
    async readActivity(_window,signal){assert.equal(signal,controller.signal);controller.abort();return [activity];},
  }});
  await assert.rejects(async () => stopped.capability.invoke({}, {...invocation,abortSignal:controller.signal}), {message:'DAILY_BRIEF_STOPPED'});
  assert.equal(stopped.modelCalls.length,0);
});
