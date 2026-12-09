import { conversationIdForThreadId,mastraResourceIdForActor,mastraThreadIdForConversation } from '@victframework/mastra';
import type { ToriArchivedTreeScope } from './inline-archive-scope.ts';

const denied=()=>new Error('TORI_BRANCH_TREE_LOCATORS_UNVERIFIED');

/**
 * The real inline startTurn uses mastraThreadIdForConversation(activePath); do
 * not infer from visible cards, named titles, cached stream IDs or a child count.
 */
export function locateArchivedBranchTreeControl(scope:ToriArchivedTreeScope,ownerActorId:string,workspaceRootThreadId:string){
  if(scope.ownerId!==ownerActorId||scope.resourceId!==mastraResourceIdForActor(ownerActorId)||scope.rootId!==workspaceRootThreadId)throw denied();
  const ids=scope.members.map(member=>member.id);
  if(!ids.includes(scope.rootId)||new Set(ids).size!==ids.length)throw denied();
  const controls=new Map<string,string>();
  for(const id of ids){
    const conversationId=conversationIdForThreadId(id);
    if(!conversationId||mastraThreadIdForConversation(conversationId)!==id)throw denied();
    controls.set(id,conversationId);
  }
  const rootConversationId=controls.get(scope.rootId);
  if(!rootConversationId)throw denied();
  return Object.freeze({
    rootConversationId,
    controlThreadIds:Object.freeze([...controls.keys()].sort()),
    appPathConversationIds:Object.freeze([...controls.values()].sort()),
  });
}
