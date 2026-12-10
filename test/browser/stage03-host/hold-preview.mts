/** Isolated browser proof only; deliberately blocks one real provider doStream until Stop aborts it. */
import {randomBytes} from 'node:crypto';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startStage03SceneReviewPreview as startStage02Preview} from '../../../extensions/scene-review/server/preview.ts';

const [assets,...rest]=process.argv.slice(2);
if(!assets||rest.length)throw new Error('Expected compiled preview assets only');
const key=randomBytes(32);
const directory=await mkdtemp(join(tmpdir(),'tori-stage03-held-browser-proof-'));
let began=false;
const preview=await startStage02Preview({directory,assetsDir:resolve(assets),vaultKey:key,
  questionLifetimeMs:30*60*1000,selectGenerated:true,
  async beforeDraftStream(signal){
    if(began)return;
    began=true;
    if(!signal)throw new Error('No actual provider AbortSignal');
    signal.throwIfAborted();
    process.stderr.write('SCENE_DRAFT_PROVIDER_STREAM_ENTERED\n');
    await new Promise<void>((_,reject)=>signal.addEventListener('abort',()=>{
      process.stderr.write('SCENE_DRAFT_PROVIDER_STREAM_ABORTED\n');
      reject(signal.reason);
    },{once:true}));
  },
}).finally(()=>key.fill(0));
for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>void preview.close());
process.stdout.write(JSON.stringify({directory,bootstrap:preview.server.bootstrapUrl})+'\n');
