// Run only against the separate single-request probe candidate. All provider responses are local fixtures.
import assert from 'node:assert/strict';

type ProbeCase = {status:number;text?:string;code?:number;expected:'passed'|'unavailable'|'invalid-credential'|'unsupported'};
let response: ProbeCase;
let requests = 0;
globalThis.fetch=async (resource,init)=>{
  const url = new URL(typeof resource==='string'?resource:resource instanceof URL?resource.href:resource.url);
  assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
  assert.equal(init?.method ?? (resource instanceof Request ? resource.method : undefined),'POST');
  requests++;
  if(response.status===0)throw new TypeError('Synthetic transport failure');
  const body = response.status===200 ? {
    id:'fixture',object:'chat.completion',created:1,model:'glm-5.3-flash',
    choices:[{index:0,message:{role:'assistant',content:response.text},finish_reason:'stop'}],
    usage:{prompt_tokens:4,completion_tokens:1,total_tokens:5},
  } : {error:{code:String(response.code),message:'Fictional status in a local fixture'}};
  return Response.json(body,{status:response.status});
};

const {stage03DevelopmentProvider}=await import('../../src/host/stage03-development-provider.ts');
const adapter=stage03DevelopmentProvider();
const cases: ProbeCase[] = [
  {status:200,text:'OK',expected:'passed'},
  {status:200,text:'',expected:'unavailable'},
  {status:401,code:1000,expected:'invalid-credential'},
  {status:403,code:1220,expected:'invalid-credential'},
  {status:404,code:1222,expected:'unsupported'},
  {status:400,code:1214,expected:'unavailable'},
  {status:429,code:1308,expected:'unavailable'},
  {status:429,code:1313,expected:'unavailable'},
  {status:500,code:1200,expected:'unavailable'},
  {status:0,expected:'unavailable'},
];
const fixtureResults=[];
for(response of cases){
  requests=0;
  const result=await adapter.probe('glm-5.3-flash','fixture-only-no-real-credential');
  assert.equal(result,response.expected);
  assert.equal(requests,1);
  fixtureResults.push({status:response.status,code:response.code,result,requests});
}
requests=0;
assert.equal(await adapter.probe('fictional-invalid-model','fixture-only-no-real-credential'),'unsupported');
assert.equal(requests,0);
console.log(JSON.stringify({routeId:adapter.routeId,networkCalls:0,cases:fixtureResults,unsupportedModelRequests:requests}));
