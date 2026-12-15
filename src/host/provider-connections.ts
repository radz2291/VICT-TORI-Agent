
import type { MastraProviderCapabilityDecision } from '@victframework/mastra';
import {SettingsError,type createOwnerSettings} from '../settings/owner-settings.ts';

type Settings=Pick<ReturnType<typeof createOwnerSettings>,
  'catalog'|'view'|'add'|'test'|'setEnabled'|'setModels'|'rotate'|'remove'|'setDefault'>;

const fields={
  add:['label','routeId','modelIds','secret'],
  'add-custom':['label','routeId','modelId','endpoint','secret'],
  test:['connectionId','modelId'],
  'set-enabled':['connectionId','enabled'],
  'set-models':['connectionId','modelIds'],
  rotate:['connectionId','secret'],
  remove:['connectionId'],
  'set-default':['selection'],
} as const;
type Operation=keyof typeof fields;
const invalid=()=>new SettingsError('TORI_SETTINGS_INVALID');

export function createProviderConnectionsPort(settings:Settings, options:Readonly<{
  consentRouteIds?:readonly string[];
  resolveCapabilities?:(connection:Awaited<ReturnType<Settings['view']>>['connections'][number],modelId:string)=>MastraProviderCapabilityDecision;
}>={}){
  const consentRoutes=new Set(options.consentRouteIds);
  if([...consentRoutes].some(id=>!settings.catalog().routes.some(route=>route.id===id)))throw invalid();
  async function requireManualConnection(id:string){
    const connection=(await settings.view()).connections.find(item=>item.id===id);
    if(connection&&consentRoutes.has(connection.routeId))throw invalid();
  }
  function project(state:Awaited<ReturnType<Settings['view']>>){
    const {routes,modes}=settings.catalog();
    return {
      revision:state.revision,
      routes:routes.map(({id,models,label,probesWithModel,customEndpoint})=>({id,...(label?{label}:{}),...(probesWithModel?{probesWithModel}:{}),...(customEndpoint?{customEndpoint}:{}),models:models.map(({id,thinking,purpose,admission})=>({id,thinking,...(purpose?{purpose}:{}),...(admission?{admission}:{})})),
        ...(consentRoutes.has(id)?{authorization:'sign-in' as const}:{})})),
      modes:modes.map(({id,capabilities})=>({id,capabilities:capabilities.map(({capabilityId,capabilityRevision})=>({capabilityId,capabilityRevision}))})),
      connections:state.connections.map(connection=>{
        const {id,revision,label,routeId,enabled,modelIds,endpoint}=connection;
        const capabilities=options.resolveCapabilities&&Object.fromEntries(
          modelIds.map(modelId=>[modelId,options.resolveCapabilities!(connection,modelId)]));
        return {id,revision,label,routeId,enabled,modelIds,...(endpoint?{endpoint}:{}),...(capabilities?{capabilities}:{})};
      }),
      ...(state.defaultSelection?{defaultSelection:{
        connectionId:state.defaultSelection.connectionId,modelId:state.defaultSelection.modelId,
        modeId:state.defaultSelection.modeId,thinking:state.defaultSelection.thinking,
        tools:state.defaultSelection.tools.map(({capabilityId,capabilityRevision})=>({capabilityId,capabilityRevision})),
      }}:{}),
    };
  }
  const view=async()=>project(await settings.view());
  return {view,
    /** Server-only after the provider driver's app-specific consent and catalog
     * checks. Never call through a request parsed as a settings mutation. */
    async recordConsentedConnection(expectedRevision:number,input:Readonly<{
      routeId:string;label:string;modelIds:readonly string[];protectedGrant:string;
    }>){
      if(!consentRoutes.has(input.routeId))throw invalid();
      const {protectedGrant,...metadata}=input;
      return project(await settings.add(expectedRevision,metadata,protectedGrant));
    },
    async mutate(raw:unknown){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw invalid();
    const args=raw as Record<string,unknown>;
    const {action,revision}=args;
    if(typeof action!=='string'||!Object.hasOwn(fields,action)||typeof revision!=='number'||
      !Number.isSafeInteger(revision)||revision<0)throw invalid();
    const expected=fields[action as Operation];
    if(Object.keys(args).length!==expected.length+2||expected.some(field=>!Object.hasOwn(args,field)))throw invalid();
    const string=(key:string)=>{const value=args[key];if(typeof value!=='string')throw invalid();return value};
    switch(action as Operation){
      case 'add': {
        const routeId=string('routeId');
        if(consentRoutes.has(routeId))throw invalid();
        return {view:project(await settings.add(revision,{label:args.label,routeId,modelIds:args.modelIds},args.secret))};
      }
      case 'add-custom': {
        const routeId=string('routeId');
        if(consentRoutes.has(routeId)||!settings.catalog().routes.some(route=>route.id===routeId&&route.customEndpoint))throw invalid();
        return {view:project(await settings.add(revision,{label:args.label,routeId,modelIds:[string('modelId')],endpoint:string('endpoint')},args.secret))};
      }
      case 'test': {
        const check=await settings.test(revision,string('connectionId'),string('modelId'));
        return {view:await view(),check};
      }
      case 'set-enabled': {
        if(typeof args.enabled!=='boolean')throw invalid();
        return {view:project(await settings.setEnabled(revision,string('connectionId'),args.enabled))};
      }
      case 'set-models': {
        const id=string('connectionId');await requireManualConnection(id);
        return {view:project(await settings.setModels(revision,id,args.modelIds))};
      }
      case 'rotate': {
        const id=string('connectionId');await requireManualConnection(id);
        return {view:project(await settings.rotate(revision,id,args.secret))};
      }
      case 'remove': {
        const outcome=await settings.remove(revision,string('connectionId'));
        return {view:project(outcome.settings),cleanup:outcome.cleanup};
      }
      case 'set-default': return {view:project(await settings.setDefault(revision,args.selection))};
    }
  }};
}
export type ProviderConnectionsPort=ReturnType<typeof createProviderConnectionsPort>;
