import type { MastraProviderCapabilityDecision } from '@victframework/mastra';

export type Thinking = 'off' | 'on' | 'low' | 'medium' | 'high';
export type Capability = Readonly<{capabilityId: string; capabilityRevision: string}>;
export type ConnectionSelection = Readonly<{
  connectionId: string; modelId: string; modeId: string; tools: readonly Capability[]; thinking?: Thinking;
}>;
export interface ProviderConnectionsView {
  readonly revision: number;
  readonly canSignIn?:boolean;
  readonly routes: readonly Readonly<{id: string; label?:string; probesWithModel?:boolean; customEndpoint?:boolean; authorization?:'sign-in'; models: readonly Readonly<{id: string; purpose?:'embedding'|'unknown'; admission?:'unsupported-id'; thinking?: readonly Thinking[]}>[]}>[];
  readonly modes: readonly Readonly<{id: string; capabilities: readonly Capability[]}>[];
  readonly connections: readonly Readonly<{id: string; revision: number; label: string; routeId: string; enabled: boolean; modelIds: readonly string[]; endpoint?:string; capabilities?:Readonly<Record<string,MastraProviderCapabilityDecision>>}>[];
  readonly defaultSelection?: ConnectionSelection;
}
export type ProviderConnectionAction =
  | {action: 'add-custom'; label:string; routeId:string; modelId:string; endpoint:string; secret:string}
  | {action: 'add'; label: string; routeId: string; modelIds: readonly string[]; secret: string}
  | {action: 'test'; connectionId: string; modelId: string}
  | {action: 'set-enabled'; connectionId: string; enabled: boolean}
  | {action: 'set-models'; connectionId: string; modelIds: readonly string[]}
  | {action: 'rotate'; connectionId: string; secret: string}
  | {action: 'remove'; connectionId: string}
  | {action: 'set-default'; selection: ConnectionSelection};

export interface ProviderMutationResult {
  readonly view: ProviderConnectionsView;
  readonly check?: 'passed' | 'invalid-credential' | 'unsupported' | 'unavailable';
  readonly cleanup?: 'completed' | 'pending';
}

export interface ProviderConnectionsPort {
  read(): Promise<ProviderConnectionsView | undefined>;
  beginSignIn?():Promise<string>;
  mutate(revision: number, action: ProviderConnectionAction): Promise<ProviderMutationResult>;
}

export function createProviderConnectionsPort(onDisconnect: () => void): ProviderConnectionsPort {
  const endpoint = '/api/environment/connections';
  const options: RequestInit = {credentials:'same-origin',cache:'no-store',redirect:'error'};
  const fail = (response: Response): never => {
    if (response.status === 401) onDisconnect();
    throw new Error(response.status === 409 ? 'Provider settings changed' : 'Provider settings unavailable');
  };
  return {
    async beginSignIn(){
      const response=await fetch(endpoint+'/sign-in',{...options,method:'POST'});
      if(!response.ok)return fail(response);
      const body=await response.json() as {authorizationUrl?:string};
      const url=new URL(body.authorizationUrl??'');
      if(url.origin!=='https://auth.openai.com'||url.pathname!=='/api/accounts/authorize')throw new Error('Provider sign-in unavailable');
      return url.href;
    },
    async read() {
      const response = await fetch(endpoint, options);
      if (response.status === 404) return undefined;
      if (!response.ok) return fail(response);
      return await response.json() as ProviderConnectionsView;
    },
    async mutate(revision, action) {
      // Encode the discriminated union's fields only. Nothing is added to storage
      // or error text. The host still validates the whitelist and exact revision.
      let fields: ProviderConnectionAction;
      switch (action.action) {
        case 'add-custom': fields={action:action.action,label:action.label,routeId:action.routeId,modelId:action.modelId,endpoint:action.endpoint,secret:action.secret}; break;
        case 'add': fields={action:'add',label:action.label,routeId:action.routeId,modelIds:action.modelIds,secret:action.secret}; break;
        case 'test': fields={action:'test',connectionId:action.connectionId,modelId:action.modelId}; break;
        case 'set-enabled': fields={action:'set-enabled',connectionId:action.connectionId,enabled:action.enabled}; break;
        case 'set-models': fields={action:'set-models',connectionId:action.connectionId,modelIds:action.modelIds}; break;
        case 'rotate': fields={action:'rotate',connectionId:action.connectionId,secret:action.secret}; break;
        case 'remove': fields={action:'remove',connectionId:action.connectionId}; break;
        case 'set-default': {
          const {connectionId,modelId,modeId,tools,thinking}=action.selection;
          fields={action:'set-default',selection:{connectionId,modelId,modeId,
            tools:tools.map(({capabilityId,capabilityRevision})=>({capabilityId,capabilityRevision})),
            ...(thinking === undefined ? {} : {thinking})}};
          break;
        }
      }
      const response = await fetch(endpoint, {
        ...options,method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...fields,revision}),
      });
      if (!response.ok) return fail(response);
      return await response.json() as ProviderMutationResult;
    },
  };
}
