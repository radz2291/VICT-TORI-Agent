import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalWorkspaceServer } from '../src/host/local-http.ts';
import { openNativeFixture } from '../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../src/host/workspace-projection.ts';

if (process.argv.length !== 3 || process.argv[2] !== '--synthetic-local-preview')
  throw new Error('TORI_EXPLICIT_SYNTHETIC_PREVIEW_REQUIRED');

const project=dirname(dirname(fileURLToPath(import.meta.url)));
const varDir=join(project,'var');
mkdirSync(varDir,{recursive:true,mode:0o700});
const directory=mkdtempSync(join(varDir,'qualification-'));
const vaultKey=randomBytes(32);
let runtime:Awaited<ReturnType<typeof openNativeFixture>>;
try{runtime=await openNativeFixture({directory,vaultKey});}
finally{vaultKey.fill(0);}
try{
  const server=await startLocalWorkspaceServer({
    assetsDir:join(varDir,'browser-build'),createWorkspacePort:createWorkspacePorts(runtime,{qualificationMode:'synthetic'}),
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
