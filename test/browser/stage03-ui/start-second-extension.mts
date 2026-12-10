import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startStage02Preview} from '../../../src/host/stage02-preview.ts';
import {uiProofExtension} from '../../fixtures/ui-extension/adapter.ts';

if(!process.argv[2])throw Error('Provide the compiled preview asset directory.');
const directory=mkdtempSync(join(tmpdir(),'tori-stage03-ui-browser-'));
const app=await startStage02Preview({
  directory,assetsDir:resolve(process.argv[2]),vaultKey:randomBytes(32),
  workspaceExtensions:[uiProofExtension],bootstrapGeneratedExtensions:['tori.ui-proof'],
});
async function close(){try{await app.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}}
process.once('SIGTERM',()=>void close());process.once('SIGINT',()=>void close());
// Use the one-shot URL only in this proof process. Do not record it in evidence.
process.stdout.write(JSON.stringify({bootstrap:app.server.bootstrapUrl})+'\n');
