import {
  createMastraChatGPTPlanModelAdapter,
  createMastraProviderSummarySource,
  MASTRA_ADAPTER_REVISION,
  type MastraProviderSummaryPart,
} from '@victframework/mastra';
import { createChatGptPlanProvider } from './chatgpt-plan-provider.ts';
import { PLAN_MODEL_PREFERENCE, PLAN_PROVIDER_ID } from './plan-model-selection.ts';

/** Only the Stage 01 qualified ChatGPT route supplies this display source.
 * The installed provider verifies summary provenance; no Tori event decoder. */
export function createQualifiedPlanSummaryProvider(options:Readonly<{requireTurnAuthorization?:boolean}> = {}) {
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
    requireTurnAuthorization: options.requireTurnAuthorization,
    modelAdapter: createMastraChatGPTPlanModelAdapter({
      summary: {modelId:route.model,source},
    }),
  });
  return { provider, providerApprovedSummary: Object.freeze({ route, source }) };
}
