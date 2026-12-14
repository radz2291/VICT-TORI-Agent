import {spawnSync} from 'node:child_process';
import {lstatSync,mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';

if(process.platform!=='win32')throw Error('Run this proof on native Windows.');
const parent=realpathSync(tmpdir());
const directory=mkdtempSync(join(parent,'tori-heal-'));
try{
  const result=spawnSync(process.execPath,[
    '--disable-warning=ExperimentalWarning','--test','test/stage04/healer-generated.test.mts',
  ],{
    stdio:'inherit',windowsHide:true,
    env:{...process.env,TEMP:directory,TMP:directory,TMPDIR:directory,TORI_HEALER_TEST_ROOT:directory},
  });
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
}finally{
  if(dirname(realpathSync(directory))!==parent||!lstatSync(directory).isDirectory())
    throw Error('Disposable Healer root changed.');
  rmSync(directory,{recursive:true,force:true,maxRetries:12,retryDelay:125});
}
