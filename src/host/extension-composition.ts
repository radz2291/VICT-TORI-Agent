import {createHash} from 'node:crypto';
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {checked} from '@victframework/scaffolder/composite';
import {parse,stringify} from 'yaml';

type NativeCatalog=Parameters<typeof checked>[1];
export type ResolvedExtensionModule=Readonly<{extensionId:string;path:string;source:string}>;
type StageInput=Readonly<{
  baseRoot:string;
  modules:readonly ResolvedExtensionModule[];
  catalog:NativeCatalog;
}>;

function pathParts(path:string):string[]{
  const parts=path.split('/');
  if(!path.endsWith('.yaml') || parts.some(part=>!/^[-a-zA-Z0-9_][-.a-zA-Z0-9_]*$/.test(part))) {
    throw new Error('TORI_DECLARATION_PATH');
  }
  return parts;
}

function baseSource(root:string,path:string):string{
  let target=root;
  for(const segment of pathParts(path)){
    target=join(target,segment);
    if(lstatSync(target).isSymbolicLink()) throw new Error('TORI_DECLARATION_PATH');
  }
  if(!lstatSync(target).isFile()) throw new Error('TORI_DECLARATION_PATH');
  return readFileSync(target,'utf8');
}

/**
 * Compile one whole application from trusted base YAML and a resolved package snapshot.
 * No installed workspace is touched and no release is selected. Snapshot bytes are copied
 * without reserialization so native source evidence can pin the exact module from the lock.
 */
export function compileExtensionComposition(input:StageInput){
  const baseRoot=realpathSync(input.baseRoot);
  const authored=parse(baseSource(baseRoot,'app.yaml'),{uniqueKeys:true,maxAliasCount:0}) as
    {format?:unknown;modules?:unknown}|null;
  if(authored?.format!=='vict-composite@1'||!Array.isArray(authored.modules)||
    authored.modules.some(path=>typeof path!=='string'||path==='app.yaml')||
    new Set(authored.modules).size!==authored.modules.length){
    throw new Error('TORI_DECLARATION_MANIFEST');
  }
  const source=new Map<string,string>();
  for(const file of authored.modules as string[])source.set(file,baseSource(baseRoot,file));
  const moduleOrigins:Readonly<{file:string;extensionId:string;path:string;sha256:string}>[]=[];
  const seen=new Set<string>();
  for(const entry of input.modules){
    if(!/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(entry.extensionId) ||
      typeof entry.path!=='string' || typeof entry.source!=='string')throw new Error('TORI_EXTENSION_MODULE');
    pathParts(entry.path);
    const identity=JSON.stringify([entry.extensionId,entry.path]);
    if(seen.has(identity))throw new Error('TORI_EXTENSION_MODULE_DUPLICATE');
    seen.add(identity);
    const file='declarations/extensions/'+entry.extensionId+'/'+entry.path;
    if(source.has(file))throw new Error('TORI_EXTENSION_MODULE_COLLISION');
    source.set(file,entry.source);
    moduleOrigins.push(Object.freeze({file,extensionId:entry.extensionId,path:entry.path,
      sha256:createHash('sha256').update(entry.source).digest('hex')}));
  }
  source.set('app.yaml',stringify({...authored,modules:[...source.keys()]}));
  const scratch=mkdtempSync(join(tmpdir(),'tori-extension-compose-'));
  try{
    for(const [file,bytes] of source){
      const target=join(scratch,...pathParts(file));
      mkdirSync(dirname(target),{recursive:true});
      writeFileSync(target,bytes,{encoding:'utf8',flag:'wx'});
    }
    const built=checked(scratch,input.catalog);
    for(const entry of moduleOrigins){
      if(!built.sourceEvidence.files.some(({file,sha256})=>file===entry.file&&sha256===entry.sha256)){
        throw new Error('TORI_EXTENSION_SOURCE_UNATTESTED');
      }
    }
    return Object.freeze({built,moduleOrigins:Object.freeze(moduleOrigins),
      readSource:(file:string)=>source.get(file)});
  }finally{
    rmSync(scratch,{force:true,recursive:true});
  }
}
