import type {NativeWorkspaceChatSkill,NativeWorkspaceChatTool} from '../host/native-fixture.ts';
import type {RegisteredChatCard,createChatExtensionCards} from '../host/chat-extension-cards.ts';
import type {ApplicationPlan,NativeActionRequest,NativeActionResult,NativeActor,NativeAgentActionRegistration} from '@victframework/application';
import type {AgentTurnStartResult} from '@victframework/control';
import type {AgentTurnRecord,CapabilityDefinition} from '@victframework/runtime';
import type {Contract} from '@victframework/sdk';
import type {UiExtensionDescriptor,UiLocalStateDecl,UiRenderPlan} from '@victframework/ui';

export type ExtensionActivation=Readonly<{extensionId:string;releaseVersion:string;selectionOccurrence:number;epoch:number}>;
export interface ExtensionLifecycle {
  capture(extensionId:string):ExtensionActivation|undefined;
  isCurrent(activation:ExtensionActivation):boolean;
  authorizes(activation:ExtensionActivation):Promise<boolean>;
}
export type WorkspaceExtensionSurface=Readonly<{id:string;revision:string;title:string;activation:ExtensionActivation}>;
export type WorkspaceExtensionReference=Readonly<{surfaceId:string;artifactId:string;label:string}>;
export type ExtensionUiRelease=Readonly<{applicationVersion:string;selectionOccurrence:string;uiSourceDigest:string}>;
export type ExtensionUiDocument=Readonly<{release:ExtensionUiRelease;plan:UiRenderPlan;localState:Readonly<Record<string,UiLocalStateDecl>>}>;
export type ExtensionDocumentSource=Readonly<{module:string;id:string;revision:string}>;
export type WorkspaceExtensionMount=Readonly<{
  workspaceId:string;appId:string;generation:string;
  selection:Readonly<{releaseVersion:string;occurrence:number}>;
  host:Readonly<{dispatch(request:NativeActionRequest,context:unknown):Promise<NativeActionResult>}>;
}>;
export type ExtensionEffectAuthorization=Readonly<{request:NativeActionRequest;context:unknown;selectionRevision:number;releaseVersion:string}>;
export type ExtensionSurfaceRequest=Readonly<{
  activation:ExtensionActivation;sessionId:string;method:'GET'|'POST';tail:string;query:URLSearchParams;command?:unknown;
}>;
export type ExtensionSurfaceResponse=Readonly<{status:number;body:unknown}>;
export type NativeFormSurfaceView=Readonly<{
  path:string;plan:Pick<ApplicationPlan,'applicationId'|'applicationRevision'|'applicationVersion'|'routes'|'screens'|'views'|'forms'|'actions'|'components'|'manifest'>;
}>;
export type NativeFormResponse=Readonly<{ok?:boolean;code?:string;fieldErrors?:Readonly<Record<string,string>>}>;
export type NativeFormProjection=Readonly<{
  columns:readonly Readonly<{key:string;label:string}>[];
  rows:readonly Readonly<{id:string;fields:Readonly<Record<string,string>>}>[];
  nextCursor:string|null;
  groupBy?:string;
  summary?:readonly Readonly<{label:string;value:string}>[];
}>;
export const validNativeProjectionCursor=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=2048;
export type NativeFormProjectionRequest=Readonly<{activation:ExtensionActivation;sessionId:string;cursor?:string}>;
export type NativeFormSubmission=Readonly<{
  activation:ExtensionActivation; sessionId:string; actionId:string; requestId:string; input:unknown;
  /** Bound by the host to this selected route/action and lease; no caller-supplied action or grant. */
  dispatch(context:unknown):Promise<NativeActionResult>;
}>;
export type RegisteredExtensionSurface=Readonly<{id:string;revision:string;title:string}> & (
  Readonly<{handle(request:ExtensionSurfaceRequest):Promise<ExtensionSurfaceResponse>|ExtensionSurfaceResponse;nativeForm?:never}> |
  Readonly<{nativeForm:{submit(request:NativeFormSubmission):Promise<NativeActionResult>;readProjection?(request:NativeFormProjectionRequest):Promise<NativeFormProjection|undefined>};handle?:never}>
);
export interface WorkspaceExtensionHost {
  readonly extensionId:string;
  readonly directory:string;
  readonly ownerActorId:string;
  readonly workspaceId:string;
  readonly now:()=>Date;
  readonly lifecycle:ExtensionLifecycle;
  /** Stable host identity within one activation only. Old completion callbacks cannot acquire a new identity. */
  current():WorkspaceExtensionMount|undefined;
  authorizeSession(actorId:string,workspaceId:string,sessionId:string):Promise<Readonly<{id:string;workspaceId:string;threadId:string}>|undefined>;
  readChatToolStatus?(sessionId:string,actionId:string):Promise<string|undefined>;
  readDocument(id:string,revision:string):Promise<ExtensionUiDocument|undefined>;
  startAgentTurn(sessionId:string,text:string,pin:{
    idempotencyKey:string;applicationReleaseVersion:string;expectedReleaseSelectionRevision:number;requireNoTools:true;
  }):Promise<AgentTurnStartResult>;
  stopAgentTurn(sessionId:string,turnId:string):Promise<{turn:AgentTurnRecord|undefined;accepted:boolean;duplicate:boolean}>;
  readAgentTurn(sessionId:string,turnId:string):Promise<AgentTurnRecord|undefined>;
  readTurnReply(sessionId:string,turnId:string):Promise<string|undefined>;
  commitChatAnswer:ReturnType<typeof createChatExtensionCards>['commitAnswer'];
  authorizeChatAnswer:ReturnType<typeof createChatExtensionCards>['authorizeAnswer'];
  recordChatOffer:ReturnType<typeof createChatExtensionCards>['recordOffer'];
}
export interface WorkspaceExtensionRuntime {
  readonly surfaces:readonly RegisteredExtensionSurface[];
  readonly documents:readonly ExtensionDocumentSource[];
  readonly contracts?:readonly Contract[];
  readonly chatCards?:readonly RegisteredChatCard[];
  readonly chatTools?:readonly NativeWorkspaceChatTool[];
  readonly chatSkills?:readonly NativeWorkspaceChatSkill[];
  readonly capabilities?:readonly CapabilityDefinition<any,any>[];
  readonly agentActions?:readonly NativeAgentActionRegistration<unknown>[];
  readonly compilerContracts?:readonly Readonly<{id:string;revision:string;presentationFields?:Readonly<Record<string,string>>}>[];
  readonly compilerCapabilities?:readonly Readonly<{id:string;revision:string}>[];
  readonly uiExtensions?:readonly UiExtensionDescriptor[];
  authorizeDispatch?(input:ExtensionEffectAuthorization):Promise<NativeActor|undefined>;
  artifactReference?(sessionId:string):Promise<WorkspaceExtensionReference|undefined>;
  /** Cancel already started extension runs by their trusted binding. Do not restart on activation. */
  deactivated?():Promise<void>;
  reconcile?():Promise<void>;
  close?():Promise<void>|void;
}
export interface TrustedWorkspaceExtension {
  readonly directory:string;
  readonly implementationDigest:string;
  readonly title:string;
  readonly description:string;
  open(host:WorkspaceExtensionHost):WorkspaceExtensionRuntime|Promise<WorkspaceExtensionRuntime>;
}
export const extensionSurfacePrefix='/api/extensions/surfaces/';
export function extensionSurfaceEndpoint(surface:Pick<WorkspaceExtensionSurface,'id'|'activation'>,tail=''){
  return extensionSurfacePrefix+encodeURIComponent(surface.activation.extensionId)+'/'+encodeURIComponent(surface.id)+'/'+surface.activation.selectionOccurrence+'/'+surface.activation.epoch+tail;
}
export function sameExtensionActivation(a:ExtensionActivation,b:ExtensionActivation|undefined):boolean{
  return !!b&&a.extensionId===b.extensionId&&a.releaseVersion===b.releaseVersion&&a.selectionOccurrence===b.selectionOccurrence&&a.epoch===b.epoch;
}
export function parseExtensionActivation(value:unknown):ExtensionActivation|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const x=value as Record<string,unknown>;
  if(Object.keys(x).length!==4||!validExtensionKey(x.extensionId)||!validExtensionKey(x.releaseVersion)||
    typeof x.selectionOccurrence!=='number'||!Number.isSafeInteger(x.selectionOccurrence)||x.selectionOccurrence<1||
    typeof x.epoch!=='number'||!Number.isSafeInteger(x.epoch)||x.epoch<0)return;
  return {extensionId:x.extensionId,releaseVersion:x.releaseVersion,selectionOccurrence:x.selectionOccurrence,epoch:x.epoch};
}
export const validExtensionKey=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9._:-]{1,128}$/.test(value);
