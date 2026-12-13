import type {ProviderConnectionsPort} from './provider-connections.ts';
import type {createChatGptPlanProvider} from './chatgpt-plan-provider.ts';

type Begin=Pick<ReturnType<typeof createChatGptPlanProvider>,'start'>['start'];
type Connections=Pick<ProviderConnectionsPort,'view'|'recordConsentedConnection'>;

/** Same in-app host for browser settings and the app-specific loopback redirect.
 * The OAuth implementation owns PKCE, state, nonce and one-time exchange. */
export function createEnvironmentPlanSignIn(options:Readonly<{
  hostId:string;
  connections:Connections|(()=>Connections|undefined);
  begin:Begin;
}>){
  const activeConnections=()=>typeof options.connections==='function'?options.connections():options.connections;
  let pending:Readonly<{attempt:ReturnType<Begin>; isActive:()=>boolean; connections:Connections; revision:number; state:string}>|undefined;
  let generation=0;
  let closed=false;
  return {
    async start(input:Readonly<{origin:string;isActive:()=>boolean}>){
      const connections=activeConnections();
      const isActive=()=>input.isActive()&&connections===activeConnections();
      if(closed||!connections||!isActive())throw new Error('TORI_PLAN_CONNECTION_UNAVAILABLE');
      const version=++generation;
      pending?.attempt.cancel();pending=undefined;
      const view=await connections.view();
      if(closed||version!==generation||!isActive())throw new Error('TORI_PLAN_CONNECTION_UNAVAILABLE');
      const attempt=options.begin({hostId:options.hostId,redirectUri:input.origin+'/auth/callback'});
      const url=new URL(attempt.authorizationUrl);
      if(url.origin!=='https://auth.openai.com'||url.pathname!=='/api/accounts/authorize'){
        attempt.cancel();throw new Error('TORI_PLAN_CONNECTION_UNAVAILABLE');
      }
      const state=url.searchParams.get('state');
      if(!state){attempt.cancel();throw new Error('TORI_PLAN_CONNECTION_UNAVAILABLE');}
      pending={attempt,isActive,connections,revision:view.revision,state};
      return {authorizationUrl:url.href};
    },
    async finish(callbackUrl:string){
      const current=pending;
      if(closed||!current||!current.isActive())return false;
      const url=new URL(callbackUrl);
      const states=url.searchParams.getAll('state');
      if(states.length!==1||states[0]!==current.state)return false;
      pending=undefined;
      const version=generation;
      try{
        const grant=await current.attempt.finish(callbackUrl);
        if(closed||!current.isActive()||generation!==version)return false;
        await current.connections.recordConsentedConnection(current.revision,grant);
        return true;
      }catch{return false;}
      finally{current.attempt.cancel();}
    },
    close(){
      closed=true;generation++;
      pending?.attempt.cancel();pending=undefined;
    },
  };
}
export type EnvironmentPlanSignIn=ReturnType<typeof createEnvironmentPlanSignIn>;
