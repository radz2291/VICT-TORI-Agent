import { lstatSync,realpathSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  createDedicatedMastraStore,createGovernedMemoryDeletionPort,
  mastraResourceIdForActor,mastraThreadIdForConversation,
} from '@victframework/mastra';

type Scope=Readonly<{actorId:string;conversationId:string;intentId:string}>;
type Retention=Parameters<typeof createDedicatedMastraStore>[0]['retention'];
const opaque=(v:string)=>/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(v);
const denied=()=>new Error('TORI_COLD_ERASURE_UNAVAILABLE');
const lockName='agent-management-owner-lock.sqlite';

/**
 * Cold, exclusive local maintenance only. Reuses the same SQLite lease as
 * openToriProductState. Must not be called by a running app to compaction its
 * own store. Verified lineage, durable owner intent and exact scope must
 * already be provided by a trusted installed authority, never request data.
 *
 * Logical erasure and tested clean app database pages/sidecars only. Does not
 * assert OS disk, external snapshots, exports, logs or backups were erased.
 */
export async function eraseColdLocalConversationMemory(options:Readonly<{
  directory:string;
  scope:Scope;
  retention:Retention;
  /** Check authoritative branch scope and persistent owner intent under host lease. */
  verifyFencedLeaf:(scope:Scope)=>Promise<boolean>|boolean;
}>) {
  const {scope}=options;
  if(!opaque(scope.actorId)||!opaque(scope.conversationId)||!opaque(scope.intentId))throw denied();
  const root=realpathSync(options.directory);
  if(!lstatSync(root).isDirectory())throw denied();
  const lockPath=join(root,lockName);
  // Never silently create or follow a substituted application lease.
  const lockFile=lstatSync(lockPath,{throwIfNoEntry:false});
  if(!lockFile?.isFile()||lockFile.isSymbolicLink()||realpathSync(lockPath)!==lockPath)throw denied();
  const lease=new DatabaseSync(lockPath);
  let leased=false;
  async function authorized(){
    if(await options.verifyFencedLeaf(scope)!==true)throw denied();
  }
  try {
    // Product-state hosts hold this same IMMEDIATE transaction until all
    // product/Mastra resources are closed. Refuse before opening Mastra.
    lease.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE;');
    leased=true;
    await authorized();
    const open=()=>createDedicatedMastraStore({dataDir:root,retention:options.retention});
    const database=await open();
    let deleted=false;
    try {
      const {deletionPort}=createGovernedMemoryDeletionPort({store:database.store,actorId:scope.actorId});
      ({deleted}=await deletionPort.deleteConversationThread(scope.conversationId));
    }finally{await database.close();}
    await authorized();
    const sqlite=new DatabaseSync(database.databasePath);
    try {
      sqlite.exec('PRAGMA busy_timeout=0;');
      const checkpoint=()=>{
        if(sqlite.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy!==0)throw denied();
      };
      checkpoint();
      sqlite.exec('VACUUM;');
      checkpoint();
    }finally{sqlite.close();}
    const verified=await open();
    try {
      const mem=await verified.store.getStore('memory');
      if(!mem)throw denied();
      const threadId=mastraThreadIdForConversation(scope.conversationId);
      const resourceId=mastraResourceIdForActor(scope.actorId);
      if(await mem.getThreadById({threadId,resourceId})||
        (await mem.listMessages({threadId,resourceId,perPage:false})).messages.length)throw denied();
    }finally{await verified.close();}
    await authorized();
    return {deleted};
  }catch{throw denied();}
  finally{
    if(leased)lease.exec('ROLLBACK;');
    lease.close();
  }
}
