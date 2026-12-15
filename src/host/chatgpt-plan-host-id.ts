import {randomUUID} from 'node:crypto';
import {closeSync,constants,fstatSync,fsyncSync,lstatSync,openSync,readSync,readdirSync,realpathSync} from 'node:fs';
import {isAbsolute,join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

const invalid=()=>Error('TORI_CHATGPT_PLAN_HOST_ID_UNAVAILABLE');
const urn=/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const name='chatgpt-plan-host-identity.sqlite';
const dpapi='workspace-key.dpapi';
const applicationId=0x544f5249;
const owns=(dir:string)=>{
  if(!isAbsolute(dir)||realpathSync(dir)!==resolve(dir))throw invalid();
  const s=lstatSync(dir);
  if(!s.isDirectory()||s.isSymbolicLink()||(process.platform!=='win32'&&(s.mode&0o077)!==0))throw invalid();
  return s;
};
const file=(path:string,uid:number)=>{
  const s=lstatSync(path);
  if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||realpathSync(path)!==path||
      (process.platform!=='win32'&&(s.uid!==uid||(s.mode&0o077)!==0)))throw invalid();
  return s;
};

const sameFile=(a:ReturnType<typeof file>,b:ReturnType<typeof file>)=>
  a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs&&b.nlink===1;
const sidecar=(path:string)=>['-journal','-wal','-shm'].some(suffix=>lstatSync(path+suffix,{throwIfNoEntry:false}));
const snapshot=(path:string,uid:number)=>{
  const stat=file(path,uid);
  if(stat.size<512||stat.size>65536||sidecar(path))throw invalid();
  const header=Buffer.alloc(100);
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try{
    if(!sameFile(stat,fstatSync(fd))||readSync(fd,header,0,header.length,0)!==header.length||
       !sameFile(stat,fstatSync(fd)))throw invalid();
  }finally{closeSync(fd);}
  const storedSize=header.readUInt16BE(16),page=storedSize===1?65536:storedSize;
  if(!header.subarray(0,16).equals(Buffer.from('SQLite format 3\0'))||header[18]!==1||header[19]!==1||
     page<512||page>65536||(page&(page-1))!==0||header.readUInt32BE(28)*page!==stat.size)throw invalid();
  return {stat,header};
};

/** Explicit trusted setup for a never-opened private workspace, not a recovery
 * command. A failure after reserving the file leaves it refused, never rotated. */
export function initializeChatGptPlanHostId(directory:string):void{
  let db:DatabaseSync|undefined, fd:number|undefined;
  try{
    const owner=owns(directory);
    const contents=readdirSync(directory);
    if(contents.length!==0){
      if(process.platform!=='win32'||contents.length!==1||contents[0]!==dpapi)throw invalid();
      const sealed=file(join(directory,dpapi),owner.uid);
      if(sealed.size<64||sealed.size>4096)throw invalid();
    }
    const path=join(directory,name);
    fd=openSync(path,'wx',0o600);
    fsyncSync(fd);closeSync(fd);fd=undefined;
    db=new DatabaseSync(path,{allowExtension:false,enableDoubleQuotedStringLiterals:false});
    db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; BEGIN IMMEDIATE;');
    db.exec('PRAGMA application_id = '+applicationId+'; PRAGMA user_version = 1; CREATE TABLE host_identity(slot INTEGER PRIMARY KEY CHECK (slot=1), host_id TEXT NOT NULL) STRICT;');
    db.prepare('INSERT INTO host_identity VALUES (1, ?)').run('urn:uuid:'+randomUUID());
    db.exec('COMMIT;');
  }catch{throw invalid();}
  finally{if(fd!==undefined)closeSync(fd);db?.close();}
}

/** Ordinary launch is a pure lookup; unknown/corrupt/legacy is not enrolled. */
export function readChatGptPlanHostId(directory:string):string|undefined{
  let db:DatabaseSync|undefined;
  try{
    const owner=owns(directory);
    const path=join(directory,name);
    const before=snapshot(path,owner.uid);
    const uri=pathToFileURL(path);
    uri.search='mode=ro&immutable=1';
    db=new DatabaseSync(uri.href,{readOnly:true,allowExtension:false,enableDoubleQuotedStringLiterals:false});
    if(db.prepare('PRAGMA application_id').get()?.application_id!==applicationId||
       db.prepare('PRAGMA user_version').get()?.user_version!==1)return;
    const schema=db.prepare("SELECT type, name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
    if(schema.length!==1||schema[0]?.type!=='table'||schema[0]?.name!=='host_identity')return;
    const row=db.prepare('SELECT slot, host_id FROM host_identity LIMIT 2').all();
    if(row.length!==1||row[0]?.slot!==1||typeof row[0].host_id!=='string'||!urn.test(row[0].host_id))return;
    db.close();db=undefined;
    const after=snapshot(path,owner.uid);
    if(!sameFile(before.stat,after.stat)||!before.header.equals(after.header))return;
    return row[0].host_id;
  }catch{return undefined;}
  finally{try{db?.close();}catch{/* Read-only lookup never attempts recovery. */}}
}
