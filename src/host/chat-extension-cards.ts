import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { NativeActionRequest } from '@victframework/application';
import type { UiLocalStateDecl, UiRenderPlan } from '@victframework/ui';
import type { ExtensionActivation, ExtensionLifecycle, WorkspaceExtensionMount } from '../extensions/ui-contract.ts';

export type ChatCardChoice=Readonly<{prompt:string;options:readonly Readonly<{id:string;label:string}>[]}>;
export type RegisteredChatCard=Readonly<{
  extensionId:string; contributionId:string; revision:string; documentId:string; documentRevision:string;
  offerActionId:string; answerActionId:string;
  parseOffer(value:unknown):ChatCardChoice|undefined;
}>;
type CardDocument=Readonly<{plan:UiRenderPlan;localState:Readonly<Record<string,UiLocalStateDecl>>}>;
export type ChatExtensionCardView=Readonly<{
  id:string; turnId:string; revision:number; prompt:string; options:ChatCardChoice['options'];
  selected?:string;
}> & (Readonly<{historical:true;answerActionId?:never;document?:never}> |
  Readonly<{historical?:false;answerActionId:string;document:CardDocument}>);
export type ChatExtensionAnswer=Readonly<{cardId:string;requestId:string;expectedRevision:number;optionId:string}>;
type Scope=Readonly<{actorId:string;workspaceId:string;sessionId:string;threadId:string}>;
type CardRow={
  id:string; actor_id:string; workspace_id:string; session_id:string; thread_id:string;
  extension_id:string; release_version:string; occurrence:number; epoch:number;
  contribution_id:string; contribution_revision:string; turn_id:string; offer_run_id:string;
  payload:string; expires_at:number; revision:number; selected:string|null; answer_key:string|null; answer_run_id:string|null;
};
type Options={
  storePath:string; lifecycle:ExtensionLifecycle; registrations:readonly RegisteredChatCard[];
  current():WorkspaceExtensionMount|undefined;
  authorizeSession(actorId:string,workspaceId:string,sessionId:string):Promise<Readonly<{id:string;workspaceId:string;threadId:string}>|undefined>|Readonly<{id:string;workspaceId:string;threadId:string}>|undefined;
  document(id:string,revision:string):CardDocument|undefined;
  questionLifetimeMs:number;now?:()=>number;onChanged?:()=>void;
};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9._:-]{1,128}$/.test(v);
const record=(v:unknown):Record<string,unknown>|undefined=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:undefined;
const sameMount=(a:WorkspaceExtensionMount,b:WorkspaceExtensionMount|undefined)=>!!b&&a.host===b.host&&a.generation===b.generation&&
  a.appId===b.appId&&a.workspaceId===b.workspaceId&&a.selection.releaseVersion===b.selection.releaseVersion&&a.selection.occurrence===b.selection.occurrence;
const sameScope=(r:CardRow,s:Scope)=>r.actor_id===s.actorId&&r.workspace_id===s.workspaceId&&r.session_id===s.sessionId&&r.thread_id===s.threadId;
const activationOf=(r:CardRow):ExtensionActivation=>({extensionId:r.extension_id,releaseVersion:r.release_version,selectionOccurrence:r.occurrence,epoch:r.epoch});
const exactText=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&!/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value);

export function parseChatExtensionAnswer(v:unknown):ChatExtensionAnswer|undefined {
  const r=record(v);
  if(r&&Object.keys(r).length===4&&id(r.cardId)&&id(r.requestId)&&id(r.optionId)&&
    typeof r.expectedRevision==='number'&&Number.isSafeInteger(r.expectedRevision)&&r.expectedRevision>0)
    return {cardId:r.cardId,requestId:r.requestId,expectedRevision:r.expectedRevision,optionId:r.optionId};
}
function normalizeChoice(value:unknown):ChatCardChoice|undefined {
  const r=record(value);
  if(!r||!exactText(r.prompt)||!Array.isArray(r.options)||!r.options.length)return;
  const normalized:{id:string;label:string}[]=[];
  const seen=new Set<string>();
  for(const item of r.options){
    const o=record(item);
    if(!o||!id(o.id)||!exactText(o.label)||seen.has(o.id))return;
    seen.add(o.id);
    normalized.push({id:o.id,label:o.label});
  }
  return {prompt:r.prompt,options:normalized};
}
function normalize(registration:RegisteredChatCard,value:unknown):ChatCardChoice|undefined{
  try {return normalizeChoice(registration.parseOffer(value));}catch{return;}
}
const scopeValues=(s:Scope)=>[s.actorId,s.workspaceId,s.sessionId,s.threadId] as const;
type ActiveAnswer={scope:Scope; mount:WorkspaceExtensionMount; row:CardRow;input:ChatExtensionAnswer;registration:RegisteredChatCard};
export function createChatExtensionCards(options:Options){
  if(!Number.isSafeInteger(options.questionLifetimeMs)||options.questionLifetimeMs<=0)throw Error('Chat card expiry is required.');
  const keys=options.registrations.map(r=>JSON.stringify([r.extensionId,r.contributionId,r.revision]));
  if(new Set(keys).size!==keys.length)throw Error('Duplicate chat card registration.');
  const contexts=new AsyncLocalStorage<ActiveAnswer>();
  const active=new WeakSet<ActiveAnswer>();
  const now=options.now??Date.now;
  const db=new DatabaseSync(options.storePath);
  let open=true;
  function changed(){try{options.onChanged?.();}catch{/* Notification is not effect authority. */}}
  const listeners=new Set<()=>void>();
  function broadcast(){changed();for(const listener of listeners)try{listener();}catch{/* Projection only. */}}
  try{db.exec(`
    CREATE TABLE IF NOT EXISTS tori_chat_extension_card(
      id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, workspace_id TEXT NOT NULL, session_id TEXT NOT NULL, thread_id TEXT NOT NULL,
      extension_id TEXT NOT NULL, release_version TEXT NOT NULL, occurrence INTEGER NOT NULL, epoch INTEGER NOT NULL,
      contribution_id TEXT NOT NULL, contribution_revision TEXT NOT NULL, turn_id TEXT NOT NULL, offer_run_id TEXT NOT NULL,
      payload TEXT NOT NULL, expires_at INTEGER NOT NULL, revision INTEGER NOT NULL, selected TEXT, answer_key TEXT, answer_run_id TEXT,
      UNIQUE(actor_id,workspace_id,session_id,thread_id,extension_id,release_version,occurrence,epoch,contribution_id,contribution_revision,turn_id),
      CHECK ((selected IS NULL)=(answer_key IS NULL)),CHECK ((selected IS NULL)=(answer_run_id IS NULL))
    );
    CREATE INDEX IF NOT EXISTS tori_chat_card_scope ON tori_chat_extension_card(actor_id,workspace_id,session_id,thread_id);
  `);}catch(e){db.close();throw e;}
  function row(cardId:string){return db.prepare('SELECT * FROM tori_chat_extension_card WHERE id=?').get(cardId) as CardRow|undefined;}
  function registrationFor(r:CardRow){return options.registrations.find(x=>x.extensionId===r.extension_id&&x.contributionId===r.contribution_id&&x.revision===r.contribution_revision);}
  function currentMount(m:WorkspaceExtensionMount,scope:Scope){return open&&m.workspaceId===scope.workspaceId&&sameMount(m,options.current());}
  async function scoped(actorId:string,workspaceId:string,sessionId:string,mount:WorkspaceExtensionMount):Promise<Scope|undefined>{
    if(!open||workspaceId!==mount.workspaceId)return;
    const session=await options.authorizeSession(actorId,workspaceId,sessionId);
    if(!open||!session||session.id!==sessionId||session.workspaceId!==workspaceId||!sameMount(mount,options.current()))return;
    return {actorId,workspaceId,sessionId,threadId:session.threadId};
  }
  async function currentScope(scope:Scope,m:WorkspaceExtensionMount){
    const expected=await scoped(scope.actorId,scope.workspaceId,scope.sessionId,m);
    return !!expected&&expected.threadId===scope.threadId&&currentMount(m,scope);
  }
  async function permittedAnswer(ctx:ActiveAnswer){
    return active.has(ctx)&&await currentScope(ctx.scope,ctx.mount)&&await options.lifecycle.authorizes(activationOf(ctx.row))
      &&currentMount(ctx.mount,ctx.scope)&&options.lifecycle.isCurrent(activationOf(ctx.row));
  }
  function parseRow(r:CardRow,registration:RegisteredChatCard){
    try{return normalize(registration,JSON.parse(r.payload));}catch{return;}
  }
  return Object.freeze({
    subscribe(notify:()=>void){if(open)listeners.add(notify);return ()=>listeners.delete(notify);},
    notify(){if(open)broadcast();},
    async recordOffer(input:Scope & {registration:RegisteredChatCard;activation:ExtensionActivation;turnId:string;nativeRunId:string;value:unknown;signal?:AbortSignal;stillToolCurrent?:()=>boolean}){
      const registration=input.registration,m=options.current();
      const a=input.activation;
      const choice=normalize(registration,input.value);
      if(!open||!m||input.signal?.aborted||!options.registrations.includes(registration)||!choice||
        a.extensionId!==registration.extensionId||m.selection.releaseVersion!==a.releaseVersion||m.selection.occurrence!==a.selectionOccurrence||
        !id(input.turnId)||!id(input.nativeRunId)||!await currentScope(input,m)||!await options.lifecycle.authorizes(a)||
        !currentMount(m,input)||!options.lifecycle.isCurrent(a)||input.signal?.aborted)return false;
      if(!options.document(registration.documentId,registration.documentRevision))return false;
      const expiresAt=now()+options.questionLifetimeMs;
      if(!Number.isSafeInteger(expiresAt))return false;
      if(input.stillToolCurrent?.()===false)return false;
      const inserted=db.prepare(`INSERT OR IGNORE INTO tori_chat_extension_card
        (id,actor_id,workspace_id,session_id,thread_id,extension_id,release_version,occurrence,epoch,
         contribution_id,contribution_revision,turn_id,offer_run_id,payload,expires_at,revision)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`)
        .run(randomUUID(),...scopeValues(input),a.extensionId,a.releaseVersion,a.selectionOccurrence,a.epoch,
          registration.contributionId,registration.revision,input.turnId,input.nativeRunId,JSON.stringify(choice),expiresAt);
      if(inserted.changes)broadcast();
      return true;
    },
    async read(actorId:string,workspaceId:string,sessionId:string,history:readonly {role:string;replyToRun?:string;completion?:string}[]){
      const m=options.current();
      if(!m)return [];
      const scope=await scoped(actorId,workspaceId,sessionId,m);
      if(!scope)return [];
      const origins=new Set(history.filter(x=>x.role==='assistant'&&!x.completion&&x.replyToRun).map(x=>x.replyToRun));
      // Saved presentation belongs to the transcript. A current activation
      // gates visibility, while only the originating activation can act.
      const rows=db.prepare(`SELECT * FROM tori_chat_extension_card WHERE actor_id=? AND workspace_id=? AND session_id=? AND thread_id=?
        ORDER BY rowid`).all(...scopeValues(scope)) as unknown as CardRow[];
      const projected:{view:ChatExtensionCardView;visibleWith:ExtensionActivation}[]=[];
      const visibility=new Map<string,ExtensionActivation|undefined>();
      for(const r of rows){
        if(!open||!origins.has(r.turn_id))continue;
        if(!options.registrations.some(reg=>reg.extensionId===r.extension_id&&reg.contributionId===r.contribution_id))continue;
        if(!visibility.has(r.extension_id)){
          const enabled=options.lifecycle.capture(r.extension_id);
          visibility.set(r.extension_id,enabled&&await options.lifecycle.authorizes(enabled)?enabled:undefined);
        }
        const enabled=visibility.get(r.extension_id);
        if(!enabled||!currentMount(m,scope)||!options.lifecycle.isCurrent(enabled))continue;
        const fresh=row(r.id);
        if(!fresh)continue;
        let choice:ChatCardChoice|undefined;
        try{choice=normalizeChoice(JSON.parse(fresh.payload));}catch{continue;}
        if(!choice||(fresh.selected&&!choice.options.some(option=>option.id===fresh.selected)))continue;
        const view={id:fresh.id,turnId:fresh.turn_id,revision:fresh.revision,prompt:choice.prompt,options:choice.options,
          ...(fresh.selected?{selected:fresh.selected}:{})};
        const registration=options.lifecycle.isCurrent(activationOf(fresh))?registrationFor(fresh):undefined;
        const document=registration&&options.document(registration.documentId,registration.documentRevision);
        projected.push({visibleWith:enabled,view:registration&&document&&(fresh.selected||fresh.expires_at>now())
          ?{...view,answerActionId:registration.answerActionId,document}:{...view,historical:true}});
      }
      return await currentScope(scope,m)?projected.flatMap(({view,visibleWith})=>
        options.lifecycle.isCurrent(visibleWith)?[view]:[]):[];
    },
    async answer(actorId:string,workspaceId:string,sessionId:string,input:unknown){
      const request=parseChatExtensionAnswer(input),m=options.current();
      if(!request||!m)return false;
      const scope=await scoped(actorId,workspaceId,sessionId,m);
      if(!scope)return false;
      const saved=row(request.cardId),registration=saved&&registrationFor(saved);
      if(!saved||!registration||!sameScope(saved,scope)||!options.lifecycle.isCurrent(activationOf(saved)))return false;
      const ctx:ActiveAnswer={scope,mount:m,row:saved,input:request,registration};
      active.add(ctx);
      try {
        return await contexts.run(ctx,async()=>{
          if(!await permittedAnswer(ctx))return false;
          const effect=await m.host.dispatch({actionId:registration.answerActionId,generation:m.generation,input:request},ctx);
          if(!effect.ok||effect.receipt?.actionId!==registration.answerActionId||effect.receipt.generation!==m.generation||
            effect.receipt.releaseVersion!==m.selection.releaseVersion||effect.receipt.runStatus!=='completed'||!await permittedAnswer(ctx))return false;
          const durable=row(request.cardId);
          return durable?.answer_key===request.requestId&&durable.selected===request.optionId;
        });
      }catch{return false;}
      finally{active.delete(ctx);}
    },
    async authorizeAnswer({request,context,selectionRevision,releaseVersion}:{
      request:NativeActionRequest;context:unknown;selectionRevision:number;releaseVersion:string;
    }){
      const ctx=contexts.getStore();
      if(!ctx||ctx!==context||request.actionId!==ctx.registration.answerActionId||request.generation!==ctx.mount.generation||
        selectionRevision!==ctx.mount.selection.occurrence||releaseVersion!==ctx.mount.selection.releaseVersion||
        JSON.stringify(parseChatExtensionAnswer(request.input))!==JSON.stringify(ctx.input)||!await permittedAnswer(ctx))return;
      return {actor:ctx.scope.actorId,permissions:[ctx.registration.answerActionId]};
    },
    async commitAnswer(input:unknown,nativeRunId:string){
      const ctx=contexts.getStore(),request=parseChatExtensionAnswer(input);
      if(!ctx||!request||!id(nativeRunId)||JSON.stringify(request)!==JSON.stringify(ctx.input)||!await permittedAnswer(ctx))
        return {accepted:false};
      const r=row(request.cardId);
      if(!r||!sameScope(r,ctx.scope)||!options.lifecycle.isCurrent(activationOf(r)))return {accepted:false};
      if(r.selected)return {accepted:r.answer_key===request.requestId&&r.selected===request.optionId&&r.revision===request.expectedRevision+1};
      const choice=parseRow(r,ctx.registration);
      if(r.expires_at<=now()||r.revision!==request.expectedRevision||!choice?.options.some(o=>o.id===request.optionId))return {accepted:false};
      const committed=db.prepare(`UPDATE tori_chat_extension_card SET selected=?,answer_key=?,answer_run_id=?,revision=revision+1
        WHERE id=? AND revision=? AND selected IS NULL`).run(request.optionId,request.requestId,nativeRunId,r.id,request.expectedRevision);
      if(committed.changes)broadcast();
      return {accepted:committed.changes===1};
    },
    close(){if(open){open=false;listeners.clear();db.close();}},
  });
}

