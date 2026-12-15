import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

const {settings,report,pdfMode}=JSON.parse(await readFile(process.argv[2],'utf8'));
const fetchOriginal=globalThis.fetch;
const results:{file:boolean;note:boolean;png?:true;pdf?:true}[]=[];
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input));
  if(url.hostname==='127.0.0.1'&&url.protocol==='http:')return fetchOriginal(input,init);
  if(pdfMode){
    assert.equal(url.href,'https://api.openai.com/v1/responses');
    const req=JSON.parse(String(init?.body));assert.equal(req.model,'gpt-4.1-mini');
    const pdf=JSON.stringify(req.input).includes('data:application/pdf;base64,');
    if(pdf)assert.equal(req.store,false);
    results.push({file:false,note:false,...(pdf?{pdf:true as const}:{})});
    await writeFile(report,JSON.stringify(results),'utf8');
    const answer='Fictional PDF browser reply '+results.length+'.';
    const item={type:'message',role:'assistant',id:'msg_'+results.length,status:'in_progress',content:[]};
    const content={type:'output_text',text:answer,annotations:[]};
    const usage={input_tokens:7,output_tokens:7,total_tokens:14,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}};
    const response={id:'resp_'+results.length,object:'response',model:req.model,created_at:1,status:'in_progress'};
    const events=[
      {type:'response.created',response},
      {type:'response.output_item.added',output_index:0,item},
      {type:'response.output_text.delta',item_id:item.id,output_index:0,content_index:0,delta:answer},
      {type:'response.output_item.done',output_index:0,item:{...item,status:'completed',content:[content]}},
      {type:'response.completed',response:{...response,status:'completed',usage}},
    ];
    return new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
  }
  assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
  const req=JSON.parse(String(init?.body));
  assert.equal(req.model,'glm-5.3-flash');
  const sample=JSON.stringify(req.messages);
  const structuredCsv=req.messages.some((message)=>JSON.stringify(message.content).includes('FictionalCSV-2026,7'));
  results.push({file:sample.includes('Browser fictional file 45.'),note:sample.includes('Browser fictional note 91.'),
    ...(sample.includes('data:image/png;base64,')?{png:true}:{}),...(structuredCsv?{csv:true}:{})});
  await writeFile(report,JSON.stringify(results),'utf8');
  const chunk=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fictional-ui-slice',model:req.model,object:'chat.completion.chunk',
    created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
  return new Response(chunk({role:'assistant',content:'Fictional browser reply '+results.length+'.'},null)+chunk({},'stop')+'data: [DONE]\n\n',
    {headers:{'content-type':'text/event-stream'}});
};
const host=await startStandardLocalHost({settings});
try{
  const origin=host.server.origin;
  const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});
  assert.equal(boot.status,303);
  const cookie=boot.headers.getSetCookie()[0].split(';')[0];
  async function ok(path,body?){
    const res=await fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    assert(res.ok,String(res.status));
    return res.json();
  }
  const p='/api/environment/connections';
  let c=await ok(p);
  const modelId=pdfMode?'gpt-4.1-mini':'glm-5.3-flash';
  c=(await ok(p,{action:'add',revision:c.revision,label:pdfMode?'Fictional OpenAI API':'Fictional GLM',
    routeId:pdfMode?'openai-api':'mastra-api:zai-coding-plan',modelIds:[modelId],secret:pdfMode?'sk-fictional-no-network':'obviously-fictional.not-a-key'})).view;
  const connectionId=c.connections[0].id;
  c=(await ok(p,{action:'set-enabled',revision:c.revision,connectionId,enabled:true})).view;
  await ok(p,{action:'set-default',revision:c.revision,selection:{connectionId,modelId,modeId:'chat-only',tools:[]}});
  console.log(JSON.stringify({origin,cookie}));
  await new Promise(resolve=>{process.once('SIGTERM',resolve);process.once('SIGINT',resolve);});
}finally{await host.close();}
