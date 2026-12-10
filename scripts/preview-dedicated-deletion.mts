import {resolve} from 'node:path';
import {createDisposableDeletionHostDirectory,startDisposableDeletionHost} from '../src/host/dedicated-deletion-launcher.ts';
const [mode,assets,directory,...rest]=process.argv.slice(2);
if(!assets||rest.length||(mode==='--fresh-disposable'?!!directory:mode!=='--resume-disposable'||!directory))
 throw Error('Explicit disposable-only launcher: --fresh-disposable <assets> | --resume-disposable <assets> <dedicated-dir>');
const target=mode==='--fresh-disposable'?createDisposableDeletionHostDirectory():directory!;
const ready=await startDisposableDeletionHost(target,resolve(assets));
process.stdout.write(JSON.stringify({directory:target,bootstrap:ready.host.server.bootstrapUrl})+'\n');
for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>void ready.close());
