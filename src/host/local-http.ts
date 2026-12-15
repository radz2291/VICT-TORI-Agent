import {parseMcpFixtureCatalogEnvelope,type McpFixtureCatalogOwnerPort} from './mcp-fixture-catalog.ts';
import {parseReviewedMcpIntent,type ReviewedMcpOwnerPort} from './reviewed-mcp-connection.ts';
import {PdfFileError} from './scoped-pdf-files.ts';
import {pdfUploadBodyLimit,type ConversationPdfPort} from './conversation-pdf-port.ts';
import {PngFileError} from './scoped-png-files.ts';
import {pngUploadBodyLimit,type ConversationPngPort} from './conversation-png-port.ts';
import type {SkillCatalogPort} from './skill-catalog.ts';
import {SkillLibraryError} from '../settings/skill-library.ts';
import {ToolGrantError,type ToolSettingsCatalog} from './tool-assignments.ts';
import {conversationFileMaxBytes,type ConversationFilesPort} from './conversation-files-port.ts';
import {TextFileError} from './scoped-text-files.ts';
import {workingMemoryBodyLimit,type OwnerWorkingMemoryPort} from './working-memory-port.ts';
import {OwnerWorkingMemoryError} from './owner-working-memory.ts';
import {automaticMemoryUnavailable} from '../shared/automatic-memory-status.ts';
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
import {workingMemoryTicketValid} from './working-memory-egress.ts';
import {parseConversationFileSend} from './file-attachment-admission.ts';
import type { NativeConversationRequest, TurnSendRequest, WorkspacePort, WorkspaceView } from '../browser/port.ts';
import type { AgentReasoningScope } from '@victframework/contracts';
import type { AgentReasoningLiveSubscription } from '@victframework/runtime';
import { drainBrowserReasoning } from './reasoning-browser-bridge.ts';
import type { AgentMutation, CustomAgent } from '../settings/agent-management.ts';
import { SettingsError } from '../settings/owner-settings.ts';
import type { ProviderConnectionsPort } from './provider-connections.ts';
import type { EnvironmentPlanSignIn } from './environment-plan-sign-in.ts';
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
  | { action: 'chat-extension-answer'; sessionId:string;answer:ChatExtensionAnswer }
  | { action: 'create-conversation' }
  | { action:'manage-conversation';command:ChatMetadataMutation }
  | { action: 'select-model'; modelId:string;settingsRevision:number }
  | { action: 'select-conversation-model'; input:{sessionId:string;id:string|null;settingsRevision:number;projectionRevision:number} };

function actionFrom(input: unknown): Action | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return;
  const obj = input as Record<string, unknown>;
  const keys = Object.keys(obj);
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
  if (obj.actionId === 'tori.conversation.send' && (count === 7 || count === 8 || count === 9) && requestId(obj.requestId) &&
      typeof obj.text === 'string' && obj.text.trim()) {
    const modelChoice = obj.modelChoice;
    if(count===8&&modelChoice===undefined&&workingMemoryTicketValid(obj.workingMemoryTicket))
      return {...binding,actionId:obj.actionId,text:obj.text,requestId:obj.requestId,workingMemoryTicket:obj.workingMemoryTicket};
    if (count === 9 && modelChoice === undefined && Object.hasOwn(obj,'attachments') && Object.hasOwn(obj,'attachmentConsent')) {
      const fileSend=parseConversationFileSend(obj.attachments,obj.attachmentConsent);
      if(!fileSend)return;
      return {...binding,actionId:obj.actionId,text:obj.text,requestId:obj.requestId,fileSend};
    }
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
  currentSessionId?():string|null|Promise<string|null>;
  peekCurrentSessionId?():string|null;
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
  reviewedMcpOwner?:ReviewedMcpOwnerPort;
  mcpFixtureCatalog?:McpFixtureCatalogOwnerPort;
  extensionUi?:Pick<Awaited<ReturnType<typeof openWorkspaceExtensions>>,'handle'>;
  transitionGate?:Readonly<{begin():boolean;end():void}>;
  archivedDeletion?:ArchivedDeletePort;
  providerConnections?: ProviderConnectionsPort;
  readToolCatalog?:()=>Promise<ToolSettingsCatalog|undefined>;
  providerSignIn?: EnvironmentPlanSignIn;
  // Explicit offline qualification evidence; not mounted by the live plan launcher.
  inspectNative?: () => Promise<NativeInspectionResult>;
  createWorkspacePort: (sessionId: string) => LocalWorkspacePort | Promise<LocalWorkspacePort>;
  // Explicit narrow owner port, not the settings repository or credential vault.
  instructions?: LocalInstructionsSettings;
  workingMemory?: OwnerWorkingMemoryPort;
  conversationFiles?: ConversationFilesPort;
  conversationImages?:ConversationPngPort;
  conversationDocuments?:ConversationPdfPort;
  skillCatalog?: SkillCatalogPort;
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
    if(raw===stage02Endpoint){
      const extension=options.stage02;
      if(!extension){respond(res,404,{error:'NOT_FOUND'});return;}
      if(req.method!=='GET'&&req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      const project=async(state:Awaited<ReturnType<Stage02Port['read']>>)=>({ ...state,
        ...(options.reviewedMcpOwner?{reviewedMcp:await options.reviewedMcpOwner.read()}:{}),
        ...(options.mcpFixtureCatalog?{mcpFixtureCatalog:await options.mcpFixtureCatalog.read()}:{}),
      });
      try{
        if(req.method==='GET'){
          const state=await extension.read();
          respond(res,200,await project(state));return;
        }
        if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
        if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
          respond(res,415,{error:'JSON_REQUIRED'});return;
        }
        const parsed=await readJson(req,LIMIT);
        if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;}
        const stillOwner=()=>!closed&&session.expires>Date.now()&&sessions.get(supplied[0].slice(cookieName.length+1))===session;
        const catalogIntent=parsed.kind==='valid'&&parseMcpFixtureCatalogEnvelope(parsed.value);
        if(catalogIntent&&options.mcpFixtureCatalog){
          if(!stillOwner()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
          await options.mcpFixtureCatalog.command(catalogIntent,stillOwner);
          port.refreshAfterSettingsChange?.();
          respond(res,200,await project(await extension.read()));return;
        }
        const reviewIntent=parsed.kind==='valid'&&parseReviewedMcpIntent(parsed.value);
        if(reviewIntent&&options.reviewedMcpOwner){
          if(!stillOwner()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
          await options.reviewedMcpOwner.command(reviewIntent,stillOwner);
          port.refreshAfterSettingsChange?.();
          respond(res,200,await project(await extension.read()));return;
        }
        const intent=parsed.kind==='valid'&&parseStage02Intent(parsed.value);
        if(!intent){respond(res,400,{error:'INVALID'});return;}
        if(closed||session.expires<=Date.now()){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
        const state=await extension.command(intent);
        port.refreshAfterSettingsChange?.();
        // The detail view replaces its snapshot on writes, so keep the same
        // authenticated review projection after enable/disable as on GET.
        respond(res,200,await project(state));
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

    const documents=raw==='/api/environment/documents'||raw.startsWith('/api/environment/documents?')||raw.startsWith('/api/environment/documents/download?')||raw.startsWith('/api/environment/documents/recorded-revision?');
    const binaryFiles=documents?options.conversationDocuments:
      (raw==='/api/environment/images'||raw.startsWith('/api/environment/images?')||raw.startsWith('/api/environment/images/download?')||raw.startsWith('/api/environment/images/recorded-revision?'))?options.conversationImages:undefined;
    if(binaryFiles){
      const controller=new AbortController();
      res.once('close',()=>controller.abort());
      const signal=controller.signal;
      const active=()=>!closed&&session.expires>Date.now()&&!signal.aborted;
      const currentSession=async()=>port.currentSessionId?await port.currentSessionId():(await port.read()).sessionId;
      if(!active()){respond(res,401,{code:'LOCAL_SESSION_REQUIRED'});return;}
      res.setHeader('Cache-Control','private, no-store');
      try{
        const url=new URL(raw,origin),historical=url.pathname.endsWith('/recorded-revision');
        const download=historical||url.pathname.endsWith('/download');
        if(req.method==='GET'){
          const keys=historical?['sessionId','turnId','fileId','revision']:download?['sessionId','fileId','revision']:['sessionId'];
          if([...url.searchParams.keys()].length!==keys.length||keys.some(key=>url.searchParams.getAll(key).length!==1)){
            respond(res,400,{code:'INVALID_INPUT'});return;
          }
          const id=url.searchParams.get('sessionId')!;
          if(id!==await currentSession()||!active()){respond(res,404,{code:'NOT_FOUND'});return;}
          if(!download){respond(res,200,binaryFiles.list(id,active,signal));return;}
          const fileId=url.searchParams.get('fileId')!,revision=url.searchParams.get('revision')!;
          const result=historical?await binaryFiles.downloadByReceipt(id,url.searchParams.get('turnId')!,fileId,revision,active,signal):
            await binaryFiles.download(id,fileId,revision,active,signal);
          // Final async authorization must see any path change caused while
          // the selected-chat lookup resolves; no awaits after this recheck.
          if(id!==await currentSession()||!active()||('recheck' in result&&!await result.recheck())||
             !active()||('stillPresent' in result&&!result.stillPresent())||
             (port.peekCurrentSessionId&&port.peekCurrentSessionId()!==id)){
            respond(res,404,{code:'NOT_FOUND'});return;
          }
          res.writeHead(200,{...result.headers,'Content-Length':result.bytes.length});res.end(result.bytes);return;
        }
        if(req.method!=='POST'||download||url.search){
          res.setHeader('Allow',download?'GET':'GET, POST');respond(res,405,{code:'INVALID_METHOD'});return;
        }
        if(req.headers.origin!==origin){respond(res,403,{code:'INVALID_ORIGIN'});return;}
        if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
          respond(res,415,{code:'JSON_REQUIRED'});return;
        }
        const body=await readJson(req,documents?pdfUploadBodyLimit:pngUploadBodyLimit);
        if(body.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{code:'BODY_TOO_LARGE'});return;}
        if(body.kind!=='valid'||!body.value||typeof body.value!=='object'||Array.isArray(body.value)){
          respond(res,400,{code:'INVALID_INPUT'});return;
        }
        const data=body.value as Record<string,unknown>;
        if(data.sessionId!==await currentSession()||typeof data.sessionId!=='string'||!active()){
          respond(res,404,{code:'NOT_FOUND'});return;
        }
        const result=await binaryFiles.change(data,active,signal);
        if(!active()||data.sessionId!==await currentSession()){respond(res,404,{code:'NOT_FOUND'});return;}
        respond(res,200,result);
      }catch(error){
        if(!active())return;
        const code=error instanceof PdfFileError||error instanceof PngFileError?error.code:error instanceof TextFileError?error.code:'UNAVAILABLE';
        const status={DENIED:404,NOT_FOUND:404,CONFLICT:409,UNSUPPORTED_TEXT:422,UNSUPPORTED_IMAGE:422,UNSUPPORTED_PDF:422,FILE_TOO_LARGE:413,
          INVALID_INPUT:400,UNAVAILABLE:503,CANCELLED:409}[code];
        respond(res,status,{code:code==='DENIED'?'NOT_FOUND':code});
      }
      return;
    }

    if(options.conversationFiles&&
      (raw==='/api/environment/files'||raw.startsWith('/api/environment/files?')||raw.startsWith('/api/environment/files/download?')||raw.startsWith('/api/environment/files/recorded-revision?'))){
      const files=options.conversationFiles;
      const controller=new AbortController();
      res.once('close',()=>controller.abort());
      const signal=controller.signal;
      const active=()=>!closed&&session.expires>Date.now()&&!signal.aborted;
      const currentSession=async()=>port.currentSessionId?await port.currentSessionId():(await port.read()).sessionId;
      const exactQuery=(query:URLSearchParams,fields:readonly string[])=>
        [...query.keys()].length===fields.length&&fields.every(k=>query.getAll(k).length===1);
      try{
        if(!active()){respond(res,401,{code:'LOCAL_SESSION_REQUIRED'});return;}
        const url=new URL(raw,origin),historical=url.pathname.endsWith('/recorded-revision');
        const download=historical||url.pathname.endsWith('/download');
        if(req.method==='GET'){
          if(!exactQuery(url.searchParams,historical?['sessionId','turnId','fileId','revision']:download?['sessionId','fileId','revision']:['sessionId'])){
            respond(res,400,{code:'INVALID_INPUT'});return;
          }
          const requested=url.searchParams.get('sessionId')!;
          if(requested!==await currentSession()||!active()){respond(res,404,{code:'NOT_FOUND'});return;}
          if(download){
            const fileId=url.searchParams.get('fileId')!,revision=url.searchParams.get('revision')!;
            const result=historical?await files.downloadByReceipt(requested,url.searchParams.get('turnId')!,fileId,revision,active,signal):
              await files.download(requested,fileId,revision,active,signal);
            if(requested!==await currentSession()||!active()){respond(res,404,{code:'NOT_FOUND'});return;}
            res.writeHead(200,{...result.headers,'Content-Length':result.bytes.length});
            res.end(result.bytes);return;
          }
          res.setHeader('Cache-Control','private, no-store');
          respond(res,200,files.list(requested,active,signal));return;
        }
        if(req.method!=='POST'||download||url.search){
          res.setHeader('Allow',download?'GET':'GET, POST');respond(res,405,{code:'INVALID_METHOD'});return;
        }
        if(req.headers.origin!==origin){respond(res,403,{code:'INVALID_ORIGIN'});return;}
        if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
          respond(res,415,{code:'JSON_REQUIRED'});return;
        }
        const parsed=await readJson(req,6*conversationFileMaxBytes+4096);
        if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{code:'BODY_TOO_LARGE'});return;}
        if(parsed.kind!=='valid'||!parsed.value||typeof parsed.value!=='object'||Array.isArray(parsed.value)){
          respond(res,400,{code:'INVALID_INPUT'});return;
        }
        const row=parsed.value as Record<string,unknown>;
        if(typeof row.sessionId!=='string'||row.sessionId!==await currentSession()||!active()){
          respond(res,404,{code:'NOT_FOUND'});return;
        }
        if(row.operation==='search'){
          const result=await files.search(row,active,signal);
          if(row.sessionId!==await currentSession()||!active()){respond(res,404,{code:'NOT_FOUND'});return;}
          if(!result.stillCurrent()){respond(res,409,{code:'CONFLICT'});return;}
          res.setHeader('Cache-Control','private, no-store');
          respond(res,200,{hits:result.hits});return;
        }
        const result=await files.change(row,active,signal);
        res.setHeader('Cache-Control','private, no-store');
        respond(res,200,result);
      }catch(error){
        if(res.destroyed)return;
        const code=error instanceof TextFileError?error.code:'UNAVAILABLE';
        const status={DENIED:404,NOT_FOUND:404,CONFLICT:409,UNSUPPORTED_TEXT:422,FILE_TOO_LARGE:413,
          INVALID_INPUT:400,UNAVAILABLE:503,CANCELLED:409}[code];
        respond(res,status,{code:code==='DENIED'?'NOT_FOUND':code});
      }
      return;
    }

    if(raw==='/api/environment/skills'&&options.skillCatalog){
      if(closed||session.expires<=Date.now()){respond(res,401,{code:'LOCAL_SESSION_REQUIRED'});return;}
      const catalog=options.skillCatalog;
      res.setHeader('Cache-Control','private, no-store');
      try{
        if(req.method==='GET'){respond(res,200,{...catalog.view(),modelDispatch:catalog.modelDispatch()});return;}
        if(req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{code:'INVALID_METHOD'});return;}
        if(req.headers.origin!==origin){respond(res,403,{code:'INVALID_ORIGIN'});return;}
        if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
          respond(res,415,{code:'JSON_REQUIRED'});return;
        }
        // The owner-reviewed text bundle has a bounded aggregate, including JSON escapes.
        const parsed=await readJson(req,1600*1024);
        if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{code:'BODY_TOO_LARGE'});return;}
        if(parsed.kind!=='valid'){respond(res,400,{code:'INVALID_SKILL_OPERATION'});return;}
        if(closed||session.expires<=Date.now()){respond(res,401,{code:'LOCAL_SESSION_REQUIRED'});return;}
        if(options.skillCatalog!==catalog){respond(res,409,{code:'TORI_SKILL_POLICY_STALE'});return;}
        // Library enablement and assignment are owner preferences, not helper permissions.
        const result=catalog.command(parsed.value);
        port.refreshAfterSettingsChange?.();
        respond(res,200,{...result,modelDispatch:catalog.modelDispatch()});
      }catch(error){
        const code=error instanceof SkillLibraryError?error.code:'TORI_SKILL_LIBRARY_UNAVAILABLE';
        respond(res,{TORI_SKILL_POLICY_STALE:409,TORI_SKILL_IMPORT_INVALID:422,TORI_SKILL_NOT_FOUND:404,
          TORI_SKILL_LIBRARY_UNAVAILABLE:503}[code],{code});
      }
      return;
    }

    if(options.workingMemory&&
      (raw==='/api/environment/working-memory'||raw.startsWith('/api/environment/working-memory?'))){
      const memory=options.workingMemory;
      const active=()=>!closed&&session.expires>Date.now()&&!res.destroyed;
      const selected=async()=>port.currentSessionId?await port.currentSessionId():(await port.read()).sessionId;
      res.setHeader('Cache-Control','private, no-store');
      if(!active()){respond(res,401,{code:'LOCAL_SESSION_REQUIRED'});return;}
      try{
        const url=new URL(raw,origin);
        if(req.method==='GET'){
          const id=url.searchParams.get('sessionId');
          if(!id||[...url.searchParams.keys()].length!==1){respond(res,400,{code:'INVALID_INPUT'});return;}
          if(id!==await selected()||!active()){respond(res,404,{code:'NOT_FOUND'});return;}
          const result=await memory.inspect(id,active);
          if(id!==await selected()||!active()){respond(res,404,{code:'NOT_FOUND'});return;}
          respond(res,200,{...result,automaticMemory:automaticMemoryUnavailable});return;
        }
        if(req.method!=='POST'||url.search){res.setHeader('Allow','GET, POST');respond(res,405,{code:'INVALID_METHOD'});return;}
        if(req.headers.origin!==origin){respond(res,403,{code:'INVALID_ORIGIN'});return;}
        if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
          respond(res,415,{code:'JSON_REQUIRED'});return;
        }
        const parsed=await readJson(req,workingMemoryBodyLimit);
        if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{code:'BODY_TOO_LARGE'});return;}
        if(parsed.kind!=='valid'||!parsed.value||typeof parsed.value!=='object'||Array.isArray(parsed.value)){
          respond(res,400,{code:'INVALID_INPUT'});return;
        }
        const row=parsed.value as Record<string,unknown>;
        if(typeof row.sessionId!=='string'||row.sessionId!==await selected()||!active()){respond(res,404,{code:'NOT_FOUND'});return;}
        // Only the existing manual note actions reach its native controller.
        // In particular an automatic opt-in never opens an automatic store,
        // resolves a role, or modifies the manual note.
        if(row.action!=='set-enabled'&&row.action!=='replace'&&row.action!=='delete'){
          respond(res,400,{code:'invalid'});return;
        }
        const result=await memory.change(row,active);
        port.refreshAfterSettingsChange?.();
        if(row.sessionId!==await selected()||!active()){respond(res,404,{code:'NOT_FOUND'});return;}
        respond(res,200,{...result,automaticMemory:automaticMemoryUnavailable});
      }catch(error){
        if(!active())return;
        if(error instanceof OwnerWorkingMemoryError){
          respond(res,{invalid:400,conflict:409,unavailable:404}[error.code],{code:error.code});
        }else respond(res,503,{code:'UNAVAILABLE'});
      }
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

    if(raw==='/api/environment/tools'&&options.readToolCatalog){
      res.setHeader('Cache-Control','private, no-store');
      const active=()=>!closed&&session.expires>Date.now()&&!res.destroyed&&[...sessions.values()].includes(session);
      if(!active()){respond(res,401,{code:'LOCAL_SESSION_REQUIRED'});return;}
      try{
        if(req.method==='GET'){
          const catalog=await options.readToolCatalog();
          if(!active()){respond(res,401,{code:'LOCAL_SESSION_REQUIRED'});return;}
          if(!catalog){respond(res,404,{code:'NOT_FOUND'});return;}
          respond(res,200,catalog.view());return;
        }
        if(req.method!=='POST'){res.setHeader('Allow','GET, POST');respond(res,405,{code:'INVALID_METHOD'});return;}
        if(req.headers.origin!==origin){respond(res,403,{code:'INVALID_ORIGIN'});return;}
        if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
          respond(res,415,{code:'JSON_REQUIRED'});return;
        }
        const data=await readJson(req,4096);
        if(data.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{code:'BODY_TOO_LARGE'});return;}
        if(data.kind!=='valid'){respond(res,400,{code:'TORI_TOOL_INVALID'});return;}
        const catalog=await options.readToolCatalog();
        if(!active()){respond(res,401,{code:'LOCAL_SESSION_REQUIRED'});return;}
        if(!catalog){respond(res,404,{code:'NOT_FOUND'});return;}
        const result=catalog.command(data.value);
        port.refreshAfterSettingsChange?.();
        respond(res,200,result);
      }catch(error){
        if(error instanceof ToolGrantError){
          respond(res,{TORI_TOOL_INVALID:400,TORI_TOOL_STALE:409,TORI_TOOL_UNAVAILABLE:404}[error.code],{code:error.code});
        }else respond(res,503,{code:'UNAVAILABLE'});
      }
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
