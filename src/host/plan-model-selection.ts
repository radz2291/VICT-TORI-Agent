import { randomUUID } from 'node:crypto';
import type { MastraProductAgentConfig } from '@victframework/mastra';
import type { AppliedVariantRoute } from './execution-variant.ts';

/** Existing app-plan qualification preference, not a provider alias table. */
export const PLAN_MODEL_PREFERENCE=Object.freeze(['gpt-6.2-sol','gpt-6.1-sol'] as const);
export const PLAN_PROVIDER_ID='openai-chatgpt-plan';
const PLAN_ROUTE_ID='chatgpt-plan';

type PlanModel=typeof PLAN_MODEL_PREFERENCE[number];
type ModelFactory=MastraProductAgentConfig['modelFactory'];
type ModelPin=Parameters<ModelFactory>[0];

export type PlanSelectionScope=Readonly<{ ownerActorId:string; profileId:string; behaviorMode:string }>;
type SelectionSnapshot=Readonly<{
  selectionId:string;
  settingsRevision:number;
  policyRevision:string;
  profileId:string;
  behaviorMode:string;
  route:AppliedVariantRoute & Readonly<{modelId:PlanModel}>;
}>;

export type PlanModelSelectionErrorCode=
  'TORI_PLAN_SCOPE_DENIED'|'TORI_PLAN_MODEL_LIST_UNAVAILABLE'|'TORI_PLAN_TEST_MODEL_UNAVAILABLE'|
  'TORI_PLAN_SECOND_MODEL_UNAVAILABLE'|'TORI_PLAN_MODEL_UNAVAILABLE'|'TORI_PLAN_SELECTION_STALE'|
  'TORI_PLAN_CONSENT_EXPIRED'|'TORI_PLAN_MODEL_PIN_MISMATCH'|'TORI_PLAN_MODEL_FACTORY_UNAVAILABLE';

export class PlanModelSelectionError extends Error {
  readonly code:PlanModelSelectionErrorCode;
  constructor(code:PlanModelSelectionErrorCode) {
    super(code);
    this.name='PlanModelSelectionError';
    this.code=code;
  }
}
const fail=(code:PlanModelSelectionErrorCode):never=>{throw new PlanModelSelectionError(code);};

type Options=Readonly<{
  /** Trusted models payload from the already-completed app-specific plan grant. */
  catalog:unknown;
  scope:PlanSelectionScope;
  expiresAt:number;
  /** Installed plan factory, bound by the trusted host to that exact consent. */
  createModel:(modelId:PlanModel,pin:ModelPin)=>ReturnType<ModelFactory>;
  now?:()=>number;
}>;

/** One verified plan grant and one owner/profile lane. This helper neither
 * logs in nor resolves credentials. It never writes authority or tokens to disk. */
export function createPlanModelSelection(options:Options){
  const scope=Object.freeze({...options.scope});
  const {expiresAt,createModel,now=Date.now}=options;
  if(!scope.ownerActorId || !scope.profileId || !scope.behaviorMode) fail('TORI_PLAN_SCOPE_DENIED');
  if(!Number.isFinite(expiresAt) || !Number.isFinite(now()) || now()>=expiresAt) fail('TORI_PLAN_CONSENT_EXPIRED');
  if(!Array.isArray(options.catalog)) fail('TORI_PLAN_MODEL_LIST_UNAVAILABLE');
  const catalog=options.catalog as readonly unknown[];
  const eligible=Object.freeze(PLAN_MODEL_PREFERENCE.filter(modelId=>catalog.some(entry=>{
    if(!entry || typeof entry!=='object') return false;
    const {slug,visibility}=entry as {slug?:unknown;visibility?:unknown};
    return slug===modelId && visibility==='list';
  })));
  const first=eligible[0];
  if(first===undefined) fail('TORI_PLAN_TEST_MODEL_UNAVAILABLE');
  const authorityRef='plan-consent.'+randomUUID();
  const selectionId='plan-selection.'+randomUUID();
  const connectionId='chatgpt-plan.'+randomUUID();
  const captured=new WeakSet<SelectionSnapshot>();
  let revoked=false;
  function assertScope(candidate:PlanSelectionScope){
    if(candidate.ownerActorId!==scope.ownerActorId || candidate.profileId!==scope.profileId ||
      candidate.behaviorMode!==scope.behaviorMode) fail('TORI_PLAN_SCOPE_DENIED');
  }
  function assertConsent(){
    const stamp=now();
    if(revoked || !Number.isFinite(stamp) || stamp>=expiresAt) fail('TORI_PLAN_CONSENT_EXPIRED');
  }
  function capture(modelId:PlanModel,settingsRevision:number):SelectionSnapshot {
    const snapshot=Object.freeze({
      selectionId,settingsRevision,policyRevision:'1',profileId:scope.profileId,behaviorMode:scope.behaviorMode,
      route:Object.freeze({routeId:PLAN_ROUTE_ID,providerConnectionId:connectionId,connectionRevision:1,
        credentialRef:authorityRef,providerId:PLAN_PROVIDER_ID,modelId}),
    });
    captured.add(snapshot);
    return snapshot;
  }
  const parent=capture(first as PlanModel,1);
  let current=parent;
  function currentAt(candidate:PlanSelectionScope,expectedRevision:number) {
    assertScope(candidate);
    assertConsent();
    if(!Number.isSafeInteger(expectedRevision) || expectedRevision!==current.settingsRevision) fail('TORI_PLAN_SELECTION_STALE');
    return current;
  }
  function view(candidate:PlanSelectionScope) {
    assertScope(candidate);
    assertConsent();
    return Object.freeze({settingsRevision:current.settingsRevision,modelId:current.route.modelId,
      providerId:PLAN_PROVIDER_ID,behaviorMode:scope.behaviorMode,eligibleModelIds:eligible,
      secondModelAvailable:eligible.length>1});
  }
  return Object.freeze({
    view,
    resolve:currentAt,
    /** Stable installed parent; changing the next-turn model never republishes the app. */
    parent(candidate:PlanSelectionScope){
      assertScope(candidate);
      assertConsent();
      return parent;
    },
    select(candidate:PlanSelectionScope,request:Readonly<{expectedRevision:number;modelId:unknown}>){
      const prior=currentAt(candidate,request.expectedRevision);
      const selected=eligible.find(id=>id===request.modelId);
      if(selected===undefined) fail('TORI_PLAN_MODEL_UNAVAILABLE');
      if(selected!==prior.route.modelId) current=capture(selected as PlanModel,prior.settingsRevision+1);
      return view(candidate);
    },
    requireSecondModel(candidate:PlanSelectionScope){
      assertScope(candidate);
      assertConsent();
      const second=eligible[1];
      if(second===undefined) return fail('TORI_PLAN_SECOND_MODEL_UNAVAILABLE');
      return second;
    },
    /** Only for an exact snapshot handed off by trusted admission. Current
     * authority is rechecked by admission; an already-admitted run stays pinned. */
    prepareModel(snapshot:SelectionSnapshot,pin:ModelPin){
      assertConsent();
      if(!captured.has(snapshot) || pin.provider!==PLAN_PROVIDER_ID ||
        pin.routerModel!==PLAN_PROVIDER_ID+'/'+snapshot.route.modelId || pin.providerCredentialVar!==undefined)
        fail('TORI_PLAN_MODEL_PIN_MISMATCH');
      let made:ReturnType<ModelFactory>;
      try { made=createModel(snapshot.route.modelId,pin); }
      catch { return fail('TORI_PLAN_MODEL_FACTORY_UNAVAILABLE'); }
      if(!made || typeof made!=='object' || !('provider' in made) || made.provider!==PLAN_PROVIDER_ID ||
        !('modelId' in made) || made.modelId!==snapshot.route.modelId) fail('TORI_PLAN_MODEL_PIN_MISMATCH');
      return made;
    },
    revoke(){revoked=true;},
  });
}
