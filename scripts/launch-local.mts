import {fileURLToPath} from 'node:url';
import {isAbsolute} from 'node:path';
import {readOwnerLocalSettings,startStandardLocalHost} from '../src/host/standard-local-host.ts';

const [settingsPath,...rest]=process.argv.slice(2);
if(!settingsPath||rest.length||!isAbsolute(settingsPath))throw Error('Supply the absolute local owner settings file.');
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const host=await startStandardLocalHost({settings:readOwnerLocalSettings(settingsPath)});
for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>void host.close().catch(()=>{process.exitCode=1;}));
// Local one-use handoff to the launching process only; never log to stage evidence.
process.stdout.write(JSON.stringify({bootstrap:host.server.bootstrapUrl})+'\n');
