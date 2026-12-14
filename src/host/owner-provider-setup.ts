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
export function createOwnerProviderSetup(){
  const {provider,providerApprovedSummary}=createQualifiedPlanSummaryProvider({requireTurnAuthorization:true});
  const nativeThinking=getMastraZaiCodingPlanReasoning();
  return {provider,providerApprovedSummary,adapters:createOwnerProviderAdapters(provider.adapter,nativeThinking),nativeThinking};
}
