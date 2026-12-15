import { checkMastraRouterModel, listMastraRouterProviders, prepareMastraRouterModelFactory,
  describeMastraRouterModelCapabilities, type getMastraZaiCodingPlanReasoning,
  type MastraProductAgentConfig } from '@victframework/mastra';
import { isNativeRegistryModelIdentifier } from '../settings/owner-settings.ts';
import { classifyProviderModelPurpose } from './provider-capabilities.ts';

type ModelPin = Parameters<MastraProductAgentConfig['modelFactory']>[0];

/** Project public package metadata into the existing host-owned adapter registry. */
export function createMastraApiCatalogAdapters(installedThinking?:ReturnType<typeof getMastraZaiCodingPlanReasoning>){
  return listMastraRouterProviders().flatMap(({providerId,label,modelIds})=>{
    const routeId=providerId==='openai'?'openai-api':'mastra-api:'+providerId;
    const models=modelIds.map(id=>{
      const purpose=classifyProviderModelPurpose(providerId,id);
      return {id,purpose,...(!isNativeRegistryModelIdentifier(id)?{admission:'unsupported-id' as const}:{})};
    });
    const chatCandidate=(modelId:string)=>models.some(model=>model.id===modelId&&model.admission!=='unsupported-id'&&model.purpose!=='embedding');
    if(!models.length)return [];
    const credentialReference='TORI_OWNER_PROVIDER_API_KEY';
    function binding(modelId:string,secret:string,pin:ModelPin){
      if(!chatCandidate(modelId)||pin.provider!==providerId||
         pin.routerModel!==providerId+'/'+modelId||pin.providerCredentialVar!==undefined)
        throw new Error('TORI_PROVIDER_MODEL_PIN_MISMATCH');
      return {
        pin:{...pin,providerCredentialVar:credentialReference},
        connection:{providerId,credentialReference,enabled:true,allowedModels:[modelId]},
        credentials:{async get(name:string){return name===credentialReference?secret:undefined;}},
      };
    }
    return [{
      routeId,providerId,label,models,probesWithModel:true,nativeRegistry:true as const,
      describeModel:(modelId:string)=>describeMastraRouterModelCapabilities(providerId,modelId,installedThinking),
      async probe(modelId:string,secret:string){
        if(!chatCandidate(modelId))return 'unsupported' as const;
        return checkMastraRouterModel(binding(modelId,secret,{
          id:'tori-provider-check',revision:'1',provider:providerId,routerModel:providerId+'/'+modelId,
        }));
      },
      async prepare(modelId:string,secret:string,pin:ModelPin){
        const selection=binding(modelId,secret,pin);
        const bind=await prepareMastraRouterModelFactory(selection);
        return bind(selection.pin);
      },
    }];
  });
}
