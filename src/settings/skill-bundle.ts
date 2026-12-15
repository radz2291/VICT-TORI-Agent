/** Inert text package shared between the browser and the trusted library. */
export const skillDocumentBytes=128*1024;
export const skillBundleBytes=256*1024;
export const skillBundleFileBytes=1600*1024;
export type SkillReference=Readonly<{path:string;text:string}>;
export type SkillBundle=Readonly<{skillMd:string;reference?:SkillReference;references?:readonly SkillReference[]}>;
const windowsDevice=/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu;
const badText=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\uD800-\uDFFF]/u;
const bytes=(input:string)=>new TextEncoder().encode(input).byteLength;
const invalid=():never=>{throw Error('TORI_SKILL_IMPORT_INVALID');};
const record=(value:unknown,allowed:readonly string[]):Record<string,unknown>=>{
  if(!value||typeof value!=='object'||Array.isArray(value)||
    ![null,Object.prototype].includes(Object.getPrototypeOf(value))||Object.getOwnPropertySymbols(value).length||
    Object.entries(Object.getOwnPropertyDescriptors(value)).some(([key,p])=>!allowed.includes(key)||!p.enumerable||!('value' in p)))
    return invalid();
  return value as Record<string,unknown>;
};
export function normalizeSkillBundle(value:unknown){
  const bundle=record(value,['skillMd','reference','references']);
  const checkedText=(text:unknown):string=>{
    if(typeof text!=='string'||text.length>skillDocumentBytes||bytes(text)>skillDocumentBytes||
      !text.trim()||badText.test(text))return invalid();
    return text;
  };
  const skillMd=checkedText(bundle.skillMd);
  const old=Object.hasOwn(bundle,'reference'), bulk=Object.hasOwn(bundle,'references');
  if(old&&bulk)return invalid();
  const supplied=old?[bundle.reference]:bulk?bundle.references:[];
  if(!Array.isArray(supplied))return invalid();
  let total=bytes(skillMd);
  const seen=new Set<string>();
  const references:SkillReference[]=[];
  for(const raw of supplied){
    const {path,text}=record(raw,['path','text']);
    if(typeof path!=='string'||path.length>255||!/\.(?:md|txt)$/iu.test(path)||
      !path.split('/').every(part=>/^[a-z0-9_][a-z0-9_.-]*$/iu.test(part)&&!part.endsWith('.')&&!windowsDevice.test(part)))return invalid();
    const key=path.toLowerCase();
    if(seen.has(key))return invalid();
    seen.add(key);
    const content=checkedText(text);
    // New bundles budget text AND paths. Old two-document revisions were
    // originally limited per file only; preserve that historical format.
    total+=bytes(content)+(bulk?bytes(path):0);
    if(total>skillBundleBytes)return invalid();
    references.push({path,text:content});
  }
  // Native virtual filesystem cannot represent a text file that is also an
  // ancestor directory, including case-insensitive collisions.
  for(const ref of references){
    const parts=ref.path.toLowerCase().split('/');
    while(parts.length>1){parts.pop();if(seen.has(parts.join('/')))return invalid();}
  }
  references.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  return {skillMd,references};
}
