import type { WorkspaceView } from '../browser/port.ts';
import type { InlineVersionView } from '../browser/inline-version-port.ts';

type Row=WorkspaceView['messages'][number];
type Edge={readonly conversationId:string;readonly parentConversationId:string;readonly cutoffMessageId:string;readonly includeBranchPoint?:false};

export async function projectInlineVersions(input:{
  active:string; pathIds:readonly string[]; current:readonly Row[];
  read(pathId:string):Promise<readonly Row[]>;
  parent(pathId:string):Promise<Edge|null>;
}):Promise<{view:InlineVersionView; moves:ReadonlyMap<string,{previous?:string;next?:string}>}>{
  if(!input.current.some(row=>row.role==='user'))return {view:{items:[]},moves:new Map()};
  const variants=new Map<string,{id:string;path:string}>();
  const group=new Map<string,string>();
  function find(id:string){let cursor=id;while(group.has(cursor))cursor=group.get(cursor)!;return cursor;}
  const histories=new Map<string,readonly Row[]>([[input.active,input.current]]);
  async function history(id:string){if(!histories.has(id))histories.set(id,await input.read(id));return histories.get(id)!;}
  for(const id of input.pathIds){
    const edge=await input.parent(id);
    if(!edge||edge.includeBranchPoint!==false)continue;
    const parentRows=await history(edge.parentConversationId);
    const position=parentRows.findIndex(row=>row.id===edge.cutoffMessageId&&row.role==='user');
    if(position<0)continue;
    const changed=(await history(id))[position];
    if(changed?.role!=='user'||changed.id===edge.cutoffMessageId)continue;
    const parent=find(edge.cutoffMessageId), child=find(changed.id);
    if(parent!==child)group.set(child,parent);
    if(!variants.has(edge.cutoffMessageId))variants.set(edge.cutoffMessageId,{id:edge.cutoffMessageId,path:edge.parentConversationId});
    variants.set(changed.id,{id:changed.id,path:id});
  }
  const items=[],moves=new Map<string,{previous?:string;next?:string}>();
  for(const message of input.current){
    if(message.role!=='user')continue;
    const members=[...variants.values()].filter(entry=>find(entry.id)===find(message.id));
    const i=members.findIndex(item=>item.id===message.id);
    items.push({messageId:message.id,number:i<0?1:i+1,total:Math.max(1,members.length)});
    moves.set(message.id,{...(i>0?{previous:members[i-1]!.path}:{}),
      ...(i>=0&&i<members.length-1?{next:members[i+1]!.path}:{})});
  }
  return {view:{items},moves};
}
