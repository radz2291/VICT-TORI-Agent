
import {SettingsError,type createOwnerSettings} from '../settings/owner-settings.ts';

type Settings=Pick<ReturnType<typeof createOwnerSettings>,
  'catalog'|'view'|'add'|'test'|'setEnabled'|'setModels'|'rotate'|'remove'|'setDefault'>;

const fields={
  add:['label','routeId','modelIds','secret'],
  test:['connectionId','modelId'],
  'set-enabled':['connectionId','enabled'],
  'set-models':['connectionId','modelIds'],
  rotate:['connectionId','secret'],
  remove:['connectionId'],
  'set-default':['selection'],
} as const;
type Operation=keyof typeof fields;
const invalid=()=>new SettingsError('TORI_SETTINGS_INVALID');

export function createProviderConnectionsPort(settings:Settings){
  function project(state:Awaited<ReturnType<Settings['view']>>){
    const {routes,modes}=settings.catalog();
    return {
      revision:state.revision,
      routes:routes.map(({id,models})=>({id,models:models.map(({id,thinking})=>({id,thinking}))})),
      modes:modes.map(({id,capabilities})=>({id,capabilities:capabilities.map(({capabilityId,capabilityRevision})=>({capabilityId,capabilityRevision}))})),
      connections:state.connections.map(({id,revision,label,routeId,enabled,modelIds})=>({id,revision,label,routeId,enabled,modelIds})),
      ...(state.defaultSelection?{defaultSelection:{
        connectionId:state.defaultSelection.connectionId,modelId:state.defaultSelection.modelId,
        modeId:state.defaultSelection.modeId,thinking:state.defaultSelection.thinking,
        tools:state.defaultSelection.tools.map(({capabilityId,capabilityRevision})=>({capabilityId,capabilityRevision})),
      }}:{}),
    };
  }
  const view=async()=>project(await settings.view());
  return {view,async mutate(raw:unknown){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw invalid();
    const args=raw as Record<string,unknown>;
    const {action,revision}=args;
    if(typeof action!=='string'||!Object.hasOwn(fields,action)||typeof revision!=='number'||
      !Number.isSafeInteger(revision)||revision<0)throw invalid();
    const expected=fields[action as Operation];
    if(Object.keys(args).length!==expected.length+2||expected.some(field=>!Object.hasOwn(args,field)))throw invalid();
    const string=(key:string)=>{const value=args[key];if(typeof value!=='string')throw invalid();return value};
    switch(action as Operation){
      case 'add': return {view:project(await settings.add(revision,{
        label:args.label,routeId:args.routeId,modelIds:args.modelIds,
      },args.secret))};
      case 'test': {
        const check=await settings.test(revision,string('connectionId'),string('modelId'));
        return {view:await view(),check};
      }
      case 'set-enabled': {
        if(typeof args.enabled!=='boolean')throw invalid();
        return {view:project(await settings.setEnabled(revision,string('connectionId'),args.enabled))};
      }
      case 'set-models': return {view:project(await settings.setModels(revision,string('connectionId'),args.modelIds))};
      case 'rotate': return {view:project(await settings.rotate(revision,string('connectionId'),args.secret))};
      case 'remove': {
        const outcome=await settings.remove(revision,string('connectionId'));
        return {view:project(outcome.settings),cleanup:outcome.cleanup};
      }
      case 'set-default': return {view:project(await settings.setDefault(revision,args.selection))};
    }
  }};
}
export type ProviderConnectionsPort=ReturnType<typeof createProviderConnectionsPort>;
