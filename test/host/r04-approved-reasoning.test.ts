import assert from 'node:assert/strict';
import test from 'node:test';
import {AGENT_REASONING_SCHEMA} from '@victframework/contracts';
import type {MastraProviderSummaryBinding} from '@victframework/mastra';
import type {AgentTurnRecord} from '@victframework/runtime';
import {createPlanSummaryPort} from '../../src/host/plan-summary-port.ts';
import {createOrderedTurnTrace} from '../../src/host/ordered-turn-trace.ts';
import {drainBrowserReasoning} from '../../src/host/reasoning-browser-bridge.ts';

const scope={actorId:'owner',workspaceId:'workspace',threadId:'thread',turnId:'turn',streamId:'stream'};
const route={provider:'qualified',model:'exact-model',endpoint:'https://fixture.invalid',adapterRevision:'fixture',configurationRevision:'fixture'} as MastraProviderSummaryBinding['route'];
const source=Object.freeze({}) as MastraProviderSummaryBinding['source']; // unused by the synthetic, provider-free test
const create=(observed:(raw:unknown)=>void)=>createPlanSummaryPort({source,route,resolveWorkspaceId:()=>scope.workspaceId,diagnosticKind:'summary',observeReasoning:observed});
const turn=(admission:unknown={providerId:route.provider,modelId:route.model})=>({...scope,admission,status:'completed'}) as unknown as AgentTurnRecord;
const e=(seq:number,kind:string,segmentId:string,extra:Record<string,unknown>={})=>({...scope,schema:AGENT_REASONING_SCHEMA,seq,kind,segmentId,...extra});

test('exact route shows admitted display kind only; foreign/orphan/invalid/private does not reach browser or saved reply',async()=>{
 const trace=createOrderedTurnTrace();trace.begin(scope);
 const observed:unknown[]=[];
 const port=create(raw=>{observed.push(raw);trace.reason(raw as Parameters<typeof trace.reason>[0]);});
 const pub=port.binding.hub.register(scope)!;
 assert.ok(pub);
 const abort=new AbortController();
 assert.equal(await port.subscribe(turn({providerId:route.provider,modelId:'unqualified'}),abort.signal),undefined);
 assert.equal(await port.subscribe({...turn(),actorId:'different'},abort.signal),undefined);
 const connection=await port.subscribe(turn(),abort.signal);assert.ok(connection);
 const live:unknown[]=[];
 const drain=drainBrowserReasoning({...connection,isCurrent:()=>true,write:frame=>{live.push(frame);return true;}});
 assert.equal(pub.publish(e(1,'reasoning.started','wrong-kind',{displayKind:'reasoning'})),false);
 assert.equal(pub.publish(e(1,'reasoning.delta','wrong-kind',{delta:'wrong-kind-canary'})),false);
 assert.equal(pub.publish(e(1,'reasoning.started','approved',{displayKind:'summary',providerRaw:'private-canary'})),false);
 assert.equal(pub.publish(e(1,'reasoning.started','approved',{displayKind:'summary',workspaceId:'other'})),false);
 assert.equal(pub.publish(e(1,'reasoning.started','approved',{displayKind:'summary'})),true);
 assert.equal(pub.publish(e(2,'reasoning.delta','approved',{delta:'Approved exact content'})),true);
 assert.equal(pub.publish(e(3,'reasoning.ended','approved',{outcome:'completed'})),true);
 assert.equal(pub.publish(e(4,'reasoning.delta','approved',{delta:'late-canary'})),false);
 assert.equal(pub.publish(e(4,'reasoning.started','approved',{displayKind:'summary'})),false);
 pub.finish('completed');
 await drain;
 assert.equal(observed.length,3);
 assert.equal(live.length,3);
 assert.match(JSON.stringify(live),/Approved exact content/);
 assert.doesNotMatch(JSON.stringify(live),/actorId|workspaceId|providerRaw|canary/);
 assert.equal(port.takeSettled({...turn(),threadId:'wrong'}),undefined);
 assert.equal(port.takeSettled(turn({providerId:route.provider,modelId:'wrong'})),undefined);
 assert.deepEqual(port.takeSettled(turn()),{displayKind:'summary',text:'Approved exact content'});
 assert.equal(port.takeSettled(turn()),undefined);
 assert.match(JSON.stringify(trace.take(scope,true)),/Approved exact content/);
});

test('interrupted segments, Stop, and abandoned offers are never attached to successful replies',()=>{
 const trace=createOrderedTurnTrace();trace.begin(scope);
 const port=create(raw=>trace.reason(raw as Parameters<typeof trace.reason>[0]));
 const pub=port.binding.hub.register(scope)!;
 assert.ok(pub.publish(e(1,'reasoning.started','partial',{displayKind:'summary'})));
 assert.ok(pub.publish(e(2,'reasoning.delta','partial',{delta:'interrupted-canary'})));
 assert.ok(pub.publish(e(3,'reasoning.ended','partial',{outcome:'interrupted'})));
 assert.equal(pub.publish(e(4,'reasoning.started','partial',{displayKind:'summary'})),false);
 assert.ok(pub.publish(e(4,'reasoning.started','good',{displayKind:'summary'})));
 assert.ok(pub.publish(e(5,'reasoning.delta','good',{delta:'Good approved segment'})));
 assert.ok(pub.publish(e(6,'reasoning.ended','good',{outcome:'completed'})));
 pub.finish('completed');
 const saved=port.takeSettled(turn());
 assert.deepEqual(saved,{displayKind:'summary',text:'Good approved segment'});
 const traceDone=JSON.stringify(trace.take(scope,true));
 assert.match(traceDone,/Good approved segment/);assert.doesNotMatch(traceDone,/interrupted-canary/);
 const nextScope={...scope,turnId:'stopped',streamId:'new'};
 const next=port.binding.hub.register(nextScope)!;
 assert.ok(next.publish({...e(1,'reasoning.started','part',{displayKind:'summary'}),...nextScope}));
 assert.ok(next.publish({...e(2,'reasoning.delta','part',{delta:'stop-canary'}),...nextScope}));
 next.finish('cancelled');
 assert.equal(port.takeSettled({...turn(),...nextScope,status:'cancelled'}),undefined);
});
test('retention authority is checked before finish and before take; revocation cannot resurrect prior approved bytes',()=>{
 for(const change of ['workspace-at-finish','revision-at-finish','revision-after-finish','revision-seen-before-finish'] as const){
   let workspace:string|undefined='workspace',revision='selection:1';
   const port=createPlanSummaryPort({source,route,resolveWorkspaceId:()=>workspace,
     resolveScopeRevision:()=>revision,diagnosticKind:'summary'});
   const pub=port.binding.hub.register(scope)!;
   assert.ok(pub.publish(e(1,'reasoning.started','s',{displayKind:'summary'})));
   assert.ok(pub.publish(e(2,'reasoning.delta','s',{delta:'approved-before-revocation'})));
   assert.ok(pub.publish(e(3,'reasoning.ended','s',{outcome:'completed'})));
   if(change==='workspace-at-finish')workspace='different-workspace';
   if(change==='revision-at-finish')revision='selection:2';
   if(change==='revision-seen-before-finish'){
     revision='selection:2';
     assert.equal(pub.publish(e(4,'reasoning.started','new-segment',{displayKind:'summary'})),false);
     revision='selection:1';
   }
   pub.finish('completed');
   if(change==='revision-after-finish')revision='selection:2';
   else {workspace='workspace';revision='selection:1';}
   assert.equal(port.takeSettled(turn()),undefined,change);
   revision='selection:1';
   assert.equal(port.takeSettled(turn()),undefined,change+' after regain');
 }
});

test('authorized native transient display does not grant retention',async()=>{
 const observed:unknown[]=[];
 const port=createPlanSummaryPort({source,route,resolveWorkspaceId:()=>scope.workspaceId,
   resolveScopeRevision:()=> 'stable',displayKind:'reasoning',observeReasoning:event=>observed.push(event)});
 const pub=port.binding.hub.register(scope)!;
 const connection=await port.subscribe(turn(),new AbortController().signal);assert.ok(connection);
 const frames:unknown[]=[];
 const drain=drainBrowserReasoning({...connection,isCurrent:()=>true,write:frame=>{frames.push(frame);return true;}});
 assert.equal(pub.publish(e(1,'reasoning.started','summary',{displayKind:'summary'})),false);
 assert.ok(pub.publish(e(1,'reasoning.started','native',{displayKind:'reasoning'})));
 assert.ok(pub.publish(e(2,'reasoning.delta','native',{delta:'native-transient-authorized'})));
 assert.ok(pub.publish(e(3,'reasoning.ended','native',{outcome:'completed'})));
 pub.finish('completed');await drain;
 assert.match(JSON.stringify(frames),/native-transient-authorized/);
 assert.deepEqual(observed,[]);
 assert.equal(port.takeSettled(turn()),undefined);
});

test('a foreign actor cannot consume an authorized completed reply and revoked queued display is not written',async()=>{
 let revision='1';
 const options={source,route,resolveWorkspaceId:()=>scope.workspaceId,resolveScopeRevision:()=>revision,diagnosticKind:'summary' as const};
 const port=createPlanSummaryPort(options);
 const pub=port.binding.hub.register(scope)!;
 assert.ok(pub.publish(e(1,'reasoning.started','s',{displayKind:'summary'})));
 assert.ok(pub.publish(e(2,'reasoning.delta','s',{delta:'owner diagnostic'})));
 assert.ok(pub.publish(e(3,'reasoning.ended','s',{outcome:'completed'})));
 pub.finish('completed');
 assert.equal(port.takeSettled({...turn(),actorId:'other'}),undefined);
 assert.deepEqual(port.takeSettled(turn()),{displayKind:'summary',text:'owner diagnostic'});
 const livePort=createPlanSummaryPort(options);
 const writer=livePort.binding.hub.register(scope)!;
 const connection=await livePort.subscribe(turn(),new AbortController().signal);assert.ok(connection);
 assert.ok(writer.publish(e(1,'reasoning.started','s',{displayKind:'summary'})));
 assert.ok(writer.publish(e(2,'reasoning.delta','s',{delta:'already queued'})));
 const pulled=await connection.subscription.events.next();assert.ok(!pulled.done);
 revision='2';
 assert.equal(connection.subscription.mayWrite(pulled.value),false);
 writer.finish('completed');
 assert.equal(livePort.takeSettled(turn()),undefined);
});
