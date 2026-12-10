import type { WorkspaceView } from '../browser/port.ts';
import type { InlineVersionView } from '../browser/inline-version-port.ts';

type Row=WorkspaceView['messages'][number];
type Edge={readonly conversationId:string;readonly parentConversationId:string;readonly cutoffMessageId:string;readonly includeBranchPoint?:false};
type Context={readonly path:string;readonly anchor:string};
type Variant={readonly id:string;readonly path:string;readonly context?:Context};

export async function projectInlineVersions(input:{
  active:string; pathIds:readonly string[]; current:readonly Row[];
  read(pathId:string):Promise<readonly Row[]>;
  parent(pathId:string):Promise<Edge|null>;
  editOrigin?(pathId:string):Readonly<{sourceId:string;anchorId:string}>|undefined;
}):Promise<{view:InlineVersionView; moves:ReadonlyMap<string,{previous?:string;next?:string}>}>{
  if(!input.current.some(row=>row.role==='user'))return {view:{items:[]},moves:new Map()};
  const variants=new Map<string,Variant>();
  const contexts=new Map<string,Context>();
  const group=new Map<string,string>();
  function find(id:string){let cursor=id;while(group.has(cursor))cursor=group.get(cursor)!;return cursor;}
  const histories=new Map<string,readonly Row[]>([[input.active,input.current]]);
  async function history(id:string){if(!histories.has(id))histories.set(id,await input.read(id));return histories.get(id)!;}
  for(const id of input.pathIds){
    const edge=await input.parent(id);
    if(!edge||edge.includeBranchPoint!==false)continue;
    const origin=input.editOrigin?.(id);
    if(origin&&(origin.anchorId!==edge.cutoffMessageId||!input.pathIds.includes(origin.sourceId)))
      throw new Error('TORI_VERSION_SCOPE_DENIED');
    const parentRows=await history(edge.parentConversationId);
    const position=parentRows.findIndex(row=>row.id===edge.cutoffMessageId&&row.role==='user');
    if(position<0)continue;
    const changed=(await history(id))[position];
    if(changed?.role!=='user'||changed.id===edge.cutoffMessageId)continue;
    const parent=find(edge.cutoffMessageId), child=find(changed.id);
    if(parent!==child)group.set(child,parent);
    const inherited=origin&&origin.sourceId!==edge.parentConversationId;
    let context=variants.get(edge.cutoffMessageId)?.context;
    if(inherited){
      const source=origin.sourceId,key=JSON.stringify([source,edge.cutoffMessageId]);
      context=contexts.get(key)??Object.freeze({path:source,anchor:edge.cutoffMessageId});
      contexts.set(key,context);
    }
    if(!context&&!variants.has(edge.cutoffMessageId))variants.set(edge.cutoffMessageId,{id:edge.cutoffMessageId,path:edge.parentConversationId});
    variants.set(changed.id,{id:changed.id,path:id,...(context?{context}:{})});
  }
  const items=[],moves=new Map<string,{previous?:string;next?:string}>();
  for(const message of input.current){
    if(message.role!=='user')continue;
    const context=variants.get(message.id)?.context??contexts.get(JSON.stringify([input.active,message.id]));
    const members=context?
      [{id:context.anchor,path:context.path},...[...variants.values()].filter(entry=>entry.context===context)]:
      [...variants.values()].filter(entry=>!entry.context&&find(entry.id)===find(message.id));
    const i=members.findIndex(item=>item.id===message.id);
    items.push({messageId:message.id,number:i<0?1:i+1,total:Math.max(1,members.length)});
    moves.set(message.id,{...(i>0?{previous:members[i-1]!.path}:{}),
      ...(i>=0&&i<members.length-1?{next:members[i+1]!.path}:{})});
  }
  return {view:{items},moves};
}
