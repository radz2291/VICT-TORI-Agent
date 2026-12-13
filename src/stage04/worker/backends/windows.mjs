import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,normalize} from 'node:path';
import {fail,shape} from '../program.mjs';
import {windowsRequest} from './windows-guest.mjs';

export const windowsPins = ['helper','engine','guest'];
const outputs = ['supervisor.exe','runtime/wasmtime.exe','runtime/guest.cwasm'];
const cleanupMs = 2000; // Time for the trusted supervisor to close its Job after cancellation.

function pinnedBytes(pin) {
  shape(pin,['path','digest']);
  try {
    if (typeof pin.path !== 'string' || !/^[a-z]:[\\/]/iu.test(pin.path) ||
        !/^sha256:[a-f0-9]{64}$/u.test(pin.digest) || !lstatSync(pin.path).isFile() ||
        normalize(pin.path).toLowerCase() !== realpathSync(pin.path).toLowerCase()) fail('ISOLATION_UNAVAILABLE');
    const bytes = readFileSync(pin.path);
    if (pin.digest !== 'sha256:'+createHash('sha256').update(bytes).digest('hex')) fail('ISOLATION_UNAVAILABLE');
    return bytes;
  } catch { fail('ISOLATION_UNAVAILABLE'); }
}

export async function runWindowsWorker({payload,policy,signal}) {
  if (process.arch !== 'x64') fail('ISOLATION_UNAVAILABLE');
  const windows = process.env.SystemRoot;
  if (!windows || !/^[a-z]:[\\/]/iu.test(windows)) fail('ISOLATION_UNAVAILABLE');
  const wasmMemory = policy.heapMiB * 1024 * 1024;
  if (!Number.isSafeInteger(wasmMemory) || policy.commitBytes < wasmMemory ||
      policy.messageBytes > 2147483647) fail('INVALID');
  const {input,entry} = windowsRequest(payload);
  if (input.length > 2147483647) fail('WORKER_BUDGET');

  const assets = windowsPins.map(key => pinnedBytes(policy[key]));
  if (signal?.aborted) fail('CANCELLED');
  const root = mkdtempSync(join(tmpdir(),'tori-stage04-worker-'));
  const runtime = join(root,'runtime');
  const profile = join(root,'empty');
  try {
    mkdirSync(runtime);
    mkdirSync(profile);
    for (const [index,file] of outputs.entries()) writeFileSync(join(root,file),assets[index],{flag:'wx'});
    return await execute({root,runtime,profile,windows,input,entry,policy,wasmMemory,signal});
  } finally {
    rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});
  }
}

function execute({root,runtime,profile,windows,input,entry,policy,wasmMemory,signal}) {
  return new Promise((resolve,reject) => {
    const child = spawn(join(root,outputs[0]), [
      root,input.length,policy.messageBytes,policy.wallMs,policy.cpuSeconds,policy.commitBytes,wasmMemory,
    ].map(String), {
      cwd:runtime, windowsHide:true, stdio:['pipe','pipe','ignore'],
      env:{SystemRoot:windows,WINDIR:windows,TEMP:profile,TMP:profile,USERPROFILE:profile,LOCALAPPDATA:profile,APPDATA:profile},
    });
    let stopped, total = 0, force;
    const chunks = [];
    const stop = code => {
      if (stopped) return;
      stopped = code;
      // Closing the supervisor's input makes it terminate the Job and clean up
      // even after it has already passed the request to the guest.
      child.stdin.destroy();
      force = setTimeout(() => child.kill('SIGKILL'),cleanupMs);
    };
    const abort = () => stop('CANCELLED');
    const timer = setTimeout(() => stop('WORKER_BUDGET'),policy.wallMs);
    signal?.addEventListener('abort',abort,{once:true});
    if (signal?.aborted) abort();
    child.stdin.on('error',() => {});
    child.once('error',() => stop('ISOLATION_UNAVAILABLE'));
    child.stdout.on('data',chunk => {
      total += chunk.length;
      if (total > policy.messageBytes) stop('WORKER_BUDGET');
      if (!stopped) chunks.push(chunk);
    });
    child.once('close',code => {
      clearTimeout(timer);
      clearTimeout(force);
      signal?.removeEventListener('abort',abort);
      try {
        if (stopped || signal?.aborted) fail(stopped ?? 'CANCELLED');
        if (code === 64) fail('WORKER_BUDGET');
        if (code === 65) fail('CANCELLED');
        if (code !== 0) fail('ISOLATION_UNAVAILABLE');
        resolve(Buffer.concat(chunks));
      } catch (error) { reject(error); }
    });
    if (!stopped) {
      child.stdin.write(entry);
      child.stdin.write(input);
    }
  });
}
