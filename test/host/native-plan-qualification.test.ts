import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { createChatGPTPlanModel, CHATGPT_PLAN_PROVIDER } from '../../src/host/chatgpt-plan-model.ts';
import { openNativeChatGPTPlanQualification } from '../../src/host/native-fixture.ts';

const modelId='gpt-plan-fixture';

test('exact subscription model goes through the installed VICT Mastra turn service',async()=>{
  const base=join(process.cwd(),'.local-vict');
  mkdirSync(base,{recursive:true});
  const directory=mkdtempSync(join(base,'plan-runtime-proof-'));
  let calls=0;
  const runtime=await openNativeChatGPTPlanQualification({directory,vaultKey:randomBytes(32),modelId,
    createModel: pin=>{
      assert.equal(pin.routerModel,CHATGPT_PLAN_PROVIDER+'/'+modelId);
      return createChatGPTPlanModel({modelId,getAccessToken:async()=> 'synthetic-consent',
        fetch:async(url,init)=>{
          calls++;
          assert.equal(url,'https://api.openai.com/v1/responses');
          const body=JSON.parse(String(init?.body));
          assert.equal(body.model,modelId);
          assert.equal(body.store,false);
          assert.equal(body.stream,true);
          assert.match(JSON.stringify(body.input),/Synthetic governed plan test/);
          const values=[
            {type:'response.created',response:{model:modelId}},
            {type:'response.output_text.delta',item_id:'synthetic-output',content_index:0,delta:'Native qualification reply.'},
            {type:'response.completed',response:{model:modelId,status:'completed',usage:{input_tokens:10,output_tokens:5}}},
          ];
          return new Response(values.map(value=>'data: '+JSON.stringify(value)+'\n\n').join(''),
            {headers:{'content-type':'text/event-stream'}});
        }});
    },
  });
  try{
    assert.equal(runtime.sessions().length,1);
    const started=await runtime.start(runtime.sessions()[0]!.id,'Synthetic governed plan test.');
    const settled=await started.outcomePromise;
    assert.equal(settled.status,'completed',JSON.stringify(settled));
    assert.equal(settled.admission?.providerId,CHATGPT_PLAN_PROVIDER);
    assert.equal(settled.admission?.modelId,modelId);
    assert.deepEqual(settled.admission?.allowedTools,[]);
    assert.equal(calls,1);
    const history=await runtime.history(runtime.sessions()[0]!.id);
    assert.equal(history.find(m=>m.role==='assistant')?.text,'Native qualification reply.');
    assert.doesNotMatch(JSON.stringify(settled),/synthetic-consent/);
  }finally{await runtime.close();}
});
