import assert from 'node:assert/strict';
import test from 'node:test';
import {createChatGptPlanProvider} from '../../src/host/chatgpt-plan-provider.ts';

test('verified app consent limits the registered provider to account-visible native models and expires safely',async()=>{
  let time=20_000;
  const token='synthetic-short-lived-access';
  const unrequestedRefresh='synthetic-refresh-not-stored';
  let probeCalls=0;
  let providerSelection='';
  const plan=createChatGptPlanProvider({
    now:()=>time,
    auth:{start:()=>({
      authorizationUrl:'https://auth.openai.com/api/accounts/authorize',
      cancel(){},
      async complete(){
        return {accessToken:token,refreshToken:unrequestedRefresh,expiresAt:time+60_000,
          clientId:'mock-client',subject:'mock-owner',scopes:['chatgpt.tokens.use.direct','resource.invoke']};
      },
    })},
    async request(url,input){
      probeCalls++;
      assert.equal(url,'https://api.openai.com/v1/models');
      assert.equal(input?.redirect,'error');
      assert.equal(new Headers(input?.headers).get('authorization'),'Bearer '+token);
      return Response.json({models:[
        {slug:'gpt-6.2-sol',visibility:'hidden'},{slug:'gpt-6.1-sol',visibility:'list'},
        {slug:'unregistered-model',visibility:'list'},
      ]});
    },
    createModel({modelId}){providerSelection=modelId;return {modelId} as never;},
  });
  const attempt=plan.start({hostId:'urn:uuid:mock-app',redirectUri:'http://127.0.0.1:8000/auth/callback'});
  assert.equal(probeCalls,0,'opening sign-in does not make a paid call or a model read');
  const connection=await attempt.finish('http://127.0.0.1:8000/auth/callback?code=mock');
  assert.deepEqual(connection.modelIds,['gpt-6.1-sol']);
  assert.doesNotMatch(connection.protectedGrant,/synthetic-refresh-not-stored|mock-owner/);
  assert.equal(await plan.adapter.probe('gpt-6.1-sol',connection.protectedGrant),'passed');
  assert.equal(await plan.adapter.probe('gpt-6.2-sol',connection.protectedGrant),'invalid-credential');
  assert.throws(()=>plan.adapter.prepare('gpt-6.2-sol',connection.protectedGrant),/TORI_PLAN_CONSENT_EXPIRED_OR_UNAVAILABLE/);
  plan.adapter.prepare('gpt-6.1-sol',connection.protectedGrant);
  assert.equal(providerSelection,'gpt-6.1-sol');
  time+=60_000;
  assert.equal(await plan.adapter.probe('gpt-6.1-sol',connection.protectedGrant),'invalid-credential');
  assert.throws(()=>plan.adapter.prepare('gpt-6.1-sol',connection.protectedGrant),/TORI_PLAN_CONSENT_EXPIRED_OR_UNAVAILABLE/);
  assert.equal(probeCalls,2);
});
