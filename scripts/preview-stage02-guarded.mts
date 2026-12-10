import {resolve} from 'node:path';
import {createDisposableBranchTreeReviewDirectory} from '../src/host/dedicated-branch-tree-launcher.ts';
import {startGeneratedGuardedStage02} from '../src/host/stage02-guarded-qualification.ts';

const [mode,assets,arg]=process.argv.slice(2);
if(mode!=='--fresh-generated'&&mode!=='--resume-generated')throw new Error('Expected a generated guarded Stage 2 launch mode.');
const directory=mode==='--fresh-generated'?createDisposableBranchTreeReviewDirectory():resolve(arg!);
const launcher=await startGeneratedGuardedStage02({directory,assetsDir:resolve(assets??'var/browser-build')});
console.log(JSON.stringify({directory,bootstrap:launcher.host.server.bootstrapUrl}));
let stopping=false;
async function stop(){if(stopping)return;stopping=true;await launcher.close();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
