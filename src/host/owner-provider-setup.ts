import {getMastraZaiCodingPlanReasoning} from '@victframework/mastra';
import type {OwnerProviderAdapter} from './native-fixture.ts';
import {createMastraApiCatalogAdapters} from './mastra-api-catalog.ts';
import {createCustomProviderAdapter} from './custom-provider.ts';
import {createQualifiedPlanSummaryProvider} from './qualified-plan-summary.ts';

/** The accepted owner catalog combines the installed Mastra registry with the
 * existing custom endpoint and app-specific ChatGPT consent ports. */
export function createOwnerProviderAdapters(plan:OwnerProviderAdapter,nativeThinking?:ReturnType<typeof getMastraZaiCodingPlanReasoning>){
  return [createCustomProviderAdapter(),...createMastraApiCatalogAdapters(nativeThinking),plan];
}

export function createOwnerProviderSetup(allowPlanBuilder = false){
  const {provider,providerApprovedSummary}=createQualifiedPlanSummaryProvider(allowPlanBuilder);
  const nativeThinking=getMastraZaiCodingPlanReasoning();
  return {provider,providerApprovedSummary,adapters:createOwnerProviderAdapters(provider.adapter,nativeThinking),nativeThinking};
}
