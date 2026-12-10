/** Local browser-test preload. It never performs DNS or HTTPS calls. */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { Readable } from 'node:stream';

const require=createRequire(import.meta.url);
const dns=require('node:dns/promises');
const https=require('node:https');
const host='tori-provider.example';
const publicFixtureAddress='8.8.8.8';
const fixtureModel='fixture/custom-chat';

dns.lookup=async (name, options)=>{
  assert.equal(name,host);
  assert.equal(options.family,4);
  return [{address:publicFixtureAddress,family:4}];
};
https.request=(options, onResponse)=>{
  assert.equal(options.hostname,publicFixtureAddress);
  assert.equal(options.servername,host);
  assert.equal(options.path,'/v1/chat/completions');
  assert.equal(options.headers.authorization,'Bearer tori-fixture-only');
  assert.equal(options.rejectUnauthorized,true);
  assert.equal(options.agent,false);
  const req=new EventEmitter();
  req.end=(body)=>{
    const input=JSON.parse(body);
    assert.equal(input.model,fixtureModel);
    const base={id:'offline-fixture',created:1,model:fixtureModel};
    const check=input.messages.some(message=>message.content==='Reply with OK.');
    const content=check?'OK':'Custom provider fixture replied through native Mastra.';
    const pieces=input.stream ? [
      {...base,object:'chat.completion.chunk',choices:[{index:0,delta:{role:'assistant',content},finish_reason:null}]},
      {...base,object:'chat.completion.chunk',choices:[{index:0,delta:{},finish_reason:'stop'}]},
    ] : [];
    const answer=input.stream ? pieces.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')+'data: [DONE]\n\n' :
      JSON.stringify({...base,object:'chat.completion',choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],
        usage:{prompt_tokens:3,completion_tokens:4,total_tokens:7}});
    const response=Readable.from([Buffer.from(answer)]);
    response.statusCode=200;
    response.headers={'content-type':input.stream?'text/event-stream':'application/json'};
    onResponse(response);
  };
  return req;
};
syncBuiltinESMExports();
