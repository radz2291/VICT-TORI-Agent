import { lstatSync,mkdirSync,readFileSync,realpathSync,writeFileSync } from 'node:fs';
import { isAbsolute,join,resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const sealName='tori-dedicated-delete-mode';
const seals={ 'branch-disabled':'tori.local.delete@1\nbranch-disabled\n', 'branch-tree-review':'tori.local.delete@1\nbranch-tree-review\n' } as const;
type StartupMode=keyof typeof seals;
const lockName='tori-dedicated-delete-startup.sqlite';
const permits=new WeakMap<object,Readonly<{root:string;mode:StartupMode}>>();
const unavailable=()=>new Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
/** Opaque, active only while the startup gate holds the durable host lease. */
export type DedicatedDeletionStartupPermit=Readonly<{mode:StartupMode}>;

export function createDedicatedDeletionWorkspace(directory:string,mode:StartupMode='branch-disabled') {
  if(!isAbsolute(directory))throw unavailable();
  const path=resolve(directory);
  // Creating a fresh path is the only way to install this mode. Never stamp
  // a pre-existing owner, branch review, imported, or previously open workspace.
  mkdirSync(path,{recursive:false,mode:0o700});
  writeFileSync(join(path,sealName),seals[mode],{flag:'wx',mode:0o600});
  return path;
}

function marker(directory:string){
  const path=join(directory,sealName);
  const file=lstatSync(path,{throwIfNoEntry:false});
  if(!file)return;
  if(!file.isFile()||file.isSymbolicLink()||file.size>128)throw unavailable();
  const seal=readFileSync(path,'utf8');
  if(seal===seals['branch-disabled'])return 'branch-disabled';
  if(seal===seals['branch-tree-review'])return 'branch-tree-review';
  throw unavailable();
}

/** Every compatible ordinary product open checks this before opening any DB. */
export function assertDedicatedDeletionStartup(directory:string,permit:DedicatedDeletionStartupPermit|undefined,shared:boolean,explicitGuardedReview=false) {
  const current=marker(directory);
  if(!current&&!permit)return;
  if(explicitGuardedReview&&current==='branch-tree-review'&&shared&&permit&&verifyDedicatedBranchTreeReview(directory,permit))return;
  if(current!=='branch-disabled'||!permit||!shared||!verifyDedicatedBranchDisabled(directory,permit))throw unavailable();
}

/** Branch exclusion isn't guessed from absence of rows: it is a distinct fresh
 * namespace bound to a host that omits all branch-writing routes. */
export function verifyDedicatedBranchDisabled(directory:string,permit:DedicatedDeletionStartupPermit){
  return verifyPermit(directory,permit,'branch-disabled');
}

export function verifyDedicatedBranchTreeReview(directory:string,permit:DedicatedDeletionStartupPermit){
  return verifyPermit(directory,permit,'branch-tree-review');
}

function verifyPermit(directory:string,permit:DedicatedDeletionStartupPermit,mode:StartupMode){
  try{const allowed=permits.get(permit);return marker(directory)===mode&&allowed?.mode===mode&&allowed.root===realpathSync(directory);}
  catch{return false;}
}

/**
 * Hold one launcher lease from before cold maintenance until every route and
 * data handle is closed. A second compliant host (including ordinary product
 * startup without the permit) cannot slip into the cold/warm transition.
 * The existing owner-profile lock is still enforced by the runtime and cold
 * erasure primitive. This wrapper is not used by the ordinary owner launcher.
 */
function pendingDurableFence(directory:string){
  const path=join(directory,'workspaces.sqlite');
  const file=lstatSync(path,{throwIfNoEntry:false});
  if(!file)return false;
  if(!file.isFile()||file.isSymbolicLink()||realpathSync(path)!==path)throw unavailable();
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tori_conversation_deletion_fence'").get())return false;
    return !!db.prepare("SELECT 1 FROM tori_conversation_deletion_fence WHERE state='deleting' LIMIT 1").get();
  }finally{db.close();}
}

export async function openDedicatedDeletionHost<T extends {close():Promise<void>|void}>(options:Readonly<{
  directory:string;
  mode?:StartupMode;
  recover:(permit:DedicatedDeletionStartupPermit)=>Promise<Readonly<{pending:number}>>;
  openRoutes:(permit:DedicatedDeletionStartupPermit)=>Promise<T>;
}>) {
  if(!isAbsolute(options.directory))throw unavailable();
  const root=realpathSync(options.directory);
  const original=lstatSync(resolve(options.directory));
  const mode=options.mode??'branch-disabled';
  if(!original.isDirectory()||original.isSymbolicLink()||marker(root)!==mode)throw unavailable();
  const path=join(root,lockName);
  const stat=lstatSync(path,{throwIfNoEntry:false});
  if(stat&&(!stat.isFile()||stat.isSymbolicLink()||realpathSync(path)!==path))throw unavailable();
  const lock=new DatabaseSync(path);
  let locked=false;
  const permit=Object.freeze({mode});
  function release(){
    permits.delete(permit);
    try{if(locked)lock.exec('ROLLBACK;');}finally{lock.close();}
    locked=false;
  }
  try{
    lock.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE;');
    locked=true;
    permits.set(permit,{root,mode});
    const recovered=await options.recover(permit);
    if(recovered.pending!==0||pendingDurableFence(root)||!verifyPermit(root,permit,mode))throw unavailable();
    const host=await options.openRoutes(permit);
    let closed:Promise<void>|undefined;
    return {host,close(){
      // Do not release the launcher lease if host shutdown failed: the safe
      // recovery is process exit, at which point the OS drops both leases.
      if(!closed)closed=Promise.resolve().then(()=>host.close()).then(()=>release());
      return closed;
    }};
  }catch{
    release();
    throw unavailable();
  }
}
