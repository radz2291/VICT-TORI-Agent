import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mastraProviderMeetsRequirements} from '@victframework/mastra';
import {createOwnerProviderSetup} from '../../src/host/owner-provider-setup.ts';
import {createProviderCapabilityProjection} from '../../src/host/provider-capabilities.ts';
import {stage04ChatGptPlan} from '../../src/host/qualified-plan-summary.ts';

const {routeId, modelId}=stage04ChatGptPlan;

function installed(allowPlanBuilder:boolean, display:'mounted'|'absent'|'different'='mounted'){
  const setup=createOwnerProviderSetup(allowPlanBuilder);
  const different=display==='different'?createOwnerProviderSetup(allowPlanBuilder):undefined;
  const adapters=new Map(setup.adapters.map(adapter=>[adapter.routeId,adapter]));
  const resolve=createProviderCapabilityProjection(adapters,(provider,model,format)=>{
    if(display==='absent')return;
    const sourceSetup=different??setup;
    const binding=format==='summary'?sourceSetup.providerApprovedSummary:sourceSetup.nativeThinking;
    if(binding?.route.provider===provider&&binding.route.model===model)return binding.source;
  });
  return {resolve,adapters};
}

test('exact ChatGPT model follows installed tools configuration and preserves connection state',()=>{
  const regular=installed(false).resolve;
  const review=installed(true).resolve;
  const base={connection:'enabled',chat:'supported',nativeTools:'unsupported',thinking:'supported',
    thinkingDisplay:{format:'summary',availability:'all-turns'}};
  assert.deepEqual(regular(routeId,modelId,'enabled'),base);
  const enabled=review(routeId,modelId,'enabled');
  const disabled=review(routeId,modelId,'disabled');
  assert.deepEqual(enabled,{...base,nativeTools:'supported'});
  assert.deepEqual(disabled,{...enabled,connection:'disabled'});
  assert.equal(mastraProviderMeetsRequirements(enabled,['chat','nativeTools']),true);
  assert.equal(mastraProviderMeetsRequirements(disabled,['chat','nativeTools']),false);
  assert.equal(mastraProviderMeetsRequirements(regular(routeId,modelId,'enabled'),['nativeTools']),false);
  assert.deepEqual(review(routeId,'gpt-6.1-sol','enabled'),{
    connection:'enabled',chat:'supported',nativeTools:'unsupported',thinking:'unsupported',
  });
});

test('Thinking requires the actual mounted display source and exact qualified model',()=>{
  for(const display of ['absent','different'] as const){
    assert.deepEqual(installed(true,display).resolve(routeId,modelId,'enabled'),{
      connection:'enabled',chat:'supported',nativeTools:'supported',thinking:'unsupported',
    });
  }
  const resolve=installed(true).resolve;
  assert.deepEqual(resolve('mastra-api:zai-coding-plan','glm-5.3-flash','enabled'),{
    connection:'enabled',chat:'supported',nativeTools:'supported',thinking:'supported',
    thinkingDisplay:{format:'reasoning',availability:'all-turns'},
  });
  assert.deepEqual(resolve('mastra-api:zai','glm-5.3-flash','enabled'),{
    connection:'enabled',chat:'supported',nativeTools:'supported',thinking:'unsupported',
  });
});

test('unknown identities and alternate endpoints cannot borrow installed capability facts',()=>{
  const {resolve,adapters}=installed(true);
  const unknown={connection:'enabled',chat:'unverified',nativeTools:'unverified',thinking:'unverified'};
  assert.deepEqual(resolve(routeId,'fictional-model','enabled'),unknown);
  assert.deepEqual(resolve('fictional-route',modelId,'enabled'),unknown);
  assert.deepEqual(resolve(routeId,modelId,'enabled','https://fictional.invalid/v1'),{...unknown,chat:'supported'});
  assert.deepEqual(resolve('custom-openai-compatible',modelId,'enabled','https://fictional.invalid/v1'),
    {...unknown,chat:'supported'});
  const otherModel=adapters.get('mastra-api:zai')?.models.find(model=>model.id!=='glm-5.3-flash');
  assert.ok(otherModel);
  assert.deepEqual(resolve('mastra-api:zai',otherModel.id,'enabled'),{...unknown,chat:'supported'});
});

test('both actual owner setup modes preserve the accepted provider auth and model catalog',()=>{
  for(const allowPlanBuilder of [false,true]){
    const {adapters}=installed(allowPlanBuilder);
    const catalog=Array.from(adapters.values()).map(adapter=>({id:adapter.routeId,label:adapter.label??null,
      authorization:adapter.authorization??'api-key',customEndpoint:!!adapter.normalizeEndpoint,
      probesWithModel:!!adapter.probesWithModel,models:adapter.models.map(model=>({id:model.id,thinking:model.thinking??null}))}));
    assert.equal(catalog.length,317);
    assert.equal(createHash('sha256').update(JSON.stringify(catalog)).digest('hex'),
      '1622b360fad8baa96bb9797e6aaccc95f20cb4793838807f6c0fd1df428a1e25');
  }
});
