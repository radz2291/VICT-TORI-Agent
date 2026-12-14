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
  models:readonly {id:string}[];
  normalizeEndpoint?:unknown;
  describeModel?(modelId:string):InstalledModelCapabilities|undefined;
}>;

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
  return (routeId:string,modelId:string,connection:MastraProviderConnectionState,endpoint?:string)=>{
    const adapter=adapters.get(routeId);
    return resolve({
      routeId,providerId:adapter?.providerId??'',modelId,connection,customEndpoint:!!endpoint,
      chatRegistered:!!adapter&&(adapter.normalizeEndpoint?!!endpoint:adapter.models.some(model=>model.id===modelId)),
    });
  };
}
