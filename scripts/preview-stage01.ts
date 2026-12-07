import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { startLocalWorkspaceServer } from '../src/host/local-http.ts';
import { openNativeFixture } from '../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../src/host/workspace-projection.ts';
import { withSyntheticBrowserReasoning } from '../src/host/qualification-reasoning-fixture.ts';

const reasoningPreview=process.argv[3]==='--exercise-reasoning';
const stopPreview=process.argv[3]==='--exercise-stop';
if (process.argv.length !== (stopPreview||reasoningPreview?4:3) || process.argv[2] !== '--synthetic-local-preview')
  throw new Error('TORI_EXPLICIT_SYNTHETIC_PREVIEW_REQUIRED');

const project=dirname(dirname(fileURLToPath(import.meta.url)));
const varDir=join(project,'var');
mkdirSync(varDir,{recursive:true,mode:0o700});
const directory=mkdtempSync(join(varDir,'qualification-'));
const vaultKey=randomBytes(32);
let runtime:Awaited<ReturnType<typeof openNativeFixture>>;
try{
  runtime=await openNativeFixture({directory,vaultKey,
    ...(stopPreview||reasoningPreview?{beforeStream:async (profileId:string,signal:AbortSignal|undefined)=>{
      // Keep the first profile in-flight long enough to use the actual browser Stop control.
      await delay(reasoningPreview?5_000:profileId==='tori'?90_000:15_000,undefined,{signal});
    }}:{}),
  });
}
finally{vaultKey.fill(0);}
try{
  const server=await startLocalWorkspaceServer({
    assetsDir:join(varDir,'browser-build'),instructions:runtime.instructions,
    ...(runtime.inspectNative ? { inspectNative: runtime.inspectNative } : {}),
    createWorkspacePort:createWorkspacePorts(reasoningPreview?withSyntheticBrowserReasoning(runtime):runtime,{qualificationMode:'synthetic'}),
  });
  let closing=false;
  async function close(){
    if(closing)return;
    closing=true;
    try{await server.close();}finally{await runtime.close();}
  }
  process.once('SIGINT',()=>{void close();});
  process.once('SIGTERM',()=>{void close();});
  // One-use loopback URL for the trusted local launcher. Never persist or share.
  process.stdout.write(server.bootstrapUrl+'\n');
}catch(error){await runtime.close();throw error;}
