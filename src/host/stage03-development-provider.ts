import {createMastraApiCatalogAdapters} from './mastra-api-catalog.ts';

/** The same exact route already admitted by the Stage 01 isolated GLM lane.
 * This opt-in loads no secret, connects no account and makes no request. */
export const stage03DevelopmentGlm=Object.freeze({routeId:'mastra-api:zai-coding-plan',providerId:'zai-coding-plan',modelId:'glm-5.3-flash'});

export function stage03DevelopmentProvider(){
  const adapters=createMastraApiCatalogAdapters()
    .filter(adapter=>adapter.routeId===stage03DevelopmentGlm.routeId&&adapter.providerId===stage03DevelopmentGlm.providerId)
    .flatMap(adapter=>{
      const models=adapter.models.filter(model=>model.id===stage03DevelopmentGlm.modelId);
      return models.length===1?[{...adapter,models}]:[];
    });
  if(adapters.length!==1)throw Error('TORI_EXACT_DEVELOPMENT_ROUTE_UNAVAILABLE');
  return adapters[0]!;
}
