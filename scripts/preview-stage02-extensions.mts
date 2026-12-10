import {randomBytes} from 'node:crypto';
import {lstatSync,mkdtempSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve} from 'node:path';
import {startStage02Preview} from '../src/host/stage02-preview.ts';
const [flag,assets,resume,...rest]=process.argv.slice(2);
if(!assets||rest.length||(!resume?flag!=='--fresh-generated':flag!=='--resume-generated'))
  throw new Error('Use --fresh-generated <assets> or --resume-generated <assets> <generated-directory>.');
const directory=resume?realpathSync(resume):mkdtempSync(join(tmpdir(),'tori-stage02-generated-'));
if(!basename(directory).startsWith('tori-stage02-generated-'))throw new Error('Generated workspace required');
const dataPath=join(directory,'stage02-generated-preview.key');
if(!resume)writeFileSync(dataPath,randomBytes(32),{mode:0o600,flag:'wx'});
if(lstatSync(dataPath).isSymbolicLink()||!lstatSync(dataPath).isFile())throw new Error('Generated workspace required');
const key=readFileSync(dataPath);
if(key.length!==32)throw new Error('Generated workspace required');
const preview=await startStage02Preview({directory,assetsDir:resolve(assets),vaultKey:key}).finally(()=>key.fill(0));
for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>void preview.close());
process.stdout.write(JSON.stringify({directory,bootstrap:preview.server.bootstrapUrl})+'\n');
