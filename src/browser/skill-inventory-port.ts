type Revision={name:string;description:string;digest:string};
type Skill=Revision & Readonly<{enabled:boolean;assignedProfiles:readonly string[]}>;
type Profile=Readonly<{id:string;title:string;available:boolean}>;
type Dispatch='unavailable'|'governed';
type Inventory=Readonly<{revision:number;skills:readonly Skill[];profiles:readonly Profile[];modelDispatch:Dispatch}>;
type Bundle={skillMd:string;references:readonly {path:string;text:string}[]};
type Preview=Readonly<{preview:Revision;modelDispatch:Dispatch}>;
export type SkillInventoryPolicy=(Readonly<{operation:'set-enabled'}>|Readonly<{operation:'set-assignment';profileId:string}>)&
  Readonly<{name:string;digest:string;expectedRevision:number;enabled:boolean}>;
export type SkillInventoryPort=Readonly<{
  read():Promise<Inventory>;
  preview(bundle:Bundle):Promise<Preview>;
  save(bundle:Bundle,reviewedDigest:string,expectedRevision:number):Promise<Inventory>;
  changePolicy(change:SkillInventoryPolicy):Promise<Inventory>;
}>;
const row=(u:unknown):u is Record<string,unknown>=>!!u&&typeof u==='object'&&!Array.isArray(u);
const revision=(u:unknown):u is Revision=>row(u)&&typeof u.name==='string'&&typeof u.description==='string'&&
  typeof u.digest==='string'&&/^sha256:[0-9a-f]{64}$/u.test(u.digest);
const skill=(u:unknown):u is Skill=>row(u)&&revision(u)&&typeof u.enabled==='boolean'&&
  Array.isArray(u.assignedProfiles)&&u.assignedProfiles.every((id:unknown)=>typeof id==='string');
const profile=(u:unknown):u is Profile=>row(u)&&typeof u.id==='string'&&typeof u.title==='string'&&typeof u.available==='boolean';
export function createSkillInventoryPort(disconnect:()=>void):SkillInventoryPort{
  async function request(body?:object){
    const result=await fetch('/api/environment/skills',{credentials:'same-origin',
      ...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
    if(result.status===401)disconnect();
    if(!result.ok)throw Error(result.status===409?'stale':'unavailable');
    const value:unknown=await result.json();
    if(!row(value)||(value.modelDispatch!=='unavailable'&&value.modelDispatch!=='governed'))throw Error('unavailable');
    return {...value,modelDispatch:value.modelDispatch as Dispatch};
  }
  function inventory(value:Record<string,unknown>&{modelDispatch:Dispatch}):Inventory{
    if(typeof value.revision!=='number'||!Number.isSafeInteger(value.revision)||value.revision<0||
       !Array.isArray(value.skills)||!value.skills.every(skill)||!Array.isArray(value.profiles)||!value.profiles.every(profile))
      throw Error('unavailable');
    return {modelDispatch:value.modelDispatch,revision:value.revision,skills:value.skills,profiles:value.profiles};
  }
  return Object.freeze({
    async read(){return inventory(await request());},
    async preview(bundle){
      const value=await request({operation:'preview',source:'imported-text',bundle});
      if(!revision(value.preview))throw Error('unavailable');
      return {preview:value.preview,modelDispatch:value.modelDispatch};
    },
    async save(bundle,reviewedDigest,expectedRevision){
      return inventory(await request({operation:'save',source:'imported-text',bundle,reviewedDigest,expectedRevision}));
    },
    async changePolicy(change){return inventory(await request(change));},
  });
}
