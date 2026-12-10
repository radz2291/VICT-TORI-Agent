import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {formExtension} from '../fixtures/stage04-form-proof/adapter.ts';

if(!process.argv[2])throw Error('Provide the compiled preview asset directory.');
const directory=mkdtempSync(join(tmpdir(),'tori-stage04-form-proof-'));
try{
  const app=await startStage02Preview({
    directory,assetsDir:resolve(process.argv[2]),vaultKey:randomBytes(32),workspaceExtensions:[formExtension],
  });
  async function close(){try{await app.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}}
  process.once('SIGTERM',()=>void close());process.once('SIGINT',()=>void close());
  // Used only by the local proof process; never persisted in evidence.
  process.stdout.write(JSON.stringify({bootstrap:app.server.bootstrapUrl,directory})+'\n');
}catch(error){await rm(directory,{recursive:true,force:true});throw error;}
