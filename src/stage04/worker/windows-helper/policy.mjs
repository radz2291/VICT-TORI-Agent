import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fail,shape} from '../program.mjs';

const engine = 'dd471c8fb59a8c9e8161c62c5a1ec1128b1edf3fef2d1166148e1f37110d84b4';
const guestSource = '2c218412cb8b17e46ee91bea7556ec38f5b9b6bd6312fddd3ceeed14aa71eaaa';

export function readWindowsWorkerPolicy(directory) {
  if (process.platform !== 'win32' || process.arch !== 'x64' || !directory) fail('ISOLATION_UNAVAILABLE');
  const root = resolve(directory);
  const receipt = JSON.parse(readFileSync(join(root,'worker.json'),'utf8'));
  shape(receipt,['version','helperSource','compiler','helper','engine','guest','guestSource']);
  const source = readFileSync(new URL('./WorkerSupervisor.cs',import.meta.url));
  if (receipt.version !== 1 || receipt.engine !== engine || receipt.guestSource !== guestSource ||
      receipt.helperSource !== createHash('sha256').update(source).digest('hex')) fail('ISOLATION_UNAVAILABLE');
  const pin = (file,digest) => ({path:join(root,file),digest:'sha256:'+digest});
  return {
    helper:pin('supervisor.exe',receipt.helper),engine:pin('wasmtime.exe',receipt.engine),guest:pin('guest.cwasm',receipt.guest),
    cpuSeconds:3,commitBytes:268435456,heapMiB:64,wallMs:8000,messageBytes:262144,
  };
}
