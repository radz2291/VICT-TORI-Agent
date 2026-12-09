import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview} from '../src/host/dedicated-branch-tree-launcher.ts';
const [flag,assets,directory,...rest]=process.argv.slice(2);
const fresh=flag==='--fresh-disposable'||flag==='--fresh-development-glm-disposable'||flag==='--fresh-owner-local';
const resume=flag==='--resume-disposable'||flag==='--resume-development-glm-disposable'||flag==='--resume-owner-local';
const live=flag==='--fresh-development-glm-disposable'||flag==='--resume-development-glm-disposable';
if(!assets||rest.length||(!fresh&&!resume)||(fresh?!!directory:!directory))
 throw Error('Explicit generated-only launcher: use a fresh or resume disposable flag and assets directory.');
const mode=flag==='--fresh-owner-local'||flag==='--resume-owner-local'?'owner-local':live?'glm-development':'synthetic';
const keyFile=process.env.TORI_REVIEW_DEV_KEY_FILE;
if(live&&fresh&&!keyFile)throw Error('TORI_REVIEW_DEV_KEY_FILE_REQUIRED');
const target=fresh?createDisposableBranchTreeReviewDirectory(mode):directory!;
const ready=await startDisposableBranchTreeReview(target,resolve(assets),{
 mode,...(live&&fresh&&keyFile?{readDevelopmentCredential:async()=>(await readFile(keyFile,'utf8')).split(/\r?\n/,1)[0]!.trim()}:{}),
});
process.stdout.write(JSON.stringify({directory:target,bootstrap:ready.host.server.bootstrapUrl})+'\n');
for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>void ready.close());