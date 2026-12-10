import {resolve} from 'node:path';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {deskHandoffExtension} from './adapter.ts';

const [directory,assetsDir,resume]=process.argv.slice(2);
if(!directory||!assetsDir)throw Error('Pass the disposable data directory and built asset directory.');
const app=await startStage02Preview({
  directory:resolve(directory),assetsDir:resolve(assetsDir),
  // Public fixed key for disposable fixture data only; never use with a real workspace.
  vaultKey:new Uint8Array(32).fill(31),
  workspaceExtensions:[deskHandoffExtension],...(resume ? {} : {bootstrapGeneratedExtensions:['tori.desk-handoff']}),
});
process.once('SIGTERM',()=>void app.close());
process.stdout.write(JSON.stringify({bootstrap:app.server.bootstrapUrl,inspection:await app.inspect()})+'\n');
