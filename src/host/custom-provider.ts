import {
  checkMastraCompatibleModel, CUSTOM_OPENAI_COMPATIBLE_PROVIDER, normalizeMastraCompatibleEndpoint,
  prepareMastraCompatibleModelFactory, type MastraProductAgentConfig,
} from '@victframework/mastra';

type Pin=Parameters<MastraProductAgentConfig['modelFactory']>[0];

export function createCustomProviderAdapter(){
  const providerId=CUSTOM_OPENAI_COMPATIBLE_PROVIDER;
  const credentialReference='TORI_OWNER_CUSTOM_API_KEY';
  function binding(modelId:string, secret:string, pin:Pin, endpoint:string|undefined){
    if(!endpoint||pin.provider!==providerId||pin.routerModel!==providerId+'/'+modelId||pin.providerCredentialVar!==undefined)
      throw new Error('TORI_PROVIDER_MODEL_PIN_MISMATCH');
    return {pin:{...pin,providerCredentialVar:credentialReference},
      connection:{enabled:true,endpoint,modelId,credentialReference},
      credentials:{async get(name:string){return name===credentialReference?secret:undefined;}},
    };
  }
  return {routeId:'custom-openai-compatible',providerId,label:'Custom OpenAI-compatible API',
    models:[],probesWithModel:true,normalizeEndpoint:normalizeMastraCompatibleEndpoint,
    async probe(modelId:string,secret:string,endpoint?:string){
      if(!endpoint)return 'unsupported' as const;
      return checkMastraCompatibleModel(binding(modelId,secret,{
        id:'tori-provider-check',revision:'1',provider:providerId,routerModel:providerId+'/'+modelId,
      },endpoint));
    },
    async prepare(modelId:string,secret:string,pin:Pin,endpoint?:string){
      const change=binding(modelId,secret,pin,endpoint);
      const bind=await prepareMastraCompatibleModelFactory(change);
      return bind(change.pin);
    },
  };
}
