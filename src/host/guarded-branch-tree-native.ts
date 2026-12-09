import { MemoryLibSQL,type DedicatedConversationTreeGrant } from '@mastra/libsql';
import { createDedicatedMastraStore } from '@victframework/mastra';
import { verifyDedicatedBranchTreeReview,type DedicatedDeletionStartupPermit } from './dedicated-deletion-startup.ts';

const unavailable=()=>new Error('TORI_GUARDED_NATIVE_ARCHIVE_UNAVAILABLE');
const week=7*86400000;

/** No fallback to the ordinary memory delete port or old experimental lineage DB. */
export async function openGuardedBranchTreeNative(options:Readonly<{
  directory:string;startup:DedicatedDeletionStartupPermit;mode:'initialize-fresh'|'reopen-existing';
  verifyArchivedFence:(grant:DedicatedConversationTreeGrant)=>boolean;
}>) {
  if(!verifyDedicatedBranchTreeReview(options.directory,options.startup))throw unavailable();
  const store=await createDedicatedMastraStore({
    dataDir:options.directory,experimentalGuardedConversationTree:options.mode,
    retention:{messagesMaxAgeMs:week,threadsMaxAgeMs:week,spansMaxAgeMs:week},
  });
  try{
    const memory=await store.store.getStore('memory');
    if(!(memory instanceof MemoryLibSQL)||typeof memory.dedicatedConversationTreeLifecycle!=='function')throw unavailable();
    const authority=memory.dedicatedConversationTreeLifecycle({
      verifyArchivedFence:grant=>verifyDedicatedBranchTreeReview(options.directory,options.startup)&&options.verifyArchivedFence(grant)===true,
    });
    return Object.freeze({authority,databasePath:store.databasePath,close:()=>store.close()});
  }catch(error){await store.close();throw error;}
}
