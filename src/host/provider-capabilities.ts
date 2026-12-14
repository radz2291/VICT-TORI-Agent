import {
  createMastraProviderCapabilityResolver,
  type MastraProviderCapabilityEvidence,
  type MastraProviderConnectionState,
} from '@victframework/mastra';
import {stage04ChatGptPlan} from './qualified-plan-summary.ts';
import {PLAN_MODEL_PREFERENCE} from './plan-model-selection.ts';
import {stage03DevelopmentGlm,stage04StandardZai} from './stage03-development-provider.ts';

/** Installed route evidence. A catalogue entry alone supplies only a chat transport. */
const evidence: readonly MastraProviderCapabilityEvidence[] = [
  {...stage04StandardZai,nativeTools:'supported',thinking:'unsupported'},
  {...stage03DevelopmentGlm,nativeTools:'supported',thinking:{format:'reasoning',availability:'tool-free'}},
  {...stage04ChatGptPlan,nativeTools:'supported',thinking:{format:'summary',availability:'all-turns'}},
  {...stage04ChatGptPlan,modelId:PLAN_MODEL_PREFERENCE[1],nativeTools:'unsupported',thinking:'unsupported'},
];
const resolve = createMastraProviderCapabilityResolver(evidence);
type Adapter = Readonly<{providerId:string;models:readonly {id:string}[];normalizeEndpoint?:unknown}>;
export function resolveProviderCapabilities(
  adapter:Adapter|undefined, routeId:string, modelId:string, connection:MastraProviderConnectionState, endpoint?:string,
){
  return resolve({
    routeId,providerId:adapter?.providerId??'',modelId,connection,customEndpoint:!!endpoint,
    chatRegistered:!!adapter&&(adapter.normalizeEndpoint?!!endpoint:adapter.models.some(model=>model.id===modelId)),
  });
}
