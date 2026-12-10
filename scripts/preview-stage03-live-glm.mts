import {randomBytes} from 'node:crypto';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startStage02Preview} from '../src/host/stage02-preview.ts';
import {stage03DevelopmentGlm} from '../src/host/stage03-development-provider.ts';
import {sceneReviewExtension} from '../extensions/scene-review/server/extension.ts';

const [approval,assets,...rest]=process.argv.slice(2);
if(approval!=='--approved-isolated-live-glm' || !assets || rest.length)
  throw Error('Use --approved-isolated-live-glm <compiled-assets> only after separate owner approval.');
// No caller-supplied data directory, account login, secret file, or automatic live model call.
const directory=mkdtempSync(join(tmpdir(),'tori-stage03-live-glm-'));
const vaultKey=randomBytes(32);
let app:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
try{
  app=await startStage02Preview({directory,assetsDir:resolve(assets),vaultKey,
    isolatedDevelopmentGlm:true,
    workspaceExtensions:[sceneReviewExtension({questionLifetimeMs:30*60*1000,chatRoutes:[stage03DevelopmentGlm]})],
  });
}catch(error){
  await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  throw error;
}finally{vaultKey.fill(0);}
let closing=false;
async function close(){
  if(closing)return;
  closing=true;
  try{await app!.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
}
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
// One-time local review handoff only. Never record the URL or key in evidence.
process.stdout.write(JSON.stringify({bootstrap:app.server.bootstrapUrl})+'\n');
