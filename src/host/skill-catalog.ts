import { previewSkillImport, SkillLibraryError, type SkillLibrary, type SkillSource } from '../settings/skill-library.ts';

type Profile=Readonly<{id:string;title:string;available:boolean}>;
const invalid=()=>{throw new SkillLibraryError('TORI_SKILL_IMPORT_INVALID');};
function exact(row:Record<string,unknown>, keys:readonly string[]){
  if(Object.keys(row).length!==keys.length||!keys.every(k=>Object.hasOwn(row,k)))invalid();
}
function source(value:unknown):SkillSource{
  return value==='owner-authored'||value==='imported-text'?value:invalid();
}

export function createSkillCatalog(library:SkillLibrary,profiles:()=>readonly Profile[],modelDispatch:()=>boolean=()=>false){
  const view=()=>({revision:library.revision(),profiles:profiles(),
    skills:library.list().map(row=>({...row,history:library.history(row.name)}))});
  return Object.freeze({view,modelDispatch:()=>modelDispatch()?'governed' as const:'unavailable' as const,command(value:unknown){
    if(!value||typeof value!=='object'||Array.isArray(value))return invalid();
    const row=value as Record<string,unknown>;
    const {operation,name,digest,expectedRevision,enabled,profileId}=row;
    if(operation==='preview'){
      exact(row,['operation','source','bundle']);
      const item=previewSkillImport(row.bundle,source(row.source));
      return {preview:{name:item.name,digest:item.digest,description:item.description,
        source:item.source,referencePath:item.reference?.path??null,referencePaths:item.references.map(({path})=>path)}};
    }
    if(operation==='inspect'){
      exact(row,['operation','name','digest']);
      if(typeof name!=='string'||typeof digest!=='string')return invalid();
      const {instructions:_,...detail}=library.inspect(name,digest);
      return {detail};
    }
    if(typeof expectedRevision!=='number'||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)return invalid();
    if(operation==='save'){
      exact(row,['operation','expectedRevision','source','bundle','reviewedDigest']);
      if(typeof row.reviewedDigest!=='string')return invalid();
      library.save(expectedRevision,row.bundle,source(row.source),row.reviewedDigest);
      return view();
    }
    if(typeof name!=='string'||typeof digest!=='string')return invalid();
    if(operation==='select'){
      exact(row,['operation','expectedRevision','name','digest']);
      library.select(expectedRevision,name,digest);
    }else if(operation==='remove'){
      exact(row,['operation','expectedRevision','name','digest']);
      library.remove(expectedRevision,name,digest);
    }else if(operation==='set-enabled'){
      exact(row,['operation','expectedRevision','name','digest','enabled']);
      if(typeof enabled!=='boolean')return invalid();
      library.setEnabled(expectedRevision,name,digest,enabled);
    }else if(operation==='set-assignment'){
      exact(row,['operation','expectedRevision','name','digest','profileId','enabled']);
      if(typeof enabled!=='boolean'||typeof profileId!=='string')return invalid();
      const profile=profiles().find(p=>p.id===profileId);
      if(!profile||(enabled&&!profile.available))throw new SkillLibraryError('TORI_SKILL_NOT_FOUND');
      const selected=library.list().find(item=>item.name===name&&item.digest===digest);
      if(!selected)throw new SkillLibraryError('TORI_SKILL_NOT_FOUND');
      library.setAssignment(expectedRevision,name,digest,profileId,enabled);
    }else return invalid();
    return view();
  }});
}
export type SkillCatalogPort=ReturnType<typeof createSkillCatalog>;
