import { lstatSync,realpathSync } from 'node:fs';
import { isAbsolute,join,relative,sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ConversationDeletionCoordinator } from '@victframework/runtime';
import { createSqliteAgentGovernanceStore,createSqliteConversationControlErasure,openDatabase } from '@victframework/store-sqlite';
import { conversationIdForThreadId,mastraThreadIdForConversation } from '@victframework/mastra';
import type { DedicatedConversationTreeLifecycle, DedicatedConversationTreeGrant } from '@mastra/libsql';
import type { OwnerConversationDeleteTreeCoordinator,OwnerConversationDeleteTreeFence } from '@victframework/control';
import type { openWorkspaceStore } from '../workspace/store.ts';
import { openInlinePaths } from './inline-path-review.ts';
import { branchTreeScopeStamp } from './dedicated-branch-tree-cold-review.ts';
import { verifyDedicatedBranchTreeReview,type DedicatedDeletionStartupPermit } from './dedicated-deletion-startup.ts';

type WorkspaceStore=ReturnType<typeof openWorkspaceStore>;
type ColdAuthority=NonNullable<WorkspaceStore['deletionAuthority']>;
type OpenNative=(
  verifyArchivedFence:(grant:DedicatedConversationTreeGrant)=>boolean,
)=>Promise<Readonly<{authority:DedicatedConversationTreeLifecycle;databasePath:string;close():Promise<void>|void}>>;

const denied=()=>new Error('TORI_GUARDED_TREE_CLEANUP_PENDING');
const steps=['application-domain','control-tree','memory-tree','cold-database-files'] as const;
const sameIds=(a:readonly string[],b:readonly string[])=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());

function ownedFile(directory:string,name:string) {
  const path=join(directory,name);
  const file=lstatSync(path,{throwIfNoEntry:false});
  if(!file?.isFile()||file.isSymbolicLink()||realpathSync(path)!==path)throw denied();
  return path;
}
function coldCompact(path:string,directory:string){
  const actual=realpathSync(path),within=relative(directory,actual);
  const file=lstatSync(path);
  if(actual!==path||!within||within==='..'||within.startsWith('..'+sep)||isAbsolute(within)||
    !file.isFile()||file.isSymbolicLink())throw denied();
  const db=new DatabaseSync(path);
  let expectedBytes:number;
  try{
    db.exec('PRAGMA busy_timeout=0; PRAGMA mmap_size=0; PRAGMA secure_delete=ON; PRAGMA synchronous=FULL;');
    const checkpoint=()=>{
      const state=db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
      if(!state||state.busy!==0||(state.log!==0&&state.log!==-1)||(state.checkpointed!==0&&state.checkpointed!==-1))throw denied();
    };
    checkpoint();
    db.exec('VACUUM;');
    checkpoint();
    expectedBytes=Number(db.prepare('PRAGMA page_count').get()?.page_count)*Number(db.prepare('PRAGMA page_size').get()?.page_size);
    if(!Number.isSafeInteger(expectedBytes)||expectedBytes<=0||db.prepare('PRAGMA quick_check').get()?.quick_check!=='ok')throw denied();
  }finally{db.close();}
  // SQLite on Windows can report successful compaction while a mapped file
  // retains its old physical tail. Require the closed file's exact extent.
  const compacted=lstatSync(path);
  if(!compacted.isFile()||compacted.isSymbolicLink()||compacted.size!==expectedBytes||realpathSync(path)!==path)throw denied();
}

/**
 * Real cleanup adapter for the existing VICT OwnerConversationDeleteCommand.
 * The warm phase only records a normal pending VICT coordinator intent. The
 * exclusive cold phase reserves native scope first, then group Control/app,
 * then native leaves + closed file compaction. No route or package fallback.
 */
export function createDedicatedBranchTreeCleanup(options:Readonly<{
  directory:string;startup:DedicatedDeletionStartupPermit;selectedReleaseVersion:string;phase:'warm'|'cold';
  openAppAuthority:()=>Readonly<{authority:ColdAuthority;close():void}>;
  openGuardedNative?:OpenNative;
}>):OwnerConversationDeleteTreeCoordinator {
  const directory=realpathSync(options.directory);
  function requireLease(){
    if(!verifyDedicatedBranchTreeReview(directory,options.startup))throw denied();
  }
  const app=<T>(f:(authority:ColdAuthority)=>T):T=>{
    requireLease();
    const domain=options.openAppAuthority();
    try{return f(domain.authority);}finally{domain.close();}
  };
  const scopeFor=(fence:OwnerConversationDeleteTreeFence)=>{
    const {target}=fence;
    const tree=target.tree;
    const expectedRevision=BigInt(tree.nativeTopologyRevision);
    const digest=branchTreeScopeStamp(target,{rootId:tree.nativeRootId,resourceId:tree.nativeResourceId,
      expectedRevision,authorizedThreadIds:tree.nativeThreadIds},tree.controlThreadIds);
    if(digest!==target.lineageRevision||target.releaseVersion!==options.selectedReleaseVersion||
      !sameIds(tree.nativeThreadIds,tree.controlThreadIds))throw denied();
    const rootConversationId=conversationIdForThreadId(tree.nativeRootId);
    if(!rootConversationId||rootConversationId!==target.conversationId||mastraThreadIdForConversation(rootConversationId)!==tree.nativeRootId)throw denied();
    const appPaths=tree.nativeThreadIds.map(id=>{
      const mapped=conversationIdForThreadId(id);
      if(!mapped||mastraThreadIdForConversation(mapped)!==id)throw denied();
      return mapped;
    });
    const native=Object.freeze({
      operationId:'vict-tree-'+fence.receiptId,rootId:tree.nativeRootId,resourceId:tree.nativeResourceId,
      archivedScopeStamp:digest,authorizedThreadIds:Object.freeze([...tree.nativeThreadIds]),expectedRevision,
    });
    const control=Object.freeze({actorId:target.actorId,ownerReceiptId:fence.receiptId,lineageRevision:digest,
      threadIds:Object.freeze([...tree.controlThreadIds])});
    return {native,control,rootConversationId,appPaths};
  };
  return Object.freeze({
    async deleteConversationTree(fence:OwnerConversationDeleteTreeFence){
      requireLease();
      const {target}=fence;
      const scope=scopeFor(fence);
      const deniedReceipt={status:'pending' as const,receiptId:fence.receiptId,
        operationId:scope.native.operationId,lineageRevision:scope.native.archivedScopeStamp,completedSteps:[]};
      const verifyCurrent=()=>app(authority=>authority.verifyControlTreeFence(scope.control));
      if(!verifyCurrent())return deniedReceipt;
      const journal=createSqliteAgentGovernanceStore({path:join(directory,'deletion-journal.sqlite')});
      try{
        const coordinator=new ConversationDeletionCoordinator({governance:journal,
          domain:{async deleteConversation(conversationId){
            if(options.phase!=='cold'||!options.openGuardedNative||conversationId!==target.conversationId||!verifyCurrent())throw denied();
            // Fail closed before Control/application erasure if native says the confirmed set is stale or unauthorized.
            const memory=await options.openGuardedNative(candidate=>
              candidate.operationId===scope.native.operationId&&candidate.archivedScopeStamp===scope.native.archivedScopeStamp&&
              candidate.resourceId===scope.native.resourceId&&candidate.rootId===scope.native.rootId&&
              candidate.expectedRevision===scope.native.expectedRevision&&sameIds(candidate.authorizedThreadIds,scope.native.authorizedThreadIds)&&verifyCurrent());
            try{
              const accepted=await memory.authority.reserve(scope.native);
              if(accepted!=='reserved'&&accepted!=='replayed')throw denied();
            }finally{await memory.close();}
            const control=openDatabase({path:ownedFile(directory,'switch-control.sqlite'),busyTimeoutMs:250});
            try{
              const eraser=createSqliteConversationControlErasure({database:control.db,verifyFence:()=>false,
                verifyTreeFence:binding=>binding.ownerReceiptId===scope.control.ownerReceiptId&&binding.lineageRevision===scope.control.lineageRevision&&
                  sameIds(binding.threadIds,scope.control.threadIds)&&app(authority=>authority.verifyControlTreeFence(binding))});
              if(eraser.eraseTree(scope.control).status!=='erased')throw denied();
            }finally{control.close();}
            const paths=openInlinePaths(directory);
            try{paths.eraseArchivedMembership({sessionId:target.chatId,rootConversationId:scope.rootConversationId,
              expectedConversationIds:scope.appPaths},verifyCurrent);}finally{paths.close();}
            return app(authority=>authority.eraseWorkspaceMetadata(fence));
          }},
          memory:{async deleteConversationThread(conversationId){
            if(options.phase!=='cold'||!options.openGuardedNative||conversationId!==target.conversationId||!verifyCurrent())throw denied();
            const open=()=>options.openGuardedNative!(candidate=>
              candidate.operationId===scope.native.operationId&&candidate.archivedScopeStamp===scope.native.archivedScopeStamp&&
              candidate.resourceId===scope.native.resourceId&&candidate.rootId===scope.native.rootId&&
              candidate.expectedRevision===scope.native.expectedRevision&&sameIds(candidate.authorizedThreadIds,scope.native.authorizedThreadIds)&&verifyCurrent());
            const store=await open();
            const observed=new Set<string>();
            const nativeFile=store.databasePath;
            try {
              for(;;){
                const step=await store.authority.eraseNext(scope.native);
                if(step.erasedThreadId){
                  if(!scope.native.authorizedThreadIds.includes(step.erasedThreadId)||observed.has(step.erasedThreadId))throw denied();
                  observed.add(step.erasedThreadId);
                }
                if(step.status==='completed')break;
                if(!step.erasedThreadId||step.erasedThreadId===scope.native.rootId)throw denied();
              }
            }finally{await store.close();}
            if(!verifyCurrent())throw denied();
            for(const p of [nativeFile,ownedFile(directory,'switch-control.sqlite'),
              ownedFile(directory,'workspaces.sqlite'),ownedFile(directory,'inline-native-paths.review.sqlite')])coldCompact(p,directory);
            const reopened=await open();
            try {
              const after=await reopened.authority.eraseNext(scope.native);
              if(after.status!=='completed'||after.erasedThreadId!==undefined||!verifyCurrent())throw denied();
            }finally{await reopened.close();}
            return {deleted:observed.size>0};
          }},
        });
        const result=await coordinator.deleteConversation({actorId:target.actorId,conversationId:target.conversationId});
        const durable=await journal.getDeletionIntent('vict-del-'+target.conversationId);
        return result.status==='completed'&&durable?.state==='completed'&&durable.actorId===target.actorId&&
          durable.conversationId===target.conversationId&&durable.receipts.map(r=>r.step).join(',')==='application-domain,memory-store'
          ?{...deniedReceipt,status:'completed' as const,completedSteps:steps}:deniedReceipt;
      }finally{journal.close();}
    },
  });
}
