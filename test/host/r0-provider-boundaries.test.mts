import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {MASTRA_ADAPTER_COMPATIBILITY,mastraProviderMeetsRequirements} from '@victframework/mastra';
import {isOwnerSettingsIdentifier} from '../../src/settings/owner-settings.ts';
import {createOwnerProviderSetup} from '../../src/host/owner-provider-setup.ts';
import {createProviderCapabilityProjection} from '../../src/host/provider-capabilities.ts';
import {createChatGptPlanProvider,PLAN_SIGN_IN_ROUTE} from '../../src/host/chatgpt-plan-provider.ts';
import {createEnvironmentPlanSignIn} from '../../src/host/environment-plan-sign-in.ts';
import {PLAN_MODEL_PREFERENCE} from '../../src/host/plan-model-selection.ts';

test('all three declarations use the actual installed adapter marker',()=>{
  for(const file of ['tori','reviewer','tori-synthetic-governed']){
    const parsed=parse(readFileSync(new URL('../../declaration/declarations/'+file+'.yaml',import.meta.url),'utf8'));
    const markers:Object[]=[];
    function walk(value:unknown){if(!value||typeof value!=='object')return;
      for(const [key,item] of Object.entries(value)){if(key==='adapter')markers.push(item as Object);else walk(item);}}
    walk(parsed);
    assert.deepEqual(markers,[MASTRA_ADAPTER_COMPATIBILITY],file);
  }
});
function installed(mount:'registered'|'none'|'different'='registered'){
  const setup=createOwnerProviderSetup();
  const adapters=new Map(setup.adapters.map(adapter=>[adapter.routeId,adapter]));
  const source=mount==='different'?createOwnerProviderSetup():setup;
  const resolve=createProviderCapabilityProjection(adapters,(provider,model,format)=>{
    if(mount==='none')return;
    const candidate=format==='summary'?source.providerApprovedSummary:source.nativeThinking;
    if(candidate?.route.provider===provider&&candidate.route.model===model)return candidate.source;
  });
  return {resolve,adapters};
}
test('all 317 previously accepted routes and exact model identifiers survive alongside newly restored candidates',()=>{
  const {adapters}=installed();
  const rows=Array.from(adapters.values()).map(adapter=>({id:adapter.routeId,
    label:'label'in adapter?adapter.label??null:null,authorization:'authorization'in adapter?adapter.authorization:'api-key',
    customEndpoint:'normalizeEndpoint'in adapter,probesWithModel:'probesWithModel'in adapter&&!!adapter.probesWithModel,
    models:adapter.models.filter(model=>isOwnerSettingsIdentifier(model.id)).map(model=>({id:model.id,thinking:'thinking'in model?model.thinking??null:null}))})).filter(row=>row.customEndpoint||row.models.length);
  assert.equal(rows.length,317);
  assert.equal(createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
    '1622b360fad8baa96bb9797e6aaccc95f20cb4793838807f6c0fd1df428a1e25');
});
test('Thinking never borrows capability evidence from another route or another source',()=>{
  const model=PLAN_MODEL_PREFERENCE[0];
  const {resolve}=installed();
  const plain=resolve(PLAN_SIGN_IN_ROUTE,model,'enabled');
  assert.deepEqual(plain,{connection:'enabled',chat:'supported',nativeTools:'unsupported',thinking:'supported',
    thinkingDisplay:{format:'summary',availability:'all-turns'}});
  assert.equal(mastraProviderMeetsRequirements(plain,['nativeTools']),false);
  assert.equal(mastraProviderMeetsRequirements(resolve(PLAN_SIGN_IN_ROUTE,model,'disabled'),['chat']),false);
  assert.equal(resolve(PLAN_SIGN_IN_ROUTE,'unknown-fictional-model','enabled').thinking,'unverified');
  for(const mode of ['none','different'] as const)assert.equal(installed(mode).resolve(PLAN_SIGN_IN_ROUTE,model,'enabled').thinking,'unsupported');
  assert.deepEqual(resolve('mastra-api:zai-coding-plan','glm-5.3-flash','enabled').thinkingDisplay,{format:'reasoning',availability:'all-turns'});
  assert.equal(resolve('mastra-api:zai','glm-5.3-flash','enabled').thinking,'unsupported');
  assert.equal(resolve('custom-openai-compatible',model,'enabled','https://fixture.invalid/v1').thinking,'unverified');
  assert.equal(resolve(PLAN_SIGN_IN_ROUTE,model,'enabled','https://fixture.invalid/v1').thinking,'unverified');
});
test('ordinary plan dispatch consults current authorization at the point of token use',async()=>{
  const model=PLAN_MODEL_PREFERENCE[0];let time=1_000,current=true,take:((signal?:AbortSignal)=>Promise<string>)|undefined,checks=0;
  const driver=createChatGptPlanProvider({
    requireTurnAuthorization:true,now:()=>time,
    auth:{start:()=>({authorizationUrl:'https://auth.openai.com/api/accounts/authorize?state=fixture',cancel(){},async complete(){
      return {accessToken:'fictional-short-expiry-grant',expiresAt:time+60_000,clientId:'fixture',subject:'fixture',scopes:['chatgpt.tokens.use.direct','resource.invoke']};
    }})},
    request:(async()=>Response.json({models:[{slug:model,visibility:'list'}]})) as typeof fetch,
    createModel({resolveAccessToken}){take=resolveAccessToken;return {} as never;},
  });
  const consent=await driver.start({hostId:'urn:uuid:fixture',redirectUri:'http://127.0.0.1:4101/auth/callback'}).finish('http://127.0.0.1:4101/auth/callback?state=fixture');
  assert.throws(()=>driver.adapter.prepare(model,consent.protectedGrant),/CONSENT_EXPIRED_OR_UNAVAILABLE/);
  driver.adapter.prepare(model,consent.protectedGrant,undefined,undefined,async()=>{checks++;return current;});
  assert.ok(take);assert.equal(await take(),'fictional-short-expiry-grant');
  current=false;await assert.rejects(take(),/CONSENT_EXPIRED_OR_UNAVAILABLE/);assert.equal(checks,2);
  current=true;time+=60_000;await assert.rejects(take(),/CONSENT_EXPIRED_OR_UNAVAILABLE/);
  const stopped=new AbortController();stopped.abort();await assert.rejects(take(stopped.signal),/abort/i);
});
test('a pending consent cannot write to a replacement workspace or authorization attempt',async()=>{
  let writes=0,finish=0;
  const make=()=>({async view(){return {revision:4};},async recordConsentedConnection(){writes++;}});
  let live=make();
  const signIn=createEnvironmentPlanSignIn({hostId:'fixture',connections:()=>live as never,
    begin:()=>({authorizationUrl:'https://auth.openai.com/api/accounts/authorize?state=fixture',cancel(){},
      async finish(){finish++;return {routeId:PLAN_SIGN_IN_ROUTE,label:'Fictional',modelIds:[PLAN_MODEL_PREFERENCE[0]],protectedGrant:'fictional'};}})});
  const start=()=>signIn.start({origin:'http://127.0.0.1:4101',isActive:()=>true});
  await start();live=make();
  assert.equal(await signIn.finish('http://127.0.0.1:4101/auth/callback?state=fixture'),false);
  assert.equal(finish,0);assert.equal(writes,0);
  await start();
  assert.equal(await signIn.finish('http://127.0.0.1:4101/auth/callback?state=other'),false);
  assert.equal(await signIn.finish('http://127.0.0.1:4101/auth/callback?state=fixture'),true);
  assert.equal(await signIn.finish('http://127.0.0.1:4101/auth/callback?state=fixture'),false);
  assert.equal(finish,1);assert.equal(writes,1);
});
