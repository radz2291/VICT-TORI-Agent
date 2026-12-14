import {parseStage04OwnerApproval,parseStage04ReviewId,stage04OwnerReviewEndpoint,type Stage04OwnerReviewPort} from '../stage04/operator/owner-port.ts';
import {extensionSurfacePrefix,parseExtensionActivation,validExtensionKey} from '../extensions/ui-contract.ts';
import type {openWorkspaceExtensions} from './workspace-extensions.ts';
import {stage02Endpoint} from '../browser/stage02-port.ts';
import {parseStage02Intent,Stage02Error,type Stage02Port} from './stage02-http.ts';
import { archivedDeleteEndpoint,type ArchivedDeletePort } from '../browser/archived-delete-port.ts';
import { isBoundArchivedDeletePort,parseArchivedDeleteRequest } from './archived-delete.ts';
import { randomBytes } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { TextDecoder } from 'node:util';
import type { InlineVersionCommand } from '../browser/inline-version-port.ts';
import type { ChatMetadataMutation } from '../workspace/store.ts';
import type { BuilderPreparationDecision, NativeConversationRequest, TurnSendRequest, WorkspacePort, WorkspaceView } from '../browser/port.ts';
import type { AgentReasoningScope } from '@victframework/contracts';
import type { AgentReasoningLiveSubscription } from '@victframework/runtime';
import { drainBrowserReasoning } from './reasoning-browser-bridge.ts';
import type { AgentMutation, CustomAgent } from '../settings/agent-management.ts';
import { SettingsError } from '../settings/owner-settings.ts';
import type { ProviderConnectionsPort } from './provider-connections.ts';
import type { EnvironmentPlanSignIn } from './environment-plan-sign-in.ts';
import {chatAccessEndpoint,type ChatAccessPort,type ChatAccessChange} from '../browser/chat-access-port.ts';
import type { NativeInspectionResult } from './native-inspection.ts';

// Local HTTP JSON transport safety; not a character limit on the turn itself.
const LIMIT = 24 * 1024;
const BOOTSTRAP_TTL = 5 * 60 * 1000;
const SESSION_TTL = 12 * 60 * 60 * 1000;
const TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const nonce = () => randomBytes(32).toString('base64url');

import {parseChatExtensionAnswer,type ChatExtensionAnswer} from './chat-extension-cards.ts';

type Action = { action: 'select-session'; id: string } |
  {action:'select-agent';id:string;context?:{sessionId:string;responderRevision:number}}
  | { action: 'send'; text: string; request?:TurnSendRequest } | { action: 'stop' }
  | { action: 'native-conversation'; request: NativeConversationRequest }
  | { action: 'inline-version';input:InlineVersionCommand }
  | { action:'decide-builder-preparation';input:BuilderPreparationDecision }
  | { action: 'chat-extension-answer'; sessionId:string;answer:ChatExtensionAnswer }
  | { action: 'create-conversation' }
  | { action:'manage-conversation';command:ChatMetadataMutation }
  | { action: 'select-model'; modelId:string;settingsRevision:number }
  | { action: 'select-conversation-model'; input:{sessionId:string;id:string|null;settingsRevision:number;projectionRevision:number} };

function actionFrom(input: unknown): Action | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return;
  const obj = input as Record<string, unknown>;
  const keys = Object.keys(obj);
  if(obj.action==='decide-builder-preparation'&&keys.length===5&&localId(obj.sessionId)&&localId(obj.turnId)&&
    parseStage04ReviewId(obj.approvalId)&&(obj.decision==='approved'||obj.decision==='declined')){
    return {action:obj.action,input:{sessionId:obj.sessionId,turnId:obj.turnId,approvalId:obj.approvalId,decision:obj.decision}};
  }
  if(obj.action==='chat-extension-answer'&&keys.length===3&&localId(obj.sessionId)){
    const answer=parseChatExtensionAnswer(obj.answer);
    if(answer)return {action:obj.action,sessionId:obj.sessionId,answer};
    return;
  }
  if(obj.action==='inline-version'&&localId(obj.sessionId)&&localId(obj.messageId)&&typeof obj.projectionRevision==='number'&&Number.isSafeInteger(obj.projectionRevision)&&obj.projectionRevision>=0){
    const {sessionId,messageId,projectionRevision,operation}=obj;
    const release=parseConversationRelease(obj.release);
    if(!release)return;
    if((operation==='previous'||operation==='next')&&keys.length===6)return {action:'inline-version',input:{sessionId,messageId,projectionRevision,release,operation}};
    if(operation==='save'&&keys.length===8&&requestId(obj.requestId)&&typeof obj.text==='string'&&obj.text.trim())return {action:'inline-version',input:{sessionId,messageId,projectionRevision,release,operation,requestId:obj.requestId,text:obj.text}};
    return;
  }
  if(obj.action==='manage-conversation'&&localId(obj.sessionId)&&
     typeof obj.expectedRevision==='number'&&Number.isSafeInteger(obj.expectedRevision)&&obj.expectedRevision>=0){
    const {sessionId,expectedRevision,operation}=obj;
    if(operation==='rename'&&keys.length===5&&typeof obj.title==='string'&&obj.title.length<=120)
      return {action:'manage-conversation',command:{operation,sessionId,expectedRevision,title:obj.title}};
    if((operation==='archive'||operation==='restore')&&keys.length===4)
      return {action:'manage-conversation',command:{operation,sessionId,expectedRevision}};
    return;
  }
  if (obj.action==='select-model' && keys.length===3 && localId(obj.modelId) &&
      typeof obj.settingsRevision==='number' && Number.isSafeInteger(obj.settingsRevision) && obj.settingsRevision>=0) {
    return {action:'select-model',modelId:obj.modelId,settingsRevision:obj.settingsRevision};
  }
  if (obj.action==='select-conversation-model'&&keys.length===5&&localId(obj.sessionId)&&
      (obj.id===null||localId(obj.id))&&
      typeof obj.settingsRevision==='number'&&Number.isSafeInteger(obj.settingsRevision)&&obj.settingsRevision>=0&&
      typeof obj.projectionRevision==='number'&&Number.isSafeInteger(obj.projectionRevision)&&obj.projectionRevision>=0)
    return {action:'select-conversation-model',input:{sessionId:obj.sessionId,id:obj.id,
      settingsRevision:obj.settingsRevision,projectionRevision:obj.projectionRevision}};
  if (obj.action === 'native-conversation') {
    const request = nativeConversationAction(obj);
    return request ? { action: 'native-conversation', request } : undefined;
  }
  if (obj.action === 'stop' && keys.length === 1) return { action: 'stop' };
  if(obj.action==='create-conversation'&&keys.length===1)return {action:'create-conversation'};
  if (obj.action==='send' && keys.length===4 &&
      typeof obj.text==='string' && obj.text.trim() &&
      typeof obj.sessionId==='string' && /^[a-zA-Z0-9._:-]{1,128}$/.test(obj.sessionId) &&
      typeof obj.requestId==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(obj.requestId)) {
    return {action:'send',text:obj.text,request:{sessionId:obj.sessionId,requestId:obj.requestId}};
  }
  if(obj.action==='select-agent'&&keys.length===4&&typeof obj.id==='string'&&obj.id.length<=128&&
     /^[a-zA-Z0-9_.:-]+$/.test(obj.id)&&typeof obj.sessionId==='string'&&obj.sessionId.length<=128&&
     /^[a-zA-Z0-9_.:-]+$/.test(obj.sessionId)&&typeof obj.responderRevision==='number'&&
     Number.isSafeInteger(obj.responderRevision)&&obj.responderRevision>=0)
    return {action:'select-agent',id:obj.id,context:{sessionId:obj.sessionId,responderRevision:obj.responderRevision}};
  if (keys.length !== 2) return;
  if ((obj.action === 'select-session' || obj.action === 'select-agent')
      && typeof obj.id === 'string' && obj.id.length <= 128 && /^[a-zA-Z0-9_.:-]+$/.test(obj.id)) {
    return { action: obj.action, id: obj.id };
  }
  if (obj.action === 'send' && typeof obj.text === 'string' && obj.text.trim()) {
    return { action: 'send', text: obj.text };
  }
}

const localId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9._:-]{1,128}$/.test(value);
const requestId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

function parseConversationRelease(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const ref=value as Record<string,unknown>;
  if(Object.keys(ref).length!==3 || !localId(ref.applicationVersion) ||
     !localId(ref.selectionOccurrence) || !localId(ref.conversationSourceDigest))return;
  return {applicationVersion:ref.applicationVersion,selectionOccurrence:ref.selectionOccurrence,conversationSourceDigest:ref.conversationSourceDigest};
}
function nativeConversationAction(obj: Record<string, unknown>): NativeConversationRequest | undefined {
  if(typeof obj.projectionRevision!=='number'||!Number.isSafeInteger(obj.projectionRevision)||
    obj.projectionRevision<0||!localId(obj.sessionId))return;
  const release=parseConversationRelease(obj.release);
  if(!release)return;
  const binding = { release, sessionId: obj.sessionId, projectionRevision: obj.projectionRevision };
  const count = Object.keys(obj).length;
  if (obj.actionId === 'tori.conversation.send' && (count === 7 || count === 8) && requestId(obj.requestId) &&
      typeof obj.text === 'string' && obj.text.trim()) {
    const modelChoice = obj.modelChoice;
    if (count === 7 && modelChoice === undefined)
      return { ...binding, actionId: obj.actionId, text: obj.text, requestId: obj.requestId };
    if (count !== 8 || !modelChoice || typeof modelChoice !== 'object' || Array.isArray(modelChoice)) return;
    const choice = modelChoice as Record<string, unknown>;
    if(Object.keys(choice).length !== 2 || typeof choice.id !== 'string' || !/^once\.[0-9a-f]{64}$/.test(choice.id) ||
      typeof choice.settingsRevision !== 'number' || !Number.isSafeInteger(choice.settingsRevision) || choice.settingsRevision < 0) return;
    return { ...binding, actionId: obj.actionId, text: obj.text, requestId: obj.requestId,
      modelChoice: {id:choice.id,settingsRevision:choice.settingsRevision} };
  }
  if (obj.actionId === 'tori.conversation.stop' && count === 6 && localId(obj.runId)) {
    return { ...binding, actionId: obj.actionId, runId: obj.runId };
  }
}

type JsonBody = { kind: 'valid'; value: unknown } | { kind: 'invalid' | 'too-large' };

function readJson(req: IncomingMessage, limit: number): Promise<JsonBody> {
  if (Number(req.headers['content-length']) > limit) return Promise.resolve({ kind: 'too-large' });
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    req.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > limit) { req.pause(); resolve({ kind: 'too-large' }); return; }
      chunks.push(chunk);
    });
    req.once('error', () => resolve({ kind: 'invalid' }));
    req.once('aborted', () => resolve({ kind: 'invalid' }));
    req.once('end', () => {
      try {
        resolve({ kind: 'valid', value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))) });
      } catch { resolve({ kind: 'invalid' }); }
    });
  });
}

export interface LocalWorkspacePort extends WorkspacePort {
  decideBuilderPreparation?(input:BuilderPreparationDecision,authorized?:()=>boolean):Promise<boolean>;
  currentSessionId?():string|null|Promise<string|null>;
  refreshAfterSettingsChange?():void;
  /** Presence makes native Send/Stop the only permitted HTTP turn path. */
  dispatchInstalledConversation?(request: NativeConversationRequest): Promise<boolean>;
  /** Resolves the exact current turn using the already-authenticated browser port. */
  openReasoning?(turnId:string,signal:AbortSignal):
    Promise<{scope:AgentReasoningScope;subscription:AgentReasoningLiveSubscription}|undefined>;
}

type NativeDraftPort=NonNullable<ReturnType<ReturnType<typeof import('./installed-conversation.ts').prepareInstalledConversation>['bindDraft']>>;
type LocalInstructionsState = {revision:number;instructions:string;appliedInstructionsRevision?:number;draftApplied?:boolean};
interface LocalInstructionsSettings {
  readonly nativeDraft?: NativeDraftPort;
  view():Promise<LocalInstructionsState>;
  setInstructions(revision:number,instructions:string):Promise<LocalInstructionsState>;
  applyInstructions?(revision:number):Promise<LocalInstructionsState>;
}

function parseAgentMutation(value:unknown):AgentMutation|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const v=value as Record<string,unknown>, count=Object.keys(v).length;
  if(v.action==='create'&&count===4&&typeof v.title==='string'&&typeof v.instructions==='string'&&typeof v.requestId==='string')
    return {action:v.action,title:v.title,instructions:v.instructions,requestId:v.requestId};
  if(typeof v.id!=='string'||!/^tori\.custom\.[0-9a-f-]{36}$/u.test(v.id)||
    typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<1)return;
  const target={id:v.id,revision:v.revision};
  if(v.action==='rename'&&count===4&&typeof v.title==='string')return {action:v.action,...target,title:v.title};
  if((v.action==='archive'||v.action==='restore')&&count===3)return {action:v.action,...target};
  if(v.action==='delete'&&count===4&&typeof v.confirmation==='string')return {action:v.action,...target,confirmation:v.confirmation};
}

/** Trusted local launcher: never publish the returned bootstrap URL. */
export async function startLocalWorkspaceServer(options: {
  assetsDir: string;
  stage02?:Stage02Port;
  /** Trusted opt-in single-owner environment. Never sourced from client settings. */
  stage04OwnerReview?:Stage04OwnerReviewPort;
  extensionUi?:Pick<Awaited<ReturnType<typeof openWorkspaceExtensions>>,'handle'>;
  transitionGate?:Readonly<{begin():boolean;end():void}>;
  archivedDeletion?:ArchivedDeletePort;
  providerConnections?: ProviderConnectionsPort;
  chatAccess?:ChatAccessPort;
  providerSignIn?: EnvironmentPlanSignIn;
  // Explicit offline qualification evidence; not mounted by the live plan launcher.
  inspectNative?: () => Promise<NativeInspectionResult>;
  createWorkspacePort: (sessionId: string) => LocalWorkspacePort | Promise<LocalWorkspacePort>;
  // Explicit narrow owner port, not the settings repository or credential vault.
  instructions?: LocalInstructionsSettings;
  agentManagement?:{view():{profiles:readonly (CustomAgent|{id:string;title:string;builtin:boolean;revision:number;status:'active'})[]};mutate(input:AgentMutation):unknown};
  agentInstructions?: (profileId:string)=>LocalInstructionsSettings;
  port?: number;
}) {
  if (!isAbsolute(options.assetsDir)) throw new Error('TORI_ASSETS_UNAVAILABLE');
  const root = await realpath(options.assetsDir);
  const cookieName = 'tori_' + randomBytes(8).toString('hex');
  const bootstraps = new Map<string, number>();
  const sessions = new Map<string, { port: LocalWorkspacePort; expires: number }>();
  let origin: string;
  let host: string;
  let closed = false;

  function prune() {
    const now = Date.now();
    for (const [token, expires] of bootstraps) if (expires <= now) bootstraps.delete(token);
    for (const [token, session] of sessions) if (session.expires <= now) sessions.delete(token);
  }

  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    // Only the authenticated extensions handler can ask its launcher to freeze.
    const watching=!!options.transitionGate&&req.url!==stage02Endpoint&&
      (req.method!=='GET'&&req.method!=='HEAD'||(req.url??'').startsWith('/auth/callback?'));
    if(watching&&!options.transitionGate!.begin()){respond(res,423,{error:'WORKSPACE_RESTART_REQUIRED'});return;}
    void handle(req, res).catch(() => {
      if (res.headersSent) res.destroy(); else respond(res, 500, { error: 'TORI_WORKSPACE_UNAVAILABLE' });
    }).finally(()=>{if(watching)options.transitionGate!.end();});
  });

  function respond(res: ServerResponse, status: number, body: unknown) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    if (req.headers.host !== host) { respond(res, 421, { error: 'INVALID_HOST' }); return; }
    const requestPath=req.url??'';
    // The signed provider redirect has no Strict session cookie. It can only
    // complete a previously authenticated outbound attempt with exact OAuth state.
    if(options.providerSignIn&&req.method==='GET'&&requestPath.startsWith('/auth/callback?')&&requestPath.length<=32000){
      const ok=await options.providerSignIn.finish(origin+requestPath);
      res.writeHead(303,{Location:ok?'/auth/provider-result/connected':'/auth/provider-result/not-connected'});
      res.end();return;
    }
    if(options.providerSignIn&&req.method==='GET'&&(requestPath==='/auth/provider-result/connected'||requestPath==='/auth/provider-result/not-connected')){
      const message='Return to Tori to check the connection and choose a model.';
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Tori sign-in</title><main><h1>'+message+'</h1><a href="/#environment">Return to Tori</a></main></html>');return;
    }
    if (req.headers.origin && req.headers.origin !== origin) { respond(res, 403, { error: 'INVALID_ORIGIN' }); return; }
    if (req.headers['sec-fetch-site'] === 'cross-site') { respond(res, 403, { error: 'INVALID_ORIGIN' }); return; }
    const raw = req.url ?? '';
    if (!raw.startsWith('/') || raw.startsWith('//')) { respond(res, 404, { error: 'NOT_FOUND' }); return; }
    const tokenMatch = /^\/bootstrap\/([\w-]{43})$/.exec(raw);
    prune();
    if (req.method === 'GET' && tokenMatch) {
      const token = tokenMatch[1];
      if (!bootstraps.delete(token) || sessions.size >= 16) { respond(res, 401, { error: 'LOCAL_SESSION_REQUIRED' }); return; }
      const sessionId = nonce();
      const cookieToken = nonce();
      const browserPort = await options.createWorkspacePort(sessionId);
      if (closed) return;
      sessions.set(cookieToken, { port: browserPort, expires: Date.now() + SESSION_TTL });
      res.writeHead(303, {
        Location: '/',
        'Set-Cookie': cookieName + '=' + cookieToken + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200',
      });
      res.end();
      return;
    }

    const cookies = (req.headers.cookie ?? '').split(';').map((part) => part.trim());
    const supplied = cookies.filter((part) => part.startsWith(cookieName + '='));
    const session = supplied.length === 1 ? sessions.get(supplied[0].slice(cookieName.length + 1)) : undefined;
    if (!session) { respond(res, 401, { error: 'LOCAL_SESSION_REQUIRED' }); return; }
    const port = session.port;
    const advertiseStage02=(view:WorkspaceView):WorkspaceView=>options.stage02?{...view,stage02:true}:view;
    if(raw.startsWith(extensionSurfacePrefix)){
      const registry=options.extensionUi;
      if(!registry){respond(res,404,{error:'NOT_FOUND'});return;}
      const url=new URL(raw,origin);
      const parts=url.pathname.slice(extensionSurfacePrefix.length).split('/');
      const [extensionId,surfaceId,occurrenceRaw,epochRaw,...rest]=parts;
      const occurrence=Number(occurrenceRaw),epoch=Number(epochRaw);
      if(!parts.every(validExtensionKey)||!extensionId||!surfaceId||!/^\d+$/.test(occurrenceRaw)||!/^\d+$/.test(epochRaw)||
         !Number.isSafeInteger(occurrence)||!Number.isSafeInteger(epoch)){respond(res,404,{error:'NOT_FOUND'});return;}
      if(req.method!=='GET'&&req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      const tail=rest.length?'/'+rest.join('/'):'';
      try {
        let activation:ReturnType<typeof parseExtensionActivation>, command:unknown;
        if(req.method==='POST'){
          if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
          if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
            respond(res,415,{error:'JSON_REQUIRED'});return;
          }
          const parsed=await readJson(req,LIMIT);
          if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;}
          if(parsed.kind!=='valid'||!parsed.value||typeof parsed.value!=='object'||Array.isArray(parsed.value)){
            respond(res,400,{ok:false,code:'EXTENSION_INVALID'});return;
          }
          const envelope=parsed.value as Record<string,unknown>;
          activation=parseExtensionActivation(envelope.activation);
          if(!activation||activation.extensionId!==extensionId||!Object.hasOwn(envelope,'command')||Object.keys(envelope).length!==2){
            respond(res,400,{ok:false,code:'EXTENSION_INVALID'});return;
          }
          command=envelope.command;
        }
        const selected=port.currentSessionId?await port.currentSessionId():(await port.read()).sessionId;
        if(closed||session.expires<=Date.now()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
        if(!selected){respond(res,404,{ok:false,code:'EXTENSION_UNAVAILABLE'});return;}
        const result=await registry.handle(extensionId,surfaceId,selected,{method:req.method,tail,query:url.searchParams,
          ...(req.method==='POST'?{command}:{})},{occurrence,epoch},activation);
        respond(res,result.status,result.body);
      } catch {respond(res,503,{error:'UNAVAILABLE'});}
      return;
    }
    if(raw===stage04OwnerReviewEndpoint||req.method==='GET'&&raw.startsWith(stage04OwnerReviewEndpoint+'?')){
      const approval=options.stage04OwnerReview;
      if(!approval){respond(res,404,{error:'NOT_FOUND'});return;}
      if(req.method==='GET'){
        const values=new URL(raw,origin).searchParams, id=values.get('id');
        if(values.size!==0&&(values.size!==1||!parseStage04ReviewId(id))){respond(res,404,{error:'NOT_FOUND'});return;}
        respond(res,200,{review:await approval.read(id??undefined)??null,
          ...(await approval.canPrepareRollback?.()?{canPrepareRollback:true}:{})});return;
      }
      if(req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
      if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
        respond(res,415,{error:'JSON_REQUIRED'});return;
      }
      const parsed=await readJson(req,LIMIT);
      if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;}
      if(closed||session.expires<=Date.now()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
      const request=parsed.kind==='valid'?parsed.value:undefined;
      if(approval.prepareRollback&&request&&typeof request==='object'&&
        Object.keys(request).length===1&&'kind' in request&&request.kind==='prepare-rollback'){
        const result=await approval.prepareRollback();
        respond(res,result.status,result.body);return;
      }
      const intent=parseStage04OwnerApproval(request);
      if(!intent){respond(res,400,{error:'INVALID'});return;}
      const result=await approval.approve(intent);
      if(result.status===200||result.status===503)port.refreshAfterSettingsChange?.();
      respond(res,result.status,result.body);
      return;
    }
    if(raw===stage02Endpoint){
      const extension=options.stage02;
      if(!extension){respond(res,404,{error:'NOT_FOUND'});return;}
      if(req.method!=='GET'&&req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      try{
        if(req.method==='GET'){respond(res,200,await extension.read());return;}
        if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
        if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
          respond(res,415,{error:'JSON_REQUIRED'});return;
        }
        const parsed=await readJson(req,LIMIT);
        if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;}
        const intent=parsed.kind==='valid'&&parseStage02Intent(parsed.value);
        if(!intent){respond(res,400,{error:'INVALID'});return;}
        if(closed||session.expires<=Date.now()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
        const state=await extension.command(intent);
        port.refreshAfterSettingsChange?.();
        respond(res,200,state);
      }catch(error){
        const code=error instanceof Stage02Error?error.code:'UNAVAILABLE';
        respond(res,{INVALID:400,DENIED:403,STALE:409,BUSY:423,UNAVAILABLE:503}[code],{error:code});
      }
      return;
    }
    if(raw===archivedDeleteEndpoint){
      const deletion=options.archivedDeletion;
      if(!isBoundArchivedDeletePort(deletion)){respond(res,404,{error:'NOT_FOUND'});return;}
      if(req.method==='GET'){
        respond(res,200,{eligible:await deletion.eligible()});return;
      }
      if(req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
      if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
        respond(res,415,{error:'JSON_REQUIRED'});return;
      }
      const parsed=await readJson(req,LIMIT);
      if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;}
      const input=parsed.kind==='valid'&&parseArchivedDeleteRequest(parsed.value);
      if(!input){respond(res,400,{error:'INVALID_ACTION'});return;}
      if(closed||session.expires<=Date.now()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
      const result=await deletion.request(input);
      // The bound deletion capability already invalidates authoritative
      // workspace projections across sessions. A settings refresh of only
      // the requesting tab is neither an archive revision nor a substitute.
      respond(res,200,result);return;
    }


    if (raw === '/api/inspection/native' && options.inspectNative) {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET'); respond(res, 405, { error: 'INVALID_METHOD' }); return;
      }
      const inspection = await options.inspectNative();
      if (closed || session.expires <= Date.now()) {
        respond(res, 401, { error: 'LOCAL_SESSION_REQUIRED' }); return;
      }
      respond(res, inspection.state === 'available' ? 200 : inspection.state === 'stale' ? 409 : 503, inspection);
      return;
    }

    if(raw==='/api/agents'&&options.agentManagement){
      if(req.method==='GET'){respond(res,200,options.agentManagement.view());return;}
      if(req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
      if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
        respond(res,415,{error:'JSON_REQUIRED'});return;
      }
      const parsed=await readJson(req,200*1024);
      if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;}
      const command=parsed.kind==='valid'&&parseAgentMutation(parsed.value);
      if(!command){respond(res,400,{error:'INVALID_SETTINGS'});return;}
      if(closed||session.expires<=Date.now()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
      try{
        const result=options.agentManagement.mutate(command);
        port.refreshAfterSettingsChange?.();
        respond(res,200,result);
      }catch(error){
        if(error instanceof Error&&error.message==='TORI_AGENT_BUSY'){respond(res,409,{error:'AGENT_BUSY'});return;}
        if(error instanceof SettingsError){
          if(error.code==='TORI_SETTINGS_STALE'){respond(res,409,{error:'SETTINGS_CHANGED'});return;}
          if(error.code==='TORI_SETTINGS_INVALID'){respond(res,400,{error:'INVALID_SETTINGS'});return;}
        }
        respond(res,503,{error:'AGENT_SETTINGS_UNAVAILABLE'});
      }
      return;
    }

    const profileInstructionsPath=/^\/api\/environment\/agents\/([A-Za-z0-9._:-]{1,128})\/instructions(?:\/apply)?$/u.exec(raw);
    if(profileInstructionsPath || raw === '/api/environment/instructions' || raw === '/api/environment/instructions/apply') {
      let settings=options.instructions;
      if(profileInstructionsPath){
        try{settings=options.agentInstructions?.(profileInstructionsPath[1]!);}
        catch{respond(res,404,{error:'NOT_FOUND'});return;}
      } else if(options.agentInstructions && req.method!=='GET'){
        respond(res,404,{error:'NOT_FOUND'});return;
      }
      if(!settings){respond(res,404,{error:'NOT_FOUND'});return;}

      const isApply = raw.endsWith('/apply');
      if (isApply && !settings.applyInstructions) { respond(res, 404, { error: 'NOT_FOUND' }); return; }
      const project = ({revision,instructions,appliedInstructionsRevision,draftApplied}:Awaited<ReturnType<typeof settings.view>>) => ({
        revision,instructions,
        ...(draftApplied===undefined?{}:{draftApplied}),
        ...(settings.applyInstructions ? {
          canApply:true,
          ...(appliedInstructionsRevision === undefined ? {} : { appliedInstructionsRevision }),
        } : {}),
      });
      const nativeDraft=profileInstructionsPath&&!isApply?settings.nativeDraft:undefined;
      if (!isApply && req.method === 'GET') {
        const nativeDocument=nativeDraft?.current();
        respond(res, 200, {...project(await settings.view()),...(nativeDocument?{nativeDraft:nativeDocument}:{})}); return;
      }
      if (req.method !== 'POST') {
        res.setHeader('Allow', isApply ? 'POST' : 'GET, POST'); respond(res, 405, { error: 'INVALID_METHOD' }); return;
      }
      if (req.headers.origin !== origin) { respond(res, 403, { error: 'INVALID_ORIGIN' }); return; }
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) {
        respond(res, 415, { error: 'JSON_REQUIRED' }); return;
      }
      const limit = 200 * 1024;
      const parsed = await readJson(req, limit);
      if (parsed.kind === 'too-large') {
        res.setHeader('Connection', 'close'); respond(res, 413, { error: 'BODY_TOO_LARGE' }); return;
      }
      const body = parsed.kind === 'valid' ? parsed.value : undefined;
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        res.setHeader('Connection', 'close'); respond(res, 400, { error: 'INVALID_SETTINGS' }); return;
      }
      const {revision,instructions,generation,agentId} = body as Record<string,unknown>;
      if(nativeDraft){
        if(Object.keys(body).length!==4||typeof generation!=='string'||agentId!==profileInstructionsPath?.[1]){
          respond(res,400,{error:'INVALID_SETTINGS'});return;
        }
        const canDispatch=()=>!closed&&session.expires>Date.now()&&sessions.get(supplied[0]!.slice(cookieName.length+1))===session;
        if(!canDispatch()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
        const result=await nativeDraft.save(generation,{revision,instructions,agentId},canDispatch);
        if(result.state==='saved'){
          // The authorized editor already supplied this text. Only metadata passed through the native receipt.
          respond(res,200,{...result.metadata,instructions,receipt:result.receipt});return;
        }
        if(result.state==='invalid'){respond(res,400,{error:'INVALID_SETTINGS'});return;}
        if(result.state==='conflict'){respond(res,409,{error:'SETTINGS_CHANGED'});return;}
        respond(res,503,{error:'DRAFT_WRITE_UNAVAILABLE'});return;
      }
      if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 ||
          (isApply ? Object.keys(body).length !== 1 : Object.keys(body).length !== 2 ||
            typeof instructions !== 'string' || instructions.length > 32768 || instructions.includes('\0'))) {
        res.setHeader('Connection', 'close'); respond(res, 400, { error: 'INVALID_SETTINGS' }); return;
      }
      try {
        if (isApply && settings.applyInstructions) {
          respond(res, 200, project(await settings.applyInstructions(revision)));
        } else if (!isApply && typeof instructions === 'string') {
          respond(res, 200, project(await settings.setInstructions(revision,instructions)));
        } else respond(res, 404, { error: 'NOT_FOUND' });
      }
      catch (error) {
        if(error instanceof Error&&error.message==='TORI_AGENT_BUSY'){respond(res,409,{error:'AGENT_BUSY'});return;}
        if(error instanceof SettingsError&&error.code==='TORI_SETTINGS_INVALID'){respond(res,404,{error:'NOT_FOUND'});return;}
        if (error instanceof SettingsError && error.code === 'TORI_SETTINGS_STALE') {
          respond(res, 409, { error: 'SETTINGS_CHANGED' }); return;
        }
        throw error;
      }
      return;
    }

    if(raw===chatAccessEndpoint){
      const access=options.chatAccess;
      if(!access){respond(res,404,{error:'NOT_FOUND'});return;}
      if(req.method==='GET'){respond(res,200,await access.read());return;}
      if(req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
      if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
        respond(res,415,{error:'JSON_REQUIRED'});return;
      }
      const parsed=await readJson(req,4096);
      if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;}
      const value=parsed.kind==='valid'?parsed.value:undefined;
      if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==5||
        !('kind'in value)||(value.kind!=='tool'&&value.kind!=='skill')||
        !('agentId'in value)||typeof value.agentId!=='string'||!('id'in value)||typeof value.id!=='string'||
        !('revision'in value)||typeof value.revision!=='number'||!Number.isSafeInteger(value.revision)||value.revision<0||
        !('enabled'in value)||typeof value.enabled!=='boolean'){
        respond(res,400,{error:'INVALID_SETTINGS'});return;
      }
      if(options.chatAccess!==access||closed||session.expires<=Date.now()||![...sessions.values()].includes(session)){
        respond(res,409,{error:'SETTINGS_CHANGED'});return;
      }
      try{respond(res,200,await access.change(value as ChatAccessChange));}
      catch(error){
        if(error instanceof Error&&error.message==='TORI_CHAT_ACCESS_DENIED'){respond(res,404,{error:'NOT_FOUND'});return;}
        if(error instanceof Error&&error.message==='TORI_CHAT_ACCESS_STALE'){respond(res,409,{error:'SETTINGS_CHANGED'});return;}
        throw error;
      }
      return;
    }

    if(raw==='/api/environment/connections/sign-in'&&options.providerSignIn){
      if(req.method!=='POST'){res.setHeader('Allow','POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
      try{
        const result=await options.providerSignIn.start({origin,
          isActive:()=>!closed&&session.expires>Date.now()&&[...sessions.values()].includes(session)});
        respond(res,200,result);
      }catch{respond(res,503,{error:'TORI_PLAN_CONNECTION_UNAVAILABLE'});}
      return;
    }

    if(raw==='/api/environment/connections'&&options.providerConnections){
      const settings=options.providerConnections;
      if(req.method==='GET'){respond(res,200,{...await settings.view(),...(options.providerSignIn?{canSignIn:true}:{})});return;}
      if(req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
      if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
        respond(res,415,{error:'JSON_REQUIRED'});return;
      }
      const parsed=await readJson(req,200*1024);
      if(parsed.kind==='too-large'){
        res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;
      }
      if(parsed.kind!=='valid'){respond(res,400,{error:'INVALID_SETTINGS'});return;}
      try{
        const result=await settings.mutate(parsed.value);
        port.refreshAfterSettingsChange?.();
        respond(res,200,options.providerSignIn?{...result,view:{...result.view,canSignIn:true}}:result);
      }
      catch(error){
        if(error instanceof SettingsError){
          if(error.code==='TORI_SETTINGS_STALE'){respond(res,409,{error:'SETTINGS_CHANGED'});return;}
          if(error.code==='TORI_SETTINGS_INVALID'){respond(res,400,{error:'INVALID_SETTINGS'});return;}
          if(error.code==='TORI_SELECTION_UNAVAILABLE'){respond(res,409,{error:'SELECTION_UNAVAILABLE'});return;}
        }
        respond(res,503,{error:'CONNECTION_SETTINGS_UNAVAILABLE'});
      }
      return;
    }

    if (raw === '/api/workspace') {
      if (req.method === 'GET') { respond(res, 200, advertiseStage02(await port.read())); return; }
      if (req.method === 'POST') {
        if (req.headers.origin !== origin) { respond(res, 403, { error: 'INVALID_ORIGIN' }); return; }
        if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) {
          respond(res, 415, { error: 'JSON_REQUIRED' }); return;
        }
        const parsed = await readJson(req, LIMIT);
        if (parsed.kind === 'too-large') {
          res.setHeader('Connection', 'close'); respond(res, 413, { error: 'BODY_TOO_LARGE' }); return;
        }
        const action = parsed.kind === 'valid' ? actionFrom(parsed.value) : undefined;
        if (!action) { res.setHeader('Connection', 'close'); respond(res, 400, { error: 'INVALID_ACTION' }); return; }
        switch (action.action) {
          case 'manage-conversation':
            if(!port.manageConversation){respond(res,409,{error:'CONVERSATION_ACTION_UNAVAILABLE'});return;}
            try{await port.manageConversation(action.command);}
            catch{respond(res,409,{error:'CONVERSATION_CHANGE_REJECTED'});return;}
            break;
          case 'create-conversation':
            if(!port.createConversation){respond(res,409,{error:'CONVERSATION_ACTION_UNAVAILABLE'});return;}
            await port.createConversation();
            break;
          case 'select-session': await port.selectSession(action.id); break;
          case 'select-agent': await port.selectAgent(action.id,action.context); break;
          case 'select-conversation-model':
            if(!port.selectConversationModel){respond(res,409,{error:'MODEL_SELECTION_UNAVAILABLE'});return;}
            try{await port.selectConversationModel(action.input);}
            catch{respond(res,409,{error:'MODEL_SELECTION_REJECTED'});return;}
            break;
          case 'select-model':
            if (!port.selectModel) {respond(res,409,{error:'MODEL_SELECTION_UNAVAILABLE'});return;}
            try { await port.selectModel(action.modelId,action.settingsRevision); }
            catch {respond(res,409,{error:'MODEL_SELECTION_REJECTED'});return;}
            break;
          case 'send':
          case 'stop':
            if (port.dispatchInstalledConversation) {
              respond(res, 409, { error: 'NATIVE_CONVERSATION_REQUIRED' }); return;
            }
            if (action.action === 'send') await port.send(action.text, action.request);
            else await port.stop();
            break;
          case 'decide-builder-preparation': {
            const authorized=()=>!closed&&session.expires>Date.now()&&sessions.get(supplied[0]!.slice(cookieName.length+1))===session;
            try{if(await port.decideBuilderPreparation?.(action.input,authorized))break;}catch{/* A decision lost its current binding. */}
            respond(res,409,{error:'BUILDER_PREPARATION_UNAVAILABLE'});return;
          }
          case 'chat-extension-answer':
            if(!port.chatExtensionAnswer||!await port.chatExtensionAnswer({sessionId:action.sessionId,answer:action.answer})){
              respond(res,409,{error:'CHAT_EXTENSION_ANSWER_UNAVAILABLE'});return;
            }
            break;
          case 'inline-version':
            if(!port.inlineVersion){respond(res,409,{error:'CONVERSATION_ACTION_UNAVAILABLE'});return;}
            try{await port.inlineVersion(action.input);}
            catch{respond(res,409,{error:'INLINE_VERSION_REJECTED'});return;}
            break;
          case 'native-conversation': {
            let accepted: boolean;
            try { accepted=!!port.dispatchInstalledConversation&&await port.dispatchInstalledConversation(action.request); }
            catch { respond(res,409,{error:'CONVERSATION_ACTION_UNAVAILABLE'});return; }
            if (!accepted) {
              respond(res, 409, { error: action.request.actionId==='tori.conversation.send'&&action.request.modelChoice ?
                'MODEL_CHOICE_UNAVAILABLE' : 'CONVERSATION_ACTION_UNAVAILABLE' }); return;
            }
            break;
          }
        }
        respond(res, 200, advertiseStage02(await port.read()));
        return;
      }
      res.setHeader('Allow', 'GET, POST'); respond(res, 405, { error: 'INVALID_METHOD' }); return;
    }

    if (req.method === 'GET' && raw === '/api/workspace/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
      res.flushHeaders();
      let last = -1;
      let pending: WorkspaceView | undefined;
      let unsubscribe: (() => void) | undefined;
      let reasoning: {turnId:string;controller:AbortController}|undefined;
      const writeReasoning = (text: string, signal: AbortSignal): boolean|Promise<boolean> => {
        if (signal.aborted || res.destroyed || res.writableEnded) return false;
        // Node has already accepted this frame when write returns false. Pause
        // this reader instead of tearing down the conversation event stream.
        if (res.write(text)) return true;
        return new Promise(resolve=>{
          const finish=(ready:boolean)=>{
            res.off('drain',onDrain);
            res.off('close',onStop);
            res.off('error',onStop);
            signal.removeEventListener('abort',onStop);
            resolve(ready);
          };
          const onDrain=()=>finish(!signal.aborted&&!res.destroyed&&!res.writableEnded);
          const onStop=()=>finish(false);
          res.once('drain',onDrain);
          res.once('close',onStop);
          res.once('error',onStop);
          signal.addEventListener('abort',onStop,{once:true});
          if(signal.aborted||res.destroyed||res.writableEnded)onStop();
        });
      };
      const followReasoning = (turnId:string|undefined) => {
        if (reasoning?.turnId===turnId) return;
        reasoning?.controller.abort();
        reasoning=undefined;
        if (!turnId || !port.openReasoning) return;
        const current={turnId,controller:new AbortController()};
        reasoning=current;
        const isCurrent=()=>reasoning===current && !current.controller.signal.aborted && !res.destroyed &&
          !res.writableEnded && session.expires>Date.now();
        void port.openReasoning(turnId,current.controller.signal).then(async live=>{
          if(!live) return;
          if(live.scope.turnId!==turnId) {live.subscription.close();return;}
          await drainBrowserReasoning({...live,isCurrent,write:frame=>writeReasoning('event: reasoning\ndata: '+JSON.stringify(frame)+'\n\n',current.controller.signal)});
        }).catch(()=>{ /* No provider text or error becomes a workspace message. */ });
      };
      const flushSnapshot = () => {
        if (!pending || res.destroyed || res.writableEnded || res.writableNeedDrain) return;
        const view = pending;
        pending = undefined;
        last = view.revision;
        // false means accepted into Node's buffer, not dropped. Wait for drain
        // before serializing another full snapshot. Only the newest view queues.
        res.write('event: workspace\ndata: ' + JSON.stringify(view) + '\n\n');
        followReasoning(view.run?.phase==='running'?view.run.id:undefined);
      };
      let epoch=0;
      const push = (view: WorkspaceView) => {
        const nextEpoch=options.stage02?(view.stage02Epoch??0):0;
        if(res.destroyed||res.writableEnded||nextEpoch<epoch)return;
        if(nextEpoch>epoch){epoch=nextEpoch;last=-1;pending=undefined;followReasoning(undefined);}
        if(view.revision<=(pending?.revision??last))return;
        const turnId = view.run?.phase==='running'?view.run.id:undefined;
        if (reasoning && reasoning.turnId !== turnId) followReasoning(undefined);
        pending = advertiseStage02(view);
        flushSnapshot();
      };
      res.on('drain', flushSnapshot);
      const heartbeat = setInterval(() => {
        if (session.expires <= Date.now()) { res.end(); return; }
        if (!res.destroyed && !res.writableEnded && !res.writableNeedDrain) res.write(': heartbeat\n\n');
      }, 15_000);
      res.once('close', () => {
        pending = undefined;
        res.off('drain', flushSnapshot);
        reasoning?.controller.abort();
        clearInterval(heartbeat);
        unsubscribe?.();
      });
      unsubscribe = port.subscribe(push);
      if (res.destroyed) { unsubscribe?.(); return; }
      push(await port.read());
      return;
    }

    if (req.method === 'GET' && (raw === '/' || /^\/assets\/[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(raw))) {
      const type = raw === '/' ? 'text/html; charset=utf-8' : TYPES[extname(raw)];
      if (type) {
        // Resolve links before reading. Only build files inside the selected root are served.
        const candidate = await realpath(join(root, raw === '/' ? 'index.html' : raw.slice(1))).catch(() => undefined);
        if (candidate) {
          const inside = relative(root, candidate);
          if (inside && inside !== '..' && !inside.startsWith('..' + sep) && !isAbsolute(inside)) {
            res.setHeader('Content-Type', type);
            res.end(await readFile(candidate));
            return;
          }
        }
      }
    }
    respond(res, 404, { error: 'NOT_FOUND' });
  }

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => reject(error);
    server.once('error', onError);
    server.listen({ host: '127.0.0.1', port: options.port ?? 0, exclusive: true }, () => {
      server.removeListener('error', onError);
      const address = server.address();
      if (!address || typeof address === 'string') { reject(new Error('TORI_LOCAL_SERVER_UNAVAILABLE')); return; }
      host = '127.0.0.1:' + address.port;
      origin = 'http://' + host;
      resolve();
    });
  });

  function issueBootstrapUrl() {
    prune();
    if (closed || bootstraps.size >= 16) throw new Error('TORI_BOOTSTRAP_UNAVAILABLE');
    const token = nonce();
    bootstraps.set(token, Date.now() + BOOTSTRAP_TTL);
    return origin + '/bootstrap/' + token;
  }

  return {
    origin, bootstrapUrl: issueBootstrapUrl(), issueBootstrapUrl,
    close: async () => {
      closed = true;
      options.providerSignIn?.close();
      bootstraps.clear();
      sessions.clear();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
    },
  };
}
