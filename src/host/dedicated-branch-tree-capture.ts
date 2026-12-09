import { ownerConversationDeleteTreeStamp,type OwnerConversationDeleteTreeTarget,type OwnerConversationDeleteTree } from '@victframework/control';
import type { DedicatedConversationTreeLifecycle } from '@mastra/libsql';
import { locateArchivedBranchTreeControl } from './branch-tree-control-locators.ts';
import { prepareArchivedTreeQualification,type ToriArchivedTreeScope } from './inline-archive-scope.ts';

/** Recompute for Prepare and Confirm from the real archive roster and native storage revision. */
export async function captureGuardedArchivedBranchTree(options:Readonly<{
  actorId:string;workspaceId:string;chatId:string;archiveRevision:number;rootThreadId:string;releaseVersion:string;
  readArchivedScope:()=>ToriArchivedTreeScope; native:Pick<DedicatedConversationTreeLifecycle,'snapshot'>;
}>) {
  const scope=options.readArchivedScope();
  if(scope.logicalSessionId!==options.chatId||scope.archiveRevision!==options.archiveRevision)throw Error('TORI_BRANCH_TREE_SCOPE_CHANGED');
  const located=locateArchivedBranchTreeControl(scope,options.actorId,options.rootThreadId);
  const native=await options.native.snapshot({rootId:scope.rootId,resourceId:scope.resourceId});
  const scoped=prepareArchivedTreeQualification(scope,native,'qualification-snapshot-not-authority');
  const tree:OwnerConversationDeleteTree=Object.freeze({nativeRootId:scoped.rootId,nativeResourceId:scoped.resourceId,
    nativeTopologyRevision:String(scoped.expectedRevision),nativeThreadIds:scoped.authorizedThreadIds,controlThreadIds:located.controlThreadIds});
  const rest={actorId:options.actorId,workspaceId:options.workspaceId,chatId:options.chatId,conversationId:located.rootConversationId,
    archiveRevision:options.archiveRevision,releaseVersion:options.releaseVersion,tree};
  const lineageRevision=ownerConversationDeleteTreeStamp(rest);
  if(!lineageRevision)throw Error('TORI_BRANCH_TREE_SCOPE_CHANGED');
  const target:OwnerConversationDeleteTreeTarget=Object.freeze({...rest,lineageRevision});
  return target;
}
