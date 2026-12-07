import {prepareMastraRouterModelFactory, type MastraProductAgentConfig} from '@victframework/mastra';

type ModelPin=Parameters<MastraProductAgentConfig['modelFactory']>[0];

export const OPENAI_API_ROUTE='openai-api';
const PROVIDER='openai';
const MODELS=Object.freeze(['gpt-4.1-mini','gpt-4.1','gpt-5-mini'] as const);
const ROUTER_CREDENTIAL='TORI_OWNER_OPENAI_API_KEY';
const hasModel=(modelId:string)=>MODELS.some(id=>id===modelId);
const isApiKey=(value:string)=>/^sk-[A-Za-z0-9_-]+$/.test(value);

/** Separate from ChatGPT-plan OAuth. The provider endpoint is never user supplied. */
export function createOpenAiApiProvider({request=globalThis.fetch}:Readonly<{request?:typeof fetch}>={}){
  return Object.freeze({
    routeId:OPENAI_API_ROUTE,
    providerId:PROVIDER,
    models:Object.freeze(MODELS.map(id=>Object.freeze({id}))),
    async probe(modelId:string,secret:string){
      if(!hasModel(modelId))return 'unsupported' as const;
      if(!isApiKey(secret))return 'invalid-credential' as const;
      try{
        const response=await request('https://api.openai.com/v1/models/'+encodeURIComponent(modelId),{
          headers:{Authorization:'Bearer '+secret,Accept:'application/json'},
          redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10_000),
        });
        if(response.status===401||response.status===403)return 'invalid-credential' as const;
        if(response.status===404)return 'unsupported' as const;
        if(!response.ok)return 'unavailable' as const;
        const body=await response.json() as {id?:unknown}|null;
        return body?.id===modelId?'passed' as const:'unavailable' as const;
      }catch{return 'unavailable' as const;}
    },
    async prepare(modelId:string,secret:string,pin:ModelPin){
      if(!hasModel(modelId)||!isApiKey(secret)||pin.provider!==PROVIDER||
         pin.routerModel!==PROVIDER+'/'+modelId||pin.providerCredentialVar!==undefined)
        throw new Error('TORI_OPENAI_API_MODEL_UNAVAILABLE');
      // The router takes a named credential port; map this turn's already
      // resolved vault entry into a private, single-model binding. The alias
      // and the key are not part of the app declaration or conversation.
      const routerPin={...pin,providerCredentialVar:ROUTER_CREDENTIAL};
      const bind=await prepareMastraRouterModelFactory({
        pin:routerPin,
        connection:{providerId:PROVIDER,credentialReference:ROUTER_CREDENTIAL,enabled:true,allowedModels:[modelId]},
        credentials:{async get(name){return name===ROUTER_CREDENTIAL?secret:undefined;}},
      });
      return bind(routerPin);
    },
  });
}
