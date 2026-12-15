import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {createToolSettingsCatalog,openToolAssignments,ToolGrantError,
  type ToolProfile,type ToolRegistration,type ToolRelease,type ToolSettingsCatalog} from './tool-assignments.ts';

const row=(properties:Record<string,unknown>,required:readonly string[]=[])=>({
  type:'object',properties,required,additionalProperties:false,
});
const string={type:'string'};
const definitions={
  search_tools:{group:'discovery',title:'Search tools',description:'Find permitted tools by keyword without using them.',
    inputSchema:row({query:string},['query'])},
  load_tool:{group:'discovery',title:'Load tool',description:'Load an exact permitted tool for use in this reply.',
    inputSchema:row({toolName:string,toolNames:{type:'array',items:string}})},
  search_skills:{group:'skills',title:'Search skills',description:'Find a matching skill assigned to this agent.',
    inputSchema:row({query:string},['query'])},
  load_skill:{group:'skills',title:'Load skill',description:'Load an assigned, enabled skill for this reply.',
    inputSchema:row({skillName:string},['skillName'])},
  skill_read:{group:'skills',title:'Read skill reference',description:'Read an exact reference from a loaded skill.',
    inputSchema:row({skillName:string,path:string},['skillName','path'])},
} as const;
export type NativeHelperName=keyof typeof definitions;
export type NativeHelperGroup=(typeof definitions)[NativeHelperName]['group'];
const ownName=(name:string):name is NativeHelperName=>Object.hasOwn(definitions,name);
const toolId=(name:NativeHelperName)=>'tori.native-helper.'+name;

/** Human grants cover the exact built-in helper implementation, not a
 * selected extension or a model's proposed name. Every use also supplies
 * the current independently verified native release occurrence.
 */
export function createNativeHelperGrants(input:Readonly<{
  db:DatabaseSync;
  workspaceId:string;
  frameworkIdentity:string;
  profiles():readonly ToolProfile[];
  supported(group:NativeHelperGroup):boolean;
  activeSelection():ToolRelease|undefined;
}>){
  const hash=createHash('sha256').update(JSON.stringify([input.frameworkIdentity,definitions])).digest('hex').slice(0,20);
  const scope={releaseVersion:'native-helpers.'+hash,occurrence:1};
  const store=openToolAssignments(input.db,'helper.'+createHash('sha256').update(JSON.stringify([input.workspaceId,hash])).digest('hex'));
  const active=()=>!!input.activeSelection();
  const registrations=():readonly ToolRegistration[]=>(Object.keys(definitions) as NativeHelperName[]).map(name=>{
    const {group,title,description,inputSchema}=definitions[name];
    return {id:toolId(name),revision:'1@'+hash,source:'Native capability helpers',effect:'read',
      title,description,inputSchema,available:input.supported(group)};
  });
  const catalog=createToolSettingsCatalog(store,{selection:scope,stillCurrent:active,profiles:input.profiles,tools:registrations});
  return Object.freeze({
    mount(){if(active())store.observeSelection(scope,active);},
    revision:store.revision,
    catalog,
    assigned(profileId:string,name:string,group:NativeHelperGroup,releaseVersion:string,occurrence:number){
      if(!ownName(name)||definitions[name].group!==group||!input.supported(group))return;
      const current=input.activeSelection(),matches=(s:ToolRelease|undefined)=>s?.releaseVersion===releaseVersion&&s.occurrence===occurrence;
      if(!matches(current))return;
      const revision=store.revision();
      if(catalog.allows({profileId,toolId:toolId(name),toolRevision:'1@'+hash})&&matches(input.activeSelection())&&store.revision()===revision)
        return revision;
    },
  });
}

/** Keep one owner Tools surface. Recheck the complete monotonic revision
 * before routing to a single exact catalog; no setting action can grant a
 * missing, disabled or mismatched registration.
 */
export function composeToolSettingsCatalog(catalogs:readonly ToolSettingsCatalog[],revision:()=>number):ToolSettingsCatalog{
  const fail=(code:'TORI_TOOL_INVALID'|'TORI_TOOL_STALE'|'TORI_TOOL_UNAVAILABLE'):never=>{throw new ToolGrantError(code);};
  function snapshot(){
    const before=revision();
    const views=catalogs.map(catalog=>({catalog,view:catalog.view()}));
    const tools=views.flatMap(({view})=>view.tools);
    const profiles=[...new Map(views.flatMap(({view})=>view.profiles.map(p=>[p.id,p] as const))).values()];
    if(!Number.isSafeInteger(before)||before<0||before!==revision()||new Set(tools.map(t=>t.id)).size!==tools.length)
      return fail('TORI_TOOL_UNAVAILABLE');
    return {revision:before,tools,profiles,views};
  }
  return Object.freeze({
    view(){
      const current=snapshot();
      return {revision:current.revision,tools:current.tools,profiles:current.profiles};
    },
    command(input:unknown){
      if(!input||typeof input!=='object'||Array.isArray(input))return fail('TORI_TOOL_INVALID');
      const row=input as Record<string,unknown>;
      const current=snapshot();
      if(row.revision!==current.revision)return fail('TORI_TOOL_STALE');
      const target=current.views.find(({view})=>view.tools.some(t=>t.id===row.toolId&&t.revision===row.toolRevision));
      if(!target)return fail('TORI_TOOL_UNAVAILABLE');
      target.catalog.command({...row,revision:target.view.revision});
      return this.view();
    },
    allows(grant){return catalogs.some(catalog=>catalog.allows(grant));},
  });
}
