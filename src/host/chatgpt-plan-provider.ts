import { createMastraChatGPTPlanModelAdapter, type createMastraChatGPTPlanTextModel } from '@victframework/mastra';
import { createChatGptPlanAuth, type PlanCredentials } from './chatgpt-plan-auth.ts';
import { PLAN_MODEL_PREFERENCE, PLAN_PROVIDER_ID } from './plan-model-selection.ts';

export const PLAN_SIGN_IN_ROUTE='chatgpt-plan';
const MODELS=Object.freeze([...PLAN_MODEL_PREFERENCE]);
const modelSupported=(id:unknown):id is (typeof MODELS)[number]=>MODELS.some(model=>model===id);
const tokenText=(value:unknown):value is string=>
  typeof value==='string' && value.length<=16384 && /^[!-~]+$/.test(value);

function eligibleModels(catalog:unknown){
  if(!Array.isArray(catalog))throw new Error('TORI_PLAN_MODEL_LIST_UNAVAILABLE');
  return MODELS.filter(id=>catalog.some(row=>row&&typeof row==='object'&&row.slug===id&&row.visibility==='list'));
}

function unpack(secret:string,modelId:string,now:()=>number){
  try{
    const data=JSON.parse(secret) as {schema?:unknown;token?:unknown;expiresAt?:unknown;models?:unknown};
    if(data.schema!=='tori.chatgpt-plan-grant@1'||!tokenText(data.token)||typeof data.expiresAt!=='number'||
      !Number.isSafeInteger(data.expiresAt)||data.expiresAt<=now()+5000||
      !Array.isArray(data.models)||!data.models.every(modelSupported)||!data.models.includes(modelId))return;
    return {token:data.token,expiresAt:data.expiresAt};
  }catch{return;}
}

/** A route lists bridge-supported models, never a preselected provider/model.
 * The verified grant further restricts the account's eligible model IDs. */
export function createChatGptPlanProvider(options:Readonly<{
  now?:()=>number;
  request?:typeof fetch;
  auth?:Pick<ReturnType<typeof createChatGptPlanAuth>,'start'>;
  createModel?:typeof createMastraChatGPTPlanTextModel;
  modelAdapter?:ReturnType<typeof createMastraChatGPTPlanModelAdapter>;
  requireTurnAuthorization?:boolean;
}>={}){
  const now=options.now??Date.now;
  const request=options.request??globalThis.fetch;
  const auth=options.auth??createChatGptPlanAuth();
  if(options.createModel&&options.modelAdapter)throw Error('TORI_PLAN_ADAPTER_AMBIGUOUS');
  const modelAdapter=options.modelAdapter??(options.createModel?undefined:createMastraChatGPTPlanModelAdapter());
  const factory=options.createModel??modelAdapter?.prepare;
  if(typeof factory!=='function')throw new Error('TORI_NATIVE_PLAN_PACKAGE_REQUIRED');

  async function confirmCatalog(grant:PlanCredentials){
    if(grant.expiresAt<=now()+5000||!tokenText(grant.accessToken)||
      !grant.scopes.includes('chatgpt.tokens.use.direct')||!grant.scopes.includes('resource.invoke'))
      throw new Error('TORI_PLAN_CONSENT_UNAVAILABLE');
    const response=await request('https://api.openai.com/v1/models',{
      headers:{Authorization:'Bearer '+grant.accessToken,Accept:'application/json'},
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10_000),
    });
    if(!response.ok)throw new Error('TORI_PLAN_MODEL_LIST_UNAVAILABLE');
    const body=await response.json() as {models?:unknown}|null;
    const modelIds=eligibleModels(body?.models);
    if(!modelIds.length||grant.expiresAt<=now()+5000)throw new Error('TORI_PLAN_MODEL_UNAVAILABLE');
    // Only the server writes this short-lived grant to the existing encrypted vault.
    // No refresh token is retained by this initial connection path.
    return {routeId:PLAN_SIGN_IN_ROUTE,label:'ChatGPT plan',modelIds,protectedGrant:JSON.stringify({
      schema:'tori.chatgpt-plan-grant@1',token:grant.accessToken,expiresAt:grant.expiresAt,models:modelIds,
    })};
  }
  return {
    adapter:Object.freeze({
      routeId:PLAN_SIGN_IN_ROUTE,providerId:PLAN_PROVIDER_ID,authorization:'sign-in' as const,
      models:Object.freeze(MODELS.map(id=>Object.freeze({id}))),
      ...(modelAdapter?{describeModel:(id:string)=>modelSupported(id)?modelAdapter.describeModel(id):undefined}:{}),
      async probe(modelId:string,secret:string){
        const grant=unpack(secret,modelId,now);
        if(!grant)return 'invalid-credential' as const;
        try{
          const response=await request('https://api.openai.com/v1/models',{
            headers:{Authorization:'Bearer '+grant.token,Accept:'application/json'},
            redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10_000),
          });
          if(response.status===401||response.status===403)return 'invalid-credential' as const;
          if(!response.ok)return 'unavailable' as const;
          const body=await response.json() as {models?:unknown}|null;
          return eligibleModels(body?.models).some(id=>id===modelId)?'passed' as const:'unsupported' as const;
        }catch{return 'unavailable' as const;}
      },
      prepare(modelId:string,secret:string,_pin?:unknown,_endpoint?:string,authorizes?:()=>Promise<boolean>){
        const grant=unpack(secret,modelId,now);
        if(!grant||(options.requireTurnAuthorization&&!authorizes))throw new Error('TORI_PLAN_CONSENT_EXPIRED_OR_UNAVAILABLE');
        return factory({modelId,async resolveAccessToken(signal){
          signal?.throwIfAborted();
          if(authorizes){
            let permitted=false;try{permitted=await authorizes();}catch{/* fail closed */}
            if(!permitted)throw new Error('TORI_PLAN_CONSENT_EXPIRED_OR_UNAVAILABLE');
          }
          signal?.throwIfAborted();
          if(grant.expiresAt<=now()+5000)throw new Error('TORI_PLAN_CONSENT_EXPIRED_OR_UNAVAILABLE');
          return grant.token;
        }});
      },
    }),
    start(input:{hostId:string;redirectUri:string}){
      const attempt=auth.start(input);
      return {
        authorizationUrl:attempt.authorizationUrl,cancel:()=>attempt.cancel(),
        async finish(callbackUrl:string){ return await confirmCatalog(await attempt.complete(callbackUrl)); },
      };
    },
  };
}
