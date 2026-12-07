import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeterministicOfflineModel, type MastraProductAgentConfig } from '@victframework/mastra';
import { createPlanModelSelection, PLAN_MODEL_PREFERENCE, PLAN_PROVIDER_ID } from '../../src/host/plan-model-selection.ts';

const [a,b]=PLAN_MODEL_PREFERENCE;
const scope={ownerActorId:'local-owner',profileId:'tori',behaviorMode:'qualification-no-tools'};
const listed=(slug:string)=>({slug,visibility:'list'});
type Factory=MastraProductAgentConfig['modelFactory'];
const pin=(modelId:string):Parameters<Factory>[0]=>({
  id:'plan-model',revision:'1',provider:PLAN_PROVIDER_ID,routerModel:PLAN_PROVIDER_ID+'/'+modelId,
});
function adapter(modelId:string){
  return {...createDeterministicOfflineModel({script:{}}),provider:PLAN_PROVIDER_ID,modelId};
}
function fixture(catalog:unknown=[listed(b),listed(a)]){
  let clock=10;
  const calls:string[]=[];
  const selector=createPlanModelSelection({catalog,scope,expiresAt:100,now:()=>clock,
    createModel(id){calls.push(id);return adapter(id);}});
  return {selector,calls,setTime(value:number){clock=value;}};
}

test('exact approved plan models switch next-turn revisions on the same scoped consent and route',()=>{
  const {selector,calls}=fixture();
  assert.deepEqual(selector.view(scope),{settingsRevision:1,modelId:a,
    providerId:PLAN_PROVIDER_ID,behaviorMode:scope.behaviorMode,eligibleModelIds:[a,b],secondModelAvailable:true});
  assert.equal(selector.requireSecondModel(scope),b);
  const before=selector.resolve(scope,1);
  const view=selector.select(scope,{expectedRevision:1,modelId:b});
  const after=selector.resolve(scope,view.settingsRevision);
  assert.equal(after.settingsRevision,2);
  assert.equal(before.route.modelId,a);
  assert.equal(after.route.modelId,b);
  assert.equal(before.selectionId,after.selectionId);
  assert.equal(before.route.credentialRef,after.route.credentialRef);
  assert.equal(before.route.providerConnectionId,after.route.providerConnectionId);
  assert.equal(before.route.connectionRevision,after.route.connectionRevision);
  assert.ok(Object.isFrozen(after) && Object.isFrozen(after.route) && Object.isFrozen(view.eligibleModelIds));
  assert.deepEqual(calls,[]);
  selector.prepareModel(after,pin(b));
  selector.prepareModel(before,pin(a));
  assert.deepEqual(calls,[b,a]);
  assert.equal(selector.select(scope,{expectedRevision:2,modelId:b}).settingsRevision,2);
  assert.doesNotMatch(JSON.stringify(view),/consent|credential|connection|local-owner/);
});

test('unavailable second model is explicit, and aliases, hidden entries and unknown slugs are rejected',()=>{
  const {selector,calls}=fixture([listed(a),{slug:b,visibility:'hidden'},listed('latest'),listed('gpt-6.2')]);
  assert.deepEqual(selector.view(scope).eligibleModelIds,[a]);
  assert.throws(()=>selector.requireSecondModel(scope),{code:'TORI_PLAN_SECOND_MODEL_UNAVAILABLE'});
  for(const modelId of [b,'latest','gpt-6.2','OPENAI/'+a,a+' ']){
    assert.throws(()=>selector.select(scope,{expectedRevision:1,modelId}),{code:'TORI_PLAN_MODEL_UNAVAILABLE'});
  }
  assert.deepEqual(calls,[]);
  assert.throws(()=>fixture([listed('latest')]),{code:'TORI_PLAN_TEST_MODEL_UNAVAILABLE'});
  assert.throws(()=>fixture(null),{code:'TORI_PLAN_MODEL_LIST_UNAVAILABLE'});
  const alternate=fixture([listed(b)]).selector;
  assert.equal(alternate.view(scope).modelId,b);
  assert.equal(alternate.view(scope).secondModelAvailable,false);
});

test('stale or out-of-scope revisions, foreign grant, expiry and revocation fail closed',()=>{
  const {selector,calls,setTime}=fixture();
  const other=fixture().selector;
  const current=selector.resolve(scope,1);
  for(const wrong of [{...scope,ownerActorId:'foreign'},{...scope,profileId:'reviewer'},{...scope,behaviorMode:'other'}]){
    assert.throws(()=>selector.view(wrong),{code:'TORI_PLAN_SCOPE_DENIED'});
  }
  assert.throws(()=>selector.resolve(scope,0),{code:'TORI_PLAN_SELECTION_STALE'});
  assert.throws(()=>selector.prepareModel(other.resolve(scope,1),pin(a)),{code:'TORI_PLAN_MODEL_PIN_MISMATCH'});
  assert.throws(()=>selector.prepareModel({...current},pin(a)),{code:'TORI_PLAN_MODEL_PIN_MISMATCH'});
  assert.notEqual(other.resolve(scope,1).route.credentialRef,current.route.credentialRef);
  setTime(100);
  assert.throws(()=>selector.prepareModel(current,pin(a)),{code:'TORI_PLAN_CONSENT_EXPIRED'});
  assert.throws(()=>selector.select(scope,{expectedRevision:1,modelId:b}),{code:'TORI_PLAN_CONSENT_EXPIRED'});
  const otherCurrent=other.resolve(scope,1);
  other.revoke();
  assert.throws(()=>other.prepareModel(otherCurrent,pin(a)),{code:'TORI_PLAN_CONSENT_EXPIRED'});
  assert.deepEqual(calls,[]);
});

test('native pin and returned model must match, and adapter failures cannot expose protected text',()=>{
  const {selector,calls}=fixture();
  const current=selector.resolve(scope,1);
  assert.throws(()=>selector.prepareModel(current,pin(b)),{code:'TORI_PLAN_MODEL_PIN_MISMATCH'});
  assert.throws(()=>selector.prepareModel(current,{...pin(a),providerCredentialVar:'OPENAI_API_KEY'}),
    {code:'TORI_PLAN_MODEL_PIN_MISMATCH'});
  assert.deepEqual(calls,[]);
  const wrong=createPlanModelSelection({catalog:[listed(a)],scope,expiresAt:10,now:()=>0,createModel:()=>adapter(b)});
  assert.throws(()=>wrong.prepareModel(wrong.resolve(scope,1),pin(a)),{code:'TORI_PLAN_MODEL_PIN_MISMATCH'});
  const fails=createPlanModelSelection({catalog:[listed(a)],scope,expiresAt:10,now:()=>0,
    createModel(){throw new Error('private synthetic canary');}});
  assert.throws(()=>fails.prepareModel(fails.resolve(scope,1),pin(a)),{
    code:'TORI_PLAN_MODEL_FACTORY_UNAVAILABLE',message:'TORI_PLAN_MODEL_FACTORY_UNAVAILABLE',
  });
});
