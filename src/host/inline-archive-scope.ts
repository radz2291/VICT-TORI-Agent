import {createHash} from 'node:crypto';

export type ToriArchivedTreeScope=Readonly<{
  logicalSessionId:string;
  ownerId:string;
  rootId:string;
  resourceId:string;
  archiveRevision:number;
  members:readonly Readonly<{id:string;parentId:string|null}>[];
}>;

/** Must come from the installed native reservation authority, not normal
 * Memory listBranches (which hides unknown/pending/unowned descendants). */
export type CompleteNativeTreeSnapshot=Readonly<{
  completeness:'transactionally-complete';
  rootId:string;
  resourceId:string;
  revision:bigint;
  nodes:readonly Readonly<{id:string;parentId:string|null;resourceId:string;state:'ready'|'pending'|'unknown'}>[];
}>;

const denied=()=>new Error('TORI_ARCHIVED_TREE_SCOPE_DENIED');

/** Bind a fresh read-only product scope to a native exhaustive snapshot. This
 * is not a reservation or a write permit. The caller must re-read the product
 * scope and the installed native authority rechecks revision and exact set at reserve. */
export function prepareArchivedTreeQualification(scope:ToriArchivedTreeScope,snapshot:CompleteNativeTreeSnapshot,operationId:string){
  if(!operationId||snapshot.completeness!=='transactionally-complete'||typeof snapshot.revision!=='bigint'||
    snapshot.revision<0n||snapshot.rootId!==scope.rootId||snapshot.resourceId!==scope.resourceId||
    !Number.isSafeInteger(scope.archiveRevision)||scope.archiveRevision<1)throw denied();
  const byId=new Map(scope.members.map(node=>[node.id,node.parentId]));
  const ids=[...byId.keys()].sort(), allowed=new Set(ids);
  if(scope.members.length!==ids.length||!allowed.has(scope.rootId)||snapshot.nodes.length!==ids.length)throw denied();
  const nodes=new Map<string,string|null>();
  for(const node of snapshot.nodes){
    if(!allowed.has(node.id)||nodes.has(node.id)||node.state!=='ready'||node.resourceId!==scope.resourceId||
      byId.get(node.id)!==node.parentId||(node.id===scope.rootId?node.parentId!==null:!node.parentId||!allowed.has(node.parentId)))throw denied();
    nodes.set(node.id,node.parentId);
  }
  const reachesRoot=new Set([scope.rootId]);
  for(const id of ids){
    let at=id;
    const checked=new Set<string>();
    while(!reachesRoot.has(at)){
      if(checked.has(at))throw denied();
      checked.add(at);
      const parent=nodes.get(at);
      if(!parent)throw denied();
      at=parent;
    }
    for(const id of checked)reachesRoot.add(id);
  }
  const archivedScopeStamp=createHash('sha256').update(JSON.stringify([
    'tori.archived-tree-scope@1',scope.ownerId,scope.logicalSessionId,scope.archiveRevision,scope.resourceId,scope.rootId,ids,
  ])).digest('hex');
  return Object.freeze({operationId,rootId:scope.rootId,resourceId:scope.resourceId,
    archivedScopeStamp,authorizedThreadIds:Object.freeze(ids),expectedRevision:snapshot.revision});
}
