/** Browser proof only. No external provider or owner database. */
import {randomBytes} from 'node:crypto';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {startStage03SceneReviewPreview} from '../../../extensions/scene-review/server/preview.ts';

const [assets,...rest]=process.argv.slice(2);
if(!assets||rest.length)throw new Error('Expected compiled preview assets only');
const key=randomBytes(32);
const directory=await mkdtemp(join(tmpdir(),'tori-stage03-held-card-proof-'));
let offerCount=0;
const preview=await startStage03SceneReviewPreview({
  directory,assetsDir:resolve(assets),vaultKey:key,selectGenerated:true,chatCardFixture:true,
  async beforeOfferResult(signal?:AbortSignal){
    if(++offerCount!==2)return;
    if(!signal)throw new Error('Missing native chat turn AbortSignal');
    process.stderr.write('HELD_COMPLETED_OFFER\n');
    const [command]=await once(process.stdin,'data',{signal});
    if(String(command).trim()!=='release')throw new Error('Unknown proof control');
    process.stdin.pause();
  },
}).finally(()=>key.fill(0));
for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>void preview.close());
process.stdout.write(JSON.stringify({bootstrap:preview.server.bootstrapUrl})+'\n');
