import {createMastraApiCatalogAdapters} from './mastra-api-catalog.ts';

/** The same exact route already admitted by the Stage 01 isolated GLM lane.
 * This opt-in loads no secret, connects no account and makes no request. */
export const stage03DevelopmentGlm=Object.freeze({routeId:'mastra-api:zai-coding-plan',providerId:'zai-coding-plan',modelId:'glm-5.3-flash'});

export const stage04StandardZai=Object.freeze({routeId:'mastra-api:zai',providerId:'zai',modelId:'glm-5.3-flash'});

export function stage03DevelopmentProvider(route:typeof stage03DevelopmentGlm|typeof stage04StandardZai=stage03DevelopmentGlm){
  const adapters=createMastraApiCatalogAdapters()
    .filter(adapter=>adapter.routeId===route.routeId&&adapter.providerId===route.providerId)
    .flatMap(adapter=>{
      const models=adapter.models.filter(model=>model.id===route.modelId);
      return models.length===1?[{...adapter,models}]:[];
    });
  if(adapters.length!==1)throw Error('TORI_EXACT_DEVELOPMENT_ROUTE_UNAVAILABLE');
  return adapters[0]!;
}
