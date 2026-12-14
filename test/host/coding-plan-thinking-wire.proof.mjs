import assert from 'node:assert/strict';
import {Agent} from '@mastra/core/agent';
import {Mastra} from '@mastra/core/mastra';
import {createTool} from '@mastra/core/tools';
import {z} from 'zod';
import {getMastraZaiCodingPlanReasoning,prepareMastraRouterModelFactory,MASTRA_ADAPTER_REVISION} from '@victframework/mastra';
import {openMastraProviderSummary} from '../../node_modules/@victframework/mastra/dist/provider-summary.js';

const provider='zai-coding-plan', modelId='glm-5.3-flash';
const credentialName='THINKING_WIRE_FIXTURE', fixtureKey='fictional-upstream-probe';
const pin={id:'thinking-wire-probe',revision:'1',provider,routerModel:provider+'/'+modelId,providerCredentialVar:credentialName};
const first=['First fictional premise. ','Second fictional premise.'];
const afterTool=['First fictional continuation. ','Second fictional continuation.'];
const prompt=[{role:'user',content:[{type:'text',text:'Return a fictional count.'}]}];
const encoder=new TextEncoder();
// The only route this fixture accepts is intercepted below. It refuses every
// other destination and only accepts its own synthetic authorization value.
const realFetch=globalThis.fetch;
let mode='plain-with-tools';
let effectCalls=0;
let streamIndex=0;
const requests=[];
const invokeName='fixture_count';
globalThis.fetch=async (resource,init)=>{
  const request=new Request(resource,init);
  assert.equal(request.url,'https://api.z.ai/api/coding/paas/v4/chat/completions');
  assert.ok(request.headers.get('authorization')==='Bearer '+fixtureKey);
  const body=await request.json();
  assert.equal(body.model,modelId);
  assert.equal(body.stream,true);
  const previous=body.messages.findLast(message=>message.role==='assistant'&&message.tool_calls?.length);
  const toolResult=body.messages.findLast(message=>message.role==='tool');
  const ordinal=++streamIndex;
  const preserved=previous?.reasoning_content===first.join('');
  requests.push({case:mode,ordinal,tools:body.tools?.length??0,toolResultPresent:!!toolResult,
    priorAssistantCallPresent:!!previous,priorReasoningField:typeof previous?.reasoning_content==='string',
    exactPriorReasoning:preserved,privateReasoningAnywhere:JSON.stringify(body.messages).includes(first[0])});
  const base={id:'fictional-'+mode+'-'+ordinal,object:'chat.completion.chunk',created:1,model:modelId};
  const chunk=(delta,finish_reason=null)=>({...base,choices:[{index:0,delta,finish_reason}]});
  let frames;
  if(mode==='tool-used'&&ordinal===1){
    const name=body.tools?.[0]?.function.name;
    assert.ok(name);
    frames=[chunk({role:'assistant',reasoning_content:first[0]}),chunk({reasoning_content:first[1]}),
      chunk({content:'Fictional result is four.'}),
      chunk({tool_calls:[{index:0,id:'call_fictional',type:'function',function:{name,arguments:'{}'}}]}),
      chunk({},'tool_calls')];
  }else if(mode==='tool-used'){
    assert.equal(ordinal,2);
    assert.ok(toolResult);
    frames=[chunk({role:'assistant',reasoning_content:afterTool[0]}),chunk({reasoning_content:afterTool[1]}),
      chunk({content:'Fictional result is four.'}),chunk({},'stop')];
  }else{
    assert.equal(ordinal,1);
    frames=[chunk({role:'assistant',reasoning_content:first[0]}),chunk({reasoning_content:first[1]}),
      chunk({content:'Fictional result is four.'}),chunk({},'stop')];
  }
  return new Response(encoder.encode(frames.map(frame=>'data: '+JSON.stringify(frame)+'\n\n').join('')+'data: [DONE]\n\n'),
    {headers:{'content-type':'text/event-stream'}});
};
async function model(){
  const bind=await prepareMastraRouterModelFactory({pin,
    connection:{providerId:provider,credentialReference:credentialName,enabled:true,allowedModels:[modelId]},
    credentials:{async get(name){return name===credentialName?fixtureKey:undefined;}}});
  return bind(pin);
}
function sideband(){
  const source=getMastraZaiCodingPlanReasoning();
  assert.ok(source);
  assert.equal(source.route.configurationRevision,'zai-coding-plan-glm53flash-native-v2@2');
  const events=[];
  const opened=openMastraProviderSummary({binding:{...source,
    resolveWorkspaceId:()=> 'fixture-workspace',hub:{register(){return {publish(event){events.push(event);return true;},finish(){}};}} },
    signal:new AbortController().signal,scope:{actorId:'fixture-owner',streamId:'fixture-stream',turnId:'fixture-turn',threadId:'fixture-thread'},
    providerId:provider,modelId,adapterRevision:MASTRA_ADAPTER_REVISION});
  assert.ok(opened);
  return {opened,events};
}
async function agentStream(kind){
  mode=kind;
  streamIndex=0;
  // This probe measures provider transport. The full VICT admission and
  // approval path has its own installed Tori lifecycle proof.
  const tool=createTool({id:invokeName,description:'Return the fixed fictional count.',inputSchema:z.object({}),
    outputSchema:z.object({count:z.number()}),async execute(){effectCalls++;return {count:4};}});
  const agent=new Agent({id:'thinking-wire-'+kind,name:'Thinking wire fixture',instructions:'Return a short fictional count.',
    model:await model(),tools:{[invokeName]:tool}});
  void new Mastra({agents:{fixture:agent},logger:false});
  const output=await agent.stream('Give one short fictional reply.',{maxSteps:2,modelSettings:{maxRetries:0},abortSignal:AbortSignal.timeout(25000)});
  const kinds=[];
  const deltas=[];
  for await(const chunk of output.fullStream){
    if(chunk.type==='reasoning-delta'){deltas.push(chunk.payload?.text??chunk.payload?.delta??chunk.text??chunk.delta);}
    kinds.push(chunk.type);
  }
  assert.ok((await output.text).endsWith('Fictional result is four.'));
  assert.ok(kinds.includes('finish'));
  return {kinds,deltas};
}
try{
  const ordinary=await agentStream('plain-with-tools');
  assert.equal(effectCalls,0);
  const toolUsed=await agentStream('tool-used');
  assert.equal(effectCalls,1);
  assert.deepEqual(ordinary.deltas,first);
  assert.deepEqual(toolUsed.deltas,[...first,...afterTool]);
  const callIndex=toolUsed.kinds.indexOf('tool-call');
  assert.ok(callIndex>0);
  const toolResultIndex=toolUsed.kinds.indexOf('tool-result');
  assert.ok(toolResultIndex>callIndex);
  assert.equal(toolUsed.kinds.slice(toolResultIndex+1).filter(kind=>kind==='reasoning-delta').length,afterTool.length);
  const ordinaryText=ordinary.kinds.indexOf('text-delta');
  const toolText=toolUsed.kinds.indexOf('text-delta');
  assert.ok(ordinaryText>0&&toolText>0&&toolText<callIndex);
  assert.deepEqual(ordinary.kinds.slice(0,ordinaryText+1),toolUsed.kinds.slice(0,toolText+1));
  const followUp=requests.find(row=>row.case==='tool-used'&&row.ordinal===2);
  assert.ok(followUp?.toolResultPresent&&followUp.priorAssistantCallPresent&&followUp.exactPriorReasoning);

  const active=sideband();
  try {
    const displayed=await active.opened.run(()=>agentStream('tool-used'));
    assert.deepEqual(displayed.deltas,toolUsed.deltas);
    assert.deepEqual(displayed.kinds,toolUsed.kinds);
  } finally {
    active.opened.finish('completed');
  }
  assert.equal(effectCalls,2);
  const displayedDeltas=active.events.filter(event=>event.kind==='reasoning.delta');
  assert.deepEqual(displayedDeltas.map(event=>event.delta),[...first,...afterTool]);
  assert.notEqual(displayedDeltas[0].segmentId,displayedDeltas.at(-1).segmentId);
  const usedRequests=requests.filter(row=>row.case==='tool-used');
  assert.deepEqual(usedRequests.slice(0,2),usedRequests.slice(2));

  mode='native-chat-only';
  streamIndex=0;
  const allowed=sideband();
  const toolFree=await model();
  const parts=[];
  await allowed.opened.run(async()=>{
    const response=await toolFree.doStream({prompt});
    for await(const part of response.stream)parts.push(part.type);
  });
  allowed.opened.finish('completed');
  assert.equal(allowed.events.filter(event=>event.kind==='reasoning.delta').length,2);
  assert.ok(!parts.some(kind=>kind.startsWith('reasoning')||kind==='raw'));
  console.log(JSON.stringify({sameNormalizedPrefixThroughText:true,toolCallAfterText:true,toolCalls:effectCalls,toolEnabledDisplay:true,
    nativeReasoningDeltasAfterToolResult:afterTool.length,nativeChatOnlyDisplayDeltas:2,chatOnlySdkReasoningOrRawForwarded:false,requests}));
}finally{globalThis.fetch=realFetch;}
