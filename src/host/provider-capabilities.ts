import {EMBEDDING_MODELS} from '@mastra/core/llm';
import {
  createMastraProviderCapabilityResolver,
  type MastraProviderConnectionState,
  type MastraProviderTransportCapabilities,
  type MastraProviderSummarySource,
} from '@victframework/mastra';

export type InstalledModelCapabilities=MastraProviderTransportCapabilities & Readonly<{
  thinkingSource?:MastraProviderSummarySource;
}>;
type Adapter = Readonly<{
  providerId:string;
  models:readonly {id:string;admission?:'unsupported-id'}[];
  normalizeEndpoint?:unknown;
  describeModel?(modelId:string):InstalledModelCapabilities|undefined;
}>;

/** Only purpose observed in the exact native package; unknown is never inferred
 * from a model name, a gateway alias, or registry membership. */
const nativeEmbeddingModels = new Set(EMBEDDING_MODELS.map(({provider,id})=>JSON.stringify([provider,id])));
export function classifyProviderModelPurpose(providerId:string,modelId:string):'embedding'|'unknown' {
  return nativeEmbeddingModels.has(JSON.stringify([providerId,modelId]))?'embedding':'unknown';
}

/** Snapshot exact installed adapter descriptors once for both admission and Settings. */
export function createProviderCapabilityProjection(
  adapters:ReadonlyMap<string,Adapter>,
  displaySource:(providerId:string,modelId:string,format:'summary'|'reasoning')=>MastraProviderSummarySource|undefined,
){
  const evidence=Array.from(adapters).flatMap(([routeId,adapter])=>adapter.models.flatMap(({id:modelId})=>{
    const capabilities=adapter.describeModel?.(modelId);
    if(!capabilities)return [];
    const {nativeTools,thinking,thinkingSource}=capabilities;
    const providerId=adapter.providerId;
    const boundThinking=thinking&&thinking!=='unsupported'&&
      (!thinkingSource||displaySource(providerId,modelId,thinking.format)!==thinkingSource)
      ?'unsupported' as const:thinking;
    return [{nativeTools,thinking:boundThinking,routeId,providerId,modelId}];
  }));
  const resolve=createMastraProviderCapabilityResolver(evidence);
  const qualifiedChat=new Set(evidence.map(({routeId,modelId})=>JSON.stringify([routeId,modelId])));
  return (routeId:string,modelId:string,connection:MastraProviderConnectionState,endpoint?:string)=>{
    const adapter=adapters.get(routeId),providerId=adapter?.providerId??'';
    const exact=adapter?.models.find(model=>model.id===modelId);
    const unsupportedId=exact?.admission==='unsupported-id';
    const chatRegistered=!!adapter&&(adapter.normalizeEndpoint?!!endpoint:!!exact&&!unsupportedId);
    const isEmbedding=chatRegistered&&!endpoint&&classifyProviderModelPurpose(providerId,modelId)==='embedding';
    const decision=resolve({routeId,providerId,modelId,connection,customEndpoint:!!endpoint,
      chatRegistered:chatRegistered&&!isEmbedding});
    if(isEmbedding||unsupportedId)return {...decision,chat:'unsupported' as const};
    // Registry membership permits an explicit plain-text candidate attempt;
    // it is not transport evidence. Unknown optional axes do not demote
    // the installed, independently qualified text lanes.
    if(!chatRegistered||endpoint||!qualifiedChat.has(JSON.stringify([routeId,modelId])))
      return {...decision,chat:'unverified' as const};
    return decision;
  };
}
