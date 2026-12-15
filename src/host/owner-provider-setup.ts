import {getMastraZaiCodingPlanReasoning} from '@victframework/mastra';
import {createMastraApiCatalogAdapters} from './mastra-api-catalog.ts';
import {createCustomProviderAdapter} from './custom-provider.ts';
import {createQualifiedPlanSummaryProvider} from './qualified-plan-summary.ts';

export function createOwnerProviderAdapters<Plan extends {routeId:string}>(
  plan:Plan,nativeThinking?:ReturnType<typeof getMastraZaiCodingPlanReasoning>,
){
  return [createCustomProviderAdapter(),...createMastraApiCatalogAdapters(nativeThinking),plan];
}

/** Ordinary owner setup uses the installed registry and the existing app-specific consent. */
export function createOwnerProviderSetup(options:Readonly<{allowPlan?:boolean}>={}){
  const {provider,providerApprovedSummary}=createQualifiedPlanSummaryProvider({requireTurnAuthorization:true});
  const nativeThinking=getMastraZaiCodingPlanReasoning();
  const enabled=options.allowPlan!==false;
  const plan=enabled?provider.adapter:Object.freeze({...provider.adapter,
    describeModel:()=>undefined,
    probe:async()=> 'unavailable' as const,
    prepare:()=>{throw Error('TORI_CHATGPT_PLAN_HOST_ID_UNAVAILABLE');},
  });
  return {provider,providerApprovedSummary:enabled?providerApprovedSummary:undefined,
    adapters:createOwnerProviderAdapters(plan,nativeThinking),nativeThinking};
}
