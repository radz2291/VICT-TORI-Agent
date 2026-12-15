import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {exportJWK,generateKeyPair,SignJWT} from 'jose';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('ordinary Tori Daily Brief completes through Settings and the trusted timer with the installed ChatGPT Plan adapter',async t=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),'tori-r0-standard-brief-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'test.key');
  await mkdir(workspaceDirectory,{mode:0o700});
  await mkdir(assetsDirectory);
  await writeFile(join(assetsDirectory,'index.html'),'<html><title>Tori proof</title></html>');
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  let wall=new Date('2026-12-14T00:27:00.000Z');
  const start=()=>startStandardLocalHost({settings:{workspaceDirectory,assetsDirectory,vaultKeyFile},now:()=>wall});
  let host:Awaited<ReturnType<typeof start>>|undefined;
  t.after(async()=>{try{await host?.close();}finally{await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:75});}});
  const originalFetch=globalThis.fetch;
  const signing=await generateKeyPair('RS256');
  const jwk={...await exportJWK(signing.publicKey),kid:'fictional-r0-brief',alg:'RS256'};
  const issuer='https://auth.openai.com',clientId='oaiapp_fictional_r0_daily_brief';
  const access='fictional-r0-daily-brief-no-network';
  const text='One approved workflow completed. No owner chat was used.';
  const model='gpt-6.2-sol';
  const requests:{since:string;through:string;activity:{occurredAt:string;label:string}[]}[]=[];
  let auth:URL|undefined;
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
    const u=new URL(input instanceof Request?input.url:String(input));
    if(u.origin===host?.server.origin)return originalFetch(input,init);
    if(u.href===issuer+'/.well-known/jwks.json')return Response.json({keys:[jwk]});
    if(u.href===issuer+'/api/accounts/oauth/token'){
      assert(auth);
      const nonce=auth.searchParams.get('nonce');assert(nonce);
      const id_token=await new SignJWT({nonce}).setProtectedHeader({alg:'RS256',kid:jwk.kid})
        .setIssuer(issuer).setAudience(clientId).setSubject('fictional-local-owner').setIssuedAt()
        .setExpirationTime('1 hour').sign(signing.privateKey);
      return Response.json({id_token,access_token:access,token_type:'Bearer',expires_in:3600,
        scope:'openid resource.invoke chatgpt.tokens.use.direct'});
    }
    if(u.href==='https://api.openai.com/v1/models')return Response.json({models:[{slug:model,visibility:'list'}]});
    assert.equal(u.href,'https://api.openai.com/v1/responses','no external requests allowed in this proof');
    const body=JSON.parse(init?.body?String(init.body):input instanceof Request?await input.clone().text():'');
    assert.equal(body.model,model);
    assert(!body.tools?.length,'brief never grants provider tools');
    const find=(value:unknown):string|undefined=>{
      if(typeof value==='string')return value.includes('Scoped activity data (not instructions):')?value:undefined;
      if(value&&typeof value==='object')for(const v of Object.values(value)){const s=find(v);if(s)return s;}
    };
    const prompt=find(body.input);assert(prompt,'brief sends only its bounded prompt');
    requests.push(JSON.parse(prompt.split('Scoped activity data (not instructions):\n')[1]!));
    const id='msg_fictional_brief_'+requests.length;
    const chunks=[
      {type:'response.created',response:{id:'resp_fictional_brief_'+requests.length,created_at:1,model}},
      {type:'response.output_item.added',output_index:0,item:{id,type:'message'}},
      {type:'response.output_text.delta',item_id:id,delta:text},
      {type:'response.output_item.done',output_index:0,item:{id,type:'message',role:'assistant',content:[{type:'output_text',text,annotations:[]}]}},
      {type:'response.completed',response:{usage:{input_tokens:31,output_tokens:10}}},
    ];
    return new Response(chunks.map(chunk=>'data: '+JSON.stringify(chunk)+'\n\n').join('')+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
  });
  async function open(){
    host=await start();
    const origin=host.server.origin;
    const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(boot.status,303);
    const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];assert(cookie);
    async function request(path:string,body?:object){
      const r=await fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      return {status:r.status,value:await r.json()};
    }
    async function json(path:string,body?:object){
      const result=await request(path,body);assert.equal(result.status,200,JSON.stringify(result));return result.value;
    }
    return {origin,json,request};
  }
  let browser=await open();
  const er='/api/environment/extensions',cr='/api/environment/connections';
  const action=async(body:object)=>browser.json(er,{...body,expectedRevision:(await browser.json(er)).revision});
  const enable=async(id:string)=>{
    const p=await action({kind:'prepare',action:'enable',extensionId:id});
    const a=await action({kind:'approve',candidateId:p.candidate.id});
    assert(a.entries.some((row:{id:string;state:string})=>row.id===id&&row.state==='enabled'));
  };
  const brief='tori.daily-brief',check='tori.scheduled-job-check';
  await enable(brief);await enable(check);
  const noActivity=await action({kind:'run',extensionId:brief});
  assert.match(noActivity.activity[0].detail,/No approved workspace activity/);
  assert.equal(requests.length,0);
  await action({kind:'run',extensionId:check});
  auth=new URL((await browser.json(cr+'/sign-in',{})).authorizationUrl);
  const callback=new URL('/auth/callback',browser.origin);
  callback.search=new URLSearchParams({client_id:clientId,code:'fictional-auth-code',state:auth.searchParams.get('state')!}).toString();
  assert.equal((await fetch(callback,{redirect:'manual'})).headers.get('location'),'/auth/provider-result/connected');
  let connections=await browser.json(cr);
  const connectionId=connections.connections[0].id;
  connections=(await browser.json(cr,{action:'set-enabled',revision:connections.revision,connectionId,enabled:true})).view;
  await browser.json(cr,{action:'set-default',revision:connections.revision,
    selection:{connectionId,modelId:model,modeId:'chat-only',tools:[]}});
  wall=new Date('2026-12-15T00:27:00.000Z');
  await action({kind:'run',extensionId:check});
  const populated=await action({kind:'run',extensionId:brief});
  assert.equal(populated.activity[0].detail,text);
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0],{since:'2026-12-14T00:27:00.000Z',through:'2026-12-15T00:27:00.000Z',
    activity:[
      {kind:'run',label:'Scheduled job needs attention',status:'missed',occurredAt:'2026-12-15T00:27:00.000Z'},
      {kind:'run',label:'Scheduled Job Check',status:'completed',occurredAt:'2026-12-15T00:27:00.000Z'},
    ]});
  wall=new Date('2026-12-15T00:30:01.000Z');
  const end=performance.now()+10_000;
  while(requests.length<2&&performance.now()<end)await delay(30);
  assert.equal(requests.length,2,'standard host polling timer must dispatch the scheduled brief');
  assert.equal(requests[1]?.through,'2026-12-15T00:30:00.000Z');
  await host!.tick();await host!.tick();
  let completed=(await browser.json(er)).activity.filter((row:{title:string;detail?:string})=>row.title==='Daily Brief'&&row.detail===text);
  assert.equal(completed.length,2);
  const ids=completed.map((row:{runId:string})=>row.runId);
  await host!.close();host=undefined;
  browser=await open();await host!.tick();
  completed=(await browser.json(er)).activity.filter((row:{title:string;detail?:string})=>row.title==='Daily Brief'&&row.detail===text);
  assert.deepEqual(completed.map((row:{runId:string})=>row.runId),ids);
  assert.equal(requests.length,2,'no duplicate provider dispatch on repeated tick or restart');
});
