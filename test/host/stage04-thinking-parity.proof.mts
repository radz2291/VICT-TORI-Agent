import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {sceneReviewExtension} from '../../extensions/scene-review/server/extension.ts';
import {parseBrowserReasoning} from '../../src/browser/reasoning-view.ts';
import {traceEvents} from '../../src/browser/turn-trace-view.ts';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview} from '../../src/host/dedicated-branch-tree-launcher.ts';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {stage03DevelopmentGlm as codingPlan} from '../../src/host/stage03-development-provider.ts';
import {createIntegratedStage04Review} from '../../src/stage04/builder/review.ts';
import {readWindowsWorkerPolicy} from '../../src/stage04/worker/windows-helper/policy.mjs';

const [scenario,assets,worker]=process.argv.slice(2);
assert.ok((scenario==='coding-plan'&&worker||scenario==='chatgpt')&&assets,
  'Pass coding-plan <browser-build> <Windows worker> or chatgpt <browser-build>.');
const nativeThinking=scenario==='coding-plan';
const assetsDir=resolve(assets);
const model=nativeThinking?codingPlan.modelId:'gpt-6.2-sol';
const provider=nativeThinking?codingPlan.providerId:'openai-chatgpt-plan';
const syntheticCredential='synthetic-thinking-transport-fixture';
const opaque='opaque-fictional-canary';
const ordinaryPrompt='Give one short reply for this fictional rehearsal.';
const reply='The fictional answer.';
const workspace='/api/workspace', settings='/api/environment/connections', access='/api/environment/chat-access';
const codingDeltas=['A fictional first premise. ', 'A fictional second premise.'];
const starts=['Fictional first ', 'Fictional second ', 'Fictional third ', 'Fictional fourth '];
const tails=['premise.', 'premise.', 'premise.', 'premise.'];
const summaryParts=starts.map((first,index)=>first+tails[index]);
const summaryDeltas=[starts[0],starts[1],tails[0],tails[1],starts[2],tails[2],starts[3],tails[3]];
const expectedDeltas=nativeThinking?codingDeltas:summaryDeltas;
const expectedText=nativeThinking?codingDeltas.join(''):summaryParts.join('\n\n');
const displayKind=nativeThinking?'reasoning':'summary';
const marks=[...codingDeltas,...summaryParts,opaque];
const effectToolNames=['tori_builder_prepare','tori_scene-review_card_offer'];
const skillToolNames=['search_skills','load_skill'];
const localFetch=globalThis.fetch;
let expectedWire:{toolNames:readonly string[];hasPreviousReply:boolean}|undefined;
const providerRequests:{toolNames:string[];responseDigest:string;retainedPublicHistory:boolean}[]=[];

function codingPlanFrames(){
  const base={id:'thinking-test',created:1,model,object:'chat.completion.chunk'};
  const chunk=(delta:Record<string,unknown>,finish_reason:string|null=null)=>({...base,
    choices:[{index:0,delta,finish_reason}]});
  return [chunk({role:'assistant',reasoning_content:codingDeltas[0]}),
    chunk({reasoning_content:codingDeltas[1]}),chunk({content:reply}),chunk({},'stop')];
}

function chatGptFrames(){
  const item_id='rs_fictional';
  const output_index=0;
  let sequence=0;
  const part=(summary_index:number,kind:'added'|'done')=>({type:'response.reasoning_summary_part.'+kind,
    item_id,output_index,summary_index,sequence_number:++sequence,part:{type:'summary_text',text:''}});
  const chunk=(summary_index:number,delta:string)=>({type:'response.reasoning_summary_text.delta',item_id,output_index,
    summary_index,sequence_number:++sequence,delta});
  const message={type:'message',id:'msg_fictional',phase:'final_answer'};
  return [
    {type:'response.created',response:{id:'r_fictional',created_at:1,model}},
    {type:'response.output_item.added',output_index,item:{type:'reasoning',id:item_id,encrypted_content:opaque}},
    part(0,'added'),chunk(0,starts[0]),part(1,'added'),chunk(1,starts[1]),
    chunk(0,tails[0]),part(0,'done'),chunk(1,tails[1]),part(1,'done'),
    part(2,'added'),chunk(2,starts[2]),chunk(2,tails[2]),part(2,'done'),
    part(3,'added'),chunk(3,starts[3]),chunk(3,tails[3]),part(3,'done'),
    {type:'response.output_item.done',output_index,item:{type:'reasoning',id:item_id,encrypted_content:opaque}},
    {type:'response.output_item.added',output_index:1,item:message},
    {type:'response.output_text.delta',item_id:message.id,delta:reply},
    {type:'response.output_item.done',output_index:1,item:message},
    {type:'response.completed',response:{usage:{input_tokens:1,output_tokens:4,output_tokens_details:{reasoning_tokens:2}}}},
  ];
}

// Every provider call is intercepted, and no configured account or workspace is used.
globalThis.fetch=async(input,init)=>{
  const request=new Request(input,init);
  const endpoint=nativeThinking?'https://api.z.ai/api/coding/paas/v4/chat/completions':'https://api.openai.com/v1/responses';
  assert.equal(request.url,endpoint);
  assert.ok(request.headers.get('authorization')==='Bearer '+syntheticCredential,'Only the synthetic fixture may run');
  const body=await request.json();
  assert.equal(body.model,model);
  assert.equal(body.stream,true);
  assert.ok(expectedWire,'Unexpected second provider request within this fixture turn');
  const tools=body.tools??[];
  const toolNames=tools.map((tool:{type:string;function?:{name:string}})=>{
    assert.equal(tool.type,'function');
    assert.ok(tool.function?.name);
    return tool.function.name;
  }).sort();
  assert.deepEqual(toolNames,[...expectedWire.toolNames].sort());
  const context=JSON.stringify(body.messages??body.input);
  const retainedPublicHistory=context.includes(reply);
  assert.equal(retainedPublicHistory,expectedWire.hasPreviousReply);
  assert.ok(marks.every(mark=>!context.includes(mark)));
  expectedWire=undefined;
  if(!nativeThinking){
    assert.equal(body.store,false);
    assert.equal(body.reasoning?.summary,'auto');
  }
  const frames=(nativeThinking?codingPlanFrames():chatGptFrames()).map(value=>'data: '+JSON.stringify(value)+'\n\n');
  if(nativeThinking)frames.push('data: [DONE]\n\n');
  providerRequests.push({toolNames,retainedPublicHistory,responseDigest:createHash('sha256').update(frames.join('')).digest('hex')});
  const encoder=new TextEncoder();
  let offset=0;
  return new Response(new ReadableStream<Uint8Array>({async pull(stream){
    await delay(offset===0?250:45);
    stream.enqueue(encoder.encode(frames[offset++]!));
    if(offset===frames.length)stream.close();
  }}),{headers:{'content-type':'text/event-stream'}});
};

async function connect(server:{origin:string;bootstrapUrl:string}){
  const boot=await localFetch(server.bootstrapUrl,{redirect:'manual'});
  assert.equal(boot.status,303);
  const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];
  assert.ok(cookie);
  const {origin}=server;
  const headers={cookie,origin,'content-type':'application/json'};
  return {origin,headers,async request(path=workspace,body?:object){
    const res=await localFetch(origin+path,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    assert.equal(res.status,200,path+' returned '+res.status);
    return res.json();
  }};
}

type Session=Awaited<ReturnType<typeof connect>>;
async function selectModel(session:Session,revision:number,connectionId:string,modeId:string){
  const {view}=await session.request(settings,{action:'set-enabled',revision,connectionId,enabled:true});
  await session.request(settings,{action:'set-default',revision:view.revision,selection:{connectionId,modelId:model,modeId,tools:[]}});
}

function checkAdmission(directory:string,turnId:string,expected:number){
  const db=new DatabaseSync(join(directory,'switch-control.sqlite'),{readOnly:true});
  try{
    const result=db.prepare("SELECT json_array_length(admission_json,'$.allowedTools') AS allowed, json_extract(admission_json,'$.providerId') AS provider, json_extract(admission_json,'$.modelId') AS model, (SELECT count(*) FROM vict_agent_stream_event WHERE stream_id=t.stream_id AND kind='tool.requested') AS called FROM vict_agent_turn t WHERE t.turn_id=?").get(turnId);
    assert.equal(result?.provider,provider);
    assert.equal(result?.model,model);
    assert.equal(result?.allowed,expected);
    assert.equal(result?.called,0);
    return {allowed:result.allowed,called:result.called};
  }finally{db.close();}
}

async function send(session:Session,directory:string,sdkTools:readonly string[],admittedTools:number,shouldDisplay:boolean,
  text=ordinaryPrompt,hasPreviousReply=false){
  const {request}=session;
  const projection=(await request()).nativeConversation.projection;
  assert.equal(projection.canSend,true);
  const response=await localFetch(session.origin+workspace+'/events',
    {headers:session.headers,signal:AbortSignal.timeout(30_000)});
  assert.equal(response.status,200);
  const reader=response.body!.getReader();
  const seen:string[]=[];
  const reasoningKinds:string[]=[];
  let turnId:string|undefined;
  try{
    expectedWire={toolNames:sdkTools,hasPreviousReply};
    await request(workspace,{action:'native-conversation',actionId:'tori.conversation.send',
      release:projection.release,sessionId:projection.sessionId,projectionRevision:projection.revision,
      requestId:randomUUID(),text});
    const decoder=new TextDecoder();
    let buffer='';
    for(;;){
      const {done,value}=await reader.read();
      if(done)throw Error('The fixture stream ended before the reply completed.');
      buffer+=decoder.decode(value,{stream:true});
      const boundary=buffer.lastIndexOf('\n\n');
      if(boundary===-1)continue;
      const frames=buffer.slice(0,boundary).split('\n\n');
      buffer=buffer.slice(boundary+2);
      for(const frame of frames){
        const [type,data]=frame.split('\n',2);
        if(type==='event: reasoning'){
          const detail=parseBrowserReasoning(data!.slice(6));
          if(detail&&detail.turnId===turnId){
            reasoningKinds.push(detail.kind);
            if(detail.kind==='delta')seen.push(detail.text);
          }
        }
        if(type!=='event: workspace')continue;
        const view=JSON.parse(data!.slice(6));
        if(view.run?.phase==='running')turnId=view.run.id;
        if(!turnId||view.run?.id!==turnId)continue;
        assert.notEqual(view.run.phase,'failed');
        if(view.run.phase!=='completed')continue;
        const message=view.messages.find((entry:any)=>entry.role==='assistant'&&entry.replyToRun===turnId);
        assert.equal(message?.text,reply);
        const {savedThinking,...ordinary}=view;
        assert.ok(marks.every(mark=>!JSON.stringify(ordinary).includes(mark)));
        assert.ok(!JSON.stringify(savedThinking??[]).includes(opaque));
        const diagnostic=savedThinking?.find((entry:any)=>entry.replyId===message.id);
        assert.deepEqual(seen,shouldDisplay?expectedDeltas:[]);
        if(shouldDisplay){
          assert.equal(diagnostic?.displayKind,displayKind);
          assert.equal(diagnostic?.text,expectedText);
          assert.deepEqual(diagnostic?.ordered.map((part:any)=>part.kind),['thinking','text']);
          const disclosures=traceEvents(diagnostic.ordered).filter(event=>event.kind==='activity');
          assert.equal(disclosures.length,1);
          assert.equal(disclosures[0]?.activity.title,nativeThinking?'Thinking':'Thinking summary');
          assert.equal(disclosures[0]?.activity.detail,expectedText);
        }else{
          assert.deepEqual(reasoningKinds,[]);
          assert.ok(!diagnostic||diagnostic.displayKind==='trace');
        }
        assert.equal(expectedWire,undefined);
        return {diagnostic,release:projection.release,chatId:projection.sessionId,updates:seen.length,reasoningKinds,
          ...checkAdmission(directory,turnId,admittedTools)};
      }
    }
  }finally{await reader.cancel();}
}

async function reopened(session:Session,first:Awaited<ReturnType<typeof send>>){
  const view=await session.request(workspace,{action:'select-session',id:first.chatId});
  assert.deepEqual(view.savedThinking?.find((entry:any)=>entry.replyId===first.diagnostic.replyId),first.diagnostic);
}

async function proveCodingPlan(){
  let app:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
  const key=randomBytes(32);
  const review=createIntegratedStage04Review({
    assetsDir,workerPolicy:readWindowsWorkerPolicy(worker),historyPageSize:10,
    packageSetDigest:JSON.parse(execFileSync(process.execPath,[
      'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
    ],{encoding:'utf8'})).packageSetDigest,
    authorPolicy:{wallMs:10000,messageBytes:524288},reviewValidityMs:15*60_000,
    isClosing:()=>false,readOperator:()=>app?.stage04,
    recordWriteRoute:route=>route.routeId===codingPlan.routeId&&route.providerId===provider&&route.modelId===model,
  });
  const {directory}=review;
  const options={directory,assetsDir,vaultKey:key,integratedOwnerCatalog:true as const,
    stage04Activation:review.activation,ownerBuilderPreparation:true as const,workspaceExtensions:[
      sceneReviewExtension({questionLifetimeMs:30*60_000,chatRoutes:[codingPlan]}),review.builder,
    ]};
  try{
    app=await startStage02Preview({...options,selectBundledReviewExtensions:true});
    let session=await connect(app.server);
    const initial=await session.request(settings);
    const {view:added}=await session.request(settings,{action:'add',revision:initial.revision,
      label:'Fictional Coding Plan',routeId:codingPlan.routeId,modelIds:[model],secret:syntheticCredential});
    await selectModel(session,added.revision,added.connections[0].id,initial.modes[0].id);
    const connection=(await session.request(settings)).connections.find((entry:any)=>entry.id===added.connections[0].id);
    assert.equal(connection?.capabilities[model].nativeTools,'supported');
    assert.deepEqual(connection?.capabilities[model].thinkingDisplay,{format:'reasoning',availability:'all-turns'});
    const enabled=await send(session,directory,[...effectToolNames,...skillToolNames],2,true);
    const enabledFollowUp=await send(session,directory,[...effectToolNames,...skillToolNames],2,true,
      'Give the fictional follow-up with Tools and Skills assigned.',true);
    const catalog=await session.request(access);
    const tools=catalog.tools.tori.filter((entry:any)=>entry.assigned);
    const skills=catalog.skills.tori.filter((entry:any)=>entry.assigned);
    assert.equal(tools.length,2);
    assert.equal(skills.length,1);
    async function disable(kind:'tool'|'skill',id:string){
      const current=await session.request(access);
      const updated=await session.request(access,{kind,id,agentId:'tori',revision:current.revision,enabled:false});
      const items=kind==='tool'?updated.tools:updated.skills;
      assert.equal(items.tori.find((entry:any)=>entry.id===id).assigned,false);
    }
    async function freshChat(){
      const view=await session.request(workspace,{action:'create-conversation'});
      assert.equal(view.agentId,'tori');
      assert.equal(view.messages.length,0);
    }
    for(const tool of tools)await disable('tool',tool.id);
    await freshChat();
    const skillOnly=await send(session,directory,skillToolNames,0,true);
    const skillFollowUp=await send(session,directory,skillToolNames,0,true,
      'Give the fictional follow-up with only Skills assigned.',true);
    await disable('skill',skills[0].id);
    await freshChat();
    const toolFree=await send(session,directory,[],0,true);
    assert.deepEqual(toolFree.reasoningKinds,['start','delta','delta','end']);
    assert.deepEqual(toolFree.release,enabled.release);
    assert.deepEqual(skillOnly.release,enabled.release);
    await app.close();
    app=undefined;
    app=await startStage02Preview(options);
    session=await connect(app.server);
    await reopened(session,enabled);
    await reopened(session,skillOnly);
    await reopened(session,toolFree);
    const warm=await send(session,directory,[],0,true,'Give the fictional follow-up after reopening.',true);
    assert.notEqual(warm.diagnostic.replyId,toolFree.diagnostic.replyId);
    const turns=[enabled,enabledFollowUp,skillOnly,skillFollowUp,toolFree,warm];
    assert.equal(providerRequests.length,turns.length);
    assert.equal(new Set(providerRequests.map(request=>request.responseDigest)).size,1);
    console.log(JSON.stringify({model,providerRequests,victAllowedToolCounts:turns.map(turn=>turn.allowed),
      toolRequests:turns.map(turn=>turn.called),browserReasoningFrames:turns.map(turn=>turn.reasoningKinds),
      thinkingUpdates:turns.map(turn=>turn.updates),reopenedExactReply:true}));
  }finally{
    try{await app?.close();}finally{
      await review.close();
      key.fill(0);
      await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
    }
  }
}

async function proveChatGpt(){
  const directory=createDisposableBranchTreeReviewDirectory('owner-local');
  let app:Awaited<ReturnType<typeof startDisposableBranchTreeReview>>|undefined;
  try{
    app=await startDisposableBranchTreeReview(directory,assetsDir,{mode:'owner-local'});
    let session=await connect(app.host.server);
    const connections=app.host.runtime.providerConnections;
    assert.ok(connections);
    const initial=await connections.view();
    // Seed a fictional grant through the trusted Settings port used by consent.
    const added=await connections.recordConsentedConnection(initial.revision,{
      routeId:'chatgpt-plan',label:'Fictional Plan',modelIds:[model],
      protectedGrant:JSON.stringify({schema:'tori.chatgpt-plan-grant@1',token:syntheticCredential,
        expiresAt:Date.now()+600_000,models:[model]}),
    });
    const disabled=await session.request(settings);
    const expectedCapabilities={
      connection:'disabled',chat:'supported',nativeTools:'unsupported',thinking:'supported',
      thinkingDisplay:{format:'summary',availability:'all-turns'},
    };
    assert.deepEqual(disabled.connections[0]?.capabilities?.[model],expectedCapabilities);
    await selectModel(session,added.revision,added.connections[0]!.id,initial.modes[0]!.id);
    const enabled=await session.request(settings);
    assert.deepEqual(enabled.connections[0]?.capabilities?.[model],{...expectedCapabilities,connection:'enabled'});
    const first=await send(session,directory,[],0,true);
    await app.close();
    app=undefined;
    app=await startDisposableBranchTreeReview(directory,assetsDir,{mode:'owner-local'});
    session=await connect(app.host.server);
    await reopened(session,first);
    const warm=await send(session,directory,[],0,true,'Give the fictional follow-up after reopening.',true);
    assert.notEqual(warm.diagnostic.replyId,first.diagnostic.replyId);
    console.log(JSON.stringify({model,sdkToolCounts:providerRequests.map(request=>request.toolNames.length),thinkingUpdates:[first.updates,warm.updates],
      summaryParts:summaryParts.length,settingsCapabilities:enabled.connections[0].capabilities[model],reopenedExactReply:true}));
  }finally{
    try{await app?.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
  }
}

try{
  if(nativeThinking)await proveCodingPlan();
  else await proveChatGpt();
}finally{globalThis.fetch=localFetch;}
