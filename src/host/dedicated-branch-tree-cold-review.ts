import { createHash } from 'node:crypto';
import { lstatSync,realpathSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDedicatedDeletionHost,verifyDedicatedBranchTreeReview,type DedicatedDeletionStartupPermit } from './dedicated-deletion-startup.ts';

type DurableOwnerFence=Readonly<{
  receiptId:string; actorId:string; workspaceId:string;chatId:string;
  conversationId:string;archiveRevision:number;releaseVersion:string;lineageRevision:string;
}>;
export type BranchTreeColdPlan=Readonly<{
  confirmed:DurableOwnerFence;
  native:Readonly<{
    operationId:string;rootId:string;resourceId:string;archivedScopeStamp:string;
    authorizedThreadIds:readonly string[];expectedRevision:bigint;
  }>;
  controlThreadIds:readonly string[];
}>;
type RetentionReceipt=Readonly<{
  ownerReceiptId:string;operationId:string;lineageRevision:string;
  state:'pending'|'complete';
  nativeTree:boolean;allControlThreads:boolean;applicationDomain:boolean;
  memoryColdCheckpoint:boolean;controlAndWorkspaceColdCheckpoint:boolean;
}>;
export type DedicatedBranchTreeColdAuthority=Readonly<{
  /** Source-backed native VICT inspection of the selected release, not a UI label. */
  inspectSelectedOwnerAction:(permit:DedicatedDeletionStartupPermit)=>Promise<Readonly<{
    releaseVersion:string; resourceId:string; actionId:string; sourceStamp:string;
    effect:'irreversible'; execution:'governed-owner-command';
  }>|null>;
  /** This must read the persisted VICT command/Control journal, not a browser grant or a fresh projection. */
  loadDurablePlan:(permit:DedicatedDeletionStartupPermit,fence:DurableOwnerFence)=>Promise<BranchTreeColdPlan|null>;
  /** Installed authority may continue only this exact confirmed plan under the supplied startup lease. */
  resumeCold:(permit:DedicatedDeletionStartupPermit,plan:BranchTreeColdPlan)=>Promise<RetentionReceipt>;
  /** Reads back durable settlement; transport does not synthesize a final outcome. */
  readDurableSettlement:(permit:DedicatedDeletionStartupPermit,plan:BranchTreeColdPlan)=>Promise<RetentionReceipt|null>;
}>;
const denied=()=>new Error('TORI_BRANCH_TREE_COLD_AUTHORITY_UNAVAILABLE');
const opaque=(value:unknown)=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/.test(value);
const treeRevision=(value:unknown)=>typeof value==='string'&&/^branch-tree-v1:[a-f0-9]{64}$/.test(value);
const release=(value:unknown)=>typeof value==='string'&&/^v1_[a-f0-9]{64}$/.test(value);
const sameFence=(a:DurableOwnerFence,b:DurableOwnerFence)=>
  a.receiptId===b.receiptId&&a.actorId===b.actorId&&a.workspaceId===b.workspaceId&&
  a.chatId===b.chatId&&a.conversationId===b.conversationId&&a.archiveRevision===b.archiveRevision&&
  a.releaseVersion===b.releaseVersion&&a.lineageRevision===b.lineageRevision;
const distinctOpaque=(ids:readonly string[])=>Array.isArray(ids)&&ids.length>0&&ids.every(opaque)&&new Set(ids).size===ids.length;

function readConfirmedFences(directory:string) {
  const path=join(directory,'workspaces.sqlite');
  const file=lstatSync(path,{throwIfNoEntry:false});
  if(!file)return [];
  if(!file.isFile()||file.isSymbolicLink()||realpathSync(path)!==path)throw denied();
  const db=new DatabaseSync(path,{readOnly:true});
  try {
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tori_conversation_deletion_fence'").get())return [];
    return db.prepare("SELECT receipt,chat_id,conversation_id,target FROM tori_conversation_deletion_fence WHERE state='deleting' ORDER BY receipt").all().map(row=>{
      const f={...JSON.parse(String(row.target)),receiptId:row.receipt} as DurableOwnerFence;
      if(!opaque(f.receiptId)||!opaque(f.actorId)||!opaque(f.workspaceId)||!opaque(f.chatId)||!opaque(f.conversationId)||
        row.chat_id!==f.chatId||row.conversation_id!==f.conversationId||!Number.isSafeInteger(f.archiveRevision)||f.archiveRevision<0||
        !treeRevision(f.lineageRevision)||!release(f.releaseVersion))throw denied();
      return f;
    });
  }finally{db.close();}
}

function hasDurableOwnerIntent(directory:string,fence:DurableOwnerFence) {
  const path=join(directory,'deletion-journal.sqlite');
  const file=lstatSync(path,{throwIfNoEntry:false});
  if(!file?.isFile()||file.isSymbolicLink()||realpathSync(path)!==path)return false;
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    const record=db.prepare('SELECT actor_id,conversation_id,state FROM vict_agent_deletion_intent WHERE intent_id=?')
      .get('vict-del-'+fence.conversationId);
    // The journal and exact Tori confirmation receipt must both exist. A completed VICT intent can
    // be replayed only to recover the UI fence; no arbitrary initial records are manufactured here.
    return record?.actor_id===fence.actorId&&record.conversation_id===fence.conversationId;
  }finally{db.close();}
}

// Canonical confirmation-time preimage: no content, title, or raw credential.
export function branchTreeScopeStamp(
  fence:Omit<DurableOwnerFence,'receiptId'|'lineageRevision'>,
  native:Omit<BranchTreeColdPlan['native'],'operationId'|'archivedScopeStamp'>,
  controlThreadIds:readonly string[],
){
  return 'branch-tree-v1:'+createHash('sha256').update(JSON.stringify([
    fence.actorId,fence.workspaceId,fence.chatId,fence.conversationId,fence.archiveRevision,fence.releaseVersion,
    native.rootId,native.resourceId,String(native.expectedRevision),[...native.authorizedThreadIds].sort(),[...controlThreadIds].sort(),
  ])).digest('hex');
}

function exactPlan(fence:DurableOwnerFence,plan:BranchTreeColdPlan|null):plan is BranchTreeColdPlan {
  if(!plan||!sameFence(fence,plan.confirmed))return false;
  const native=plan.native;
  return native.operationId==='vict-tree-'+fence.receiptId&&opaque(native.operationId)&&opaque(native.rootId)&&opaque(native.resourceId)&&
    native.archivedScopeStamp===fence.lineageRevision&&typeof native.expectedRevision==='bigint'&&native.expectedRevision>=0n&&
    distinctOpaque(native.authorizedThreadIds)&&native.authorizedThreadIds.includes(native.rootId)&&distinctOpaque(plan.controlThreadIds)&&
    plan.controlThreadIds.includes('vict-conv-'+fence.conversationId)&&
    branchTreeScopeStamp(fence,native,plan.controlThreadIds)===fence.lineageRevision;
}
function allComplete(plan:BranchTreeColdPlan,receipt:RetentionReceipt|null) {
  return receipt?.ownerReceiptId===plan.confirmed.receiptId&&receipt.operationId===plan.native.operationId&&
    receipt.lineageRevision===plan.confirmed.lineageRevision&&receipt.state==='complete'&&receipt.nativeTree===true&&
    receipt.allControlThreads===true&&receipt.applicationDomain===true&&receipt.memoryColdCheckpoint===true&&
    receipt.controlAndWorkspaceColdCheckpoint===true;
}

/**
 * Dedicated branch review transport only. No default host calls this and no candidate authority is
 * loaded here. Keep startup closed until both exact durable retention receipt and Workspace fence
 * settlement agree; missing package, existing leaf-only plans and uncertain state fail closed.
 */
export async function openDedicatedBranchTreeColdReview<T extends {close():Promise<void>|void}>(options:Readonly<{
  directory:string;
  selectedReleaseVersion:string;
  declaredResourceId:string;
  loadInstalledAuthority:(permit:DedicatedDeletionStartupPermit)=>Promise<DedicatedBranchTreeColdAuthority|null>;
  openVerifiedReviewRoutes:(permit:DedicatedDeletionStartupPermit)=>Promise<T>;
}>) {
  if(!release(options.selectedReleaseVersion)||!opaque(options.declaredResourceId))throw denied();
  const root=realpathSync(options.directory);
  return openDedicatedDeletionHost({directory:options.directory,mode:'branch-tree-review',
    async recover(permit){
      if(!verifyDedicatedBranchTreeReview(root,permit))throw denied();
      const fences=readConfirmedFences(root);
      const installed=await options.loadInstalledAuthority(permit);
      if(!installed)throw denied();
      const declared=await installed.inspectSelectedOwnerAction(permit);
      if(!declared||declared.releaseVersion!==options.selectedReleaseVersion||declared.resourceId!==options.declaredResourceId||
        declared.actionId!=='conversation.delete'||!/^sha256:[a-f0-9]{64}$/.test(declared.sourceStamp)||
        declared.effect!=='irreversible'||declared.execution!=='governed-owner-command')throw denied();
      // Validate every persisted operation before executing the first. There is no foreground mutation.
      const plans=[];
      for(const fence of fences){
        if(fence.releaseVersion!==declared.releaseVersion||!hasDurableOwnerIntent(root,fence))throw denied();
        const plan=await installed.loadDurablePlan(permit,fence);
        if(!exactPlan(fence,plan))throw denied();
        plans.push(plan);
      }
      for(const plan of plans){
        if(!verifyDedicatedBranchTreeReview(root,permit))throw denied();
        await installed.resumeCold(permit,plan);
        if(!allComplete(plan,await installed.readDurableSettlement(permit,plan)))throw denied();
      }
      // Reuse the existing gate's independent read of committed workspace fences before routes.
      return {pending:readConfirmedFences(root).length};
    },
    openRoutes:options.openVerifiedReviewRoutes,
  });
}
