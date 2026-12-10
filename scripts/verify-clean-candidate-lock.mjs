
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const repo=fileURLToPath(new URL('../',import.meta.url));
const {files}=JSON.parse(readFileSync(resolve(repo,'docs/evidence/01/candidate-packs.json'),'utf8'));
const lock=JSON.parse(readFileSync(resolve(repo,'package-lock.json'),'utf8'));
const [application,mastra,ui,...rest]=process.argv.slice(2);
const write=rest[0]==='--write-new-lock'&&rest.length===2?rest[1]:undefined;
if(!application||!mastra||!ui||(rest.length&&!write))
  throw Error('Usage: node scripts/verify-clean-candidate-lock.mjs <application archive> <Mastra archive> <UI archive> [--write-new-lock <new file outside the active workspace lock>]');

function stable(value){
  if(Array.isArray(value))return value.map(stable);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]));
  return value;
}
const matches=(a,b)=>JSON.stringify(stable(a??null))===JSON.stringify(stable(b??null));
const entries=new Map(Object.entries(lock.packages).filter(([,entry])=>entry.resolved?.startsWith('file:.local-vict/')));
const overrides=new Map(files.map((entry,i)=>['node_modules/'+entry.name,{...entry,path:[application,mastra,ui][i]}]));
if(overrides.size!==3||[...overrides.keys()].some(key=>!entries.has(key)))throw Error('Candidate lock does not contain the expected packages');
for(const [key,entry] of entries){
  const override=overrides.get(key);
  const path=override?resolve(override.path):resolve(repo,entry.resolved.slice(5));
  const bytes=readFileSync(path);
  const digest=createHash('sha512').update(bytes);
  const hex=digest.copy().digest('hex');
  const integrity='sha512-'+digest.digest('base64');
  if(override){
    if(hex!==override.sha512.toLowerCase())throw Error('Candidate archive hash mismatch: '+override.name);
    const meta=JSON.parse(execFileSync(process.platform==='win32'?'tar.exe':'tar',['-xOzf',path,'package/package.json'],{encoding:'utf8'}));
    if(meta.name!==override.name||meta.version!==entry.version||
       ['dependencies','optionalDependencies','peerDependencies','peerDependenciesMeta','engines','bin','os','cpu','libc'].some(field=>!matches(meta[field],entry[field])))
      throw Error('Candidate dependency metadata changed: '+override.name);
    entry.integrity=integrity;
  }else if(integrity!==entry.integrity)throw Error('Baseline archive does not match lock: '+key);
}
if(write)writeFileSync(resolve(write),JSON.stringify(lock,null,2)+'\n',{flag:'wx'});
console.log('Verified '+entries.size+' local archive hashes and unchanged candidate dependency metadata. No dependencies were installed.');

