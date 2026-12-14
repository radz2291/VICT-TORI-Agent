import {
  createMastraChatGPTPlanTextModel,
  createMastraProviderSummarySource,
  MASTRA_ADAPTER_REVISION,
  type MastraProviderSummaryPart,
} from '@victframework/mastra';
import { createChatGptPlanProvider, PLAN_SIGN_IN_ROUTE } from './chatgpt-plan-provider.ts';
import { PLAN_MODEL_PREFERENCE, PLAN_PROVIDER_ID } from './plan-model-selection.ts';

export const stage04ChatGptPlan = Object.freeze({
  routeId: PLAN_SIGN_IN_ROUTE, providerId: PLAN_PROVIDER_ID, modelId: PLAN_MODEL_PREFERENCE[0],
});

/** Only the Stage 01 qualified ChatGPT route supplies this display source.
 * The installed provider verifies summary provenance; no Tori event decoder. */
export function createQualifiedPlanSummaryProvider(allowBuilderTools = false) {
  const route = Object.freeze({
    provider: PLAN_PROVIDER_ID,
    model: PLAN_MODEL_PREFERENCE[0],
    endpoint: 'https://api.openai.com/v1/responses',
    adapterRevision: MASTRA_ADAPTER_REVISION,
    configurationRevision: 'tori.qualify.openai-responses.provider-summary.r1',
  });
  const source = createMastraProviderSummarySource({
    route,
    displayEvidenceId: 'tori.stage01.live-qualification-only',
    decode: part => part as MastraProviderSummaryPart,
  });
  const provider = createChatGptPlanProvider({
    requireTurnAuthorization: allowBuilderTools,
    createModel: options => createMastraChatGPTPlanTextModel({
      ...options,
      ...(options.modelId === route.model ? { summarySource: source, allowNamespacedTools: allowBuilderTools } : {}),
    }),
  });
  return { provider, providerApprovedSummary: Object.freeze({ route, source }) };
}
