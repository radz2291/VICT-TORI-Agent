import {randomBytes} from 'node:crypto';
import {lstatSync,mkdtempSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {startStage02Preview} from '../src/host/stage02-preview.ts';

const [flag,assets,resume,...rest]=process.argv.slice(2);
if(!assets||rest.length||(!resume?flag!=='--fresh-generated':flag!=='--resume-generated'))
  throw new Error('Use --fresh-generated <assets> or --resume-generated <assets> <generated-directory>.');
const scratch=realpathSync(tmpdir());
const directory=resume?realpathSync(resume):mkdtempSync(join(scratch,'tori-stage03-generated-'));
if(dirname(directory)!==scratch||!basename(directory).startsWith('tori-stage03-generated-'))
  throw new Error('Generated Scene Review workspace required');
const dataPath=join(directory,'stage03-generated-preview.key');
if(!resume)writeFileSync(dataPath,randomBytes(32),{mode:0o600,flag:'wx'});
const keyStat=lstatSync(dataPath);
if(keyStat.isSymbolicLink()||!keyStat.isFile())throw new Error('Generated Scene Review workspace required');
const key=readFileSync(dataPath);
if(key.length!==32)throw new Error('Generated Scene Review workspace required');
const preview=await startStage02Preview({directory,assetsDir:resolve(assets),vaultKey:key,
  sceneReview:{questionLifetimeMs:30*60*1000,...(!resume?{bootstrapGeneratedSelection:true as const}:{})},
}).finally(()=>key.fill(0));
for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>void preview.close());
// Local one-time handoff. Never put this URL or its token into evidence.
process.stdout.write(JSON.stringify({directory,bootstrap:preview.server.bootstrapUrl})+'\n');
