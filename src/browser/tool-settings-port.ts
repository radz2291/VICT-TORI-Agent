type Profile=Readonly<{id:string;title:string}>;
type Tool=Readonly<{id:string;revision:string;title:string;description:string;source:string;effect:'read';available:boolean;
  inputSchema:Record<string,unknown>;profileIds?:readonly string[];grantedProfileIds:readonly string[]}>;
type Catalog=Readonly<{revision:number;profiles:readonly Profile[];tools:readonly Tool[]}>;
type Grant=Readonly<{revision:number;toolId:string;toolRevision:string;profileId:string;enabled:boolean}>;
export type ToolSettingsPort=Readonly<{read():Promise<Catalog|undefined>;change(grant:Grant):Promise<Catalog>}>;
const row=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9_.:-]{0,127}$/i.test(v);
const profile=(v:unknown):v is Profile=>row(v)&&id(v.id)&&typeof v.title==='string';
const tool=(v:unknown):v is Tool=>row(v)&&id(v.id)&&typeof v.revision==='string'&&typeof v.title==='string'&&
  typeof v.description==='string'&&typeof v.source==='string'&&v.effect==='read'&&typeof v.available==='boolean'&&
  (v.profileIds===undefined||(Array.isArray(v.profileIds)&&v.profileIds.every(id)))&&row(v.inputSchema)&&Array.isArray(v.grantedProfileIds)&&v.grantedProfileIds.every(id);
function decode(v:unknown):Catalog{
  if(!row(v)||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||
      !Array.isArray(v.profiles)||!v.profiles.every(profile)||!Array.isArray(v.tools)||!v.tools.every(tool))
    throw Error('unavailable');
  return {revision:v.revision,profiles:v.profiles,tools:v.tools};
}

export function createToolSettingsPort(disconnect:()=>void):ToolSettingsPort{
  async function request(grant?:Grant){
    const response=await fetch('/api/environment/tools',{
      credentials:'same-origin',
      ...(grant?{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({action:'set-agent-grant',...grant})}:{}),
    });
    if(response.status===401)disconnect();
    if(response.status===404&&!grant)return undefined;
    if(!response.ok)throw Error(response.status===409?'stale':'unavailable');
    return decode(await response.json());
  }
  return Object.freeze({read:()=>request(),async change(grant){
    const next=await request(grant);
    if(!next)throw Error('unavailable');
    return next;
  }});
}
