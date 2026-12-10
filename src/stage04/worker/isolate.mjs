import {fileURLToPath} from 'node:url';
import {canonical, digest, fail, runProgram, shape} from './program.mjs';
import {runLinuxWorker} from './backends/linux.mjs';

const issued = new WeakSet();
const directory = fileURLToPath(new URL('.', import.meta.url));
const numeric = ['cpuSeconds', 'addressBytes', 'openFiles', 'wallMs', 'heapMiB', 'messageBytes'];
const linuxPins = ['unshare', 'bwrap', 'prlimit', 'node', 'libraries'];

export function requireWorkerResult(result) {
  if (!issued.has(result)) fail('DENIED');
}

export async function runStage04Worker({program, inputs, policy, signal}) {
  if (process.platform !== 'linux') fail('ISOLATION_UNAVAILABLE');
  if (signal?.aborted) fail('CANCELLED');
  shape(policy, [...linuxPins, ...numeric]);
  for (const key of numeric) {
    if (!Number.isSafeInteger(policy[key]) || policy[key] <= 0) fail('INVALID');
  }
  // Node's native timer cannot represent larger delays without wrapping to 1 ms.
  if (policy.wallMs > 2147483647) fail('INVALID');
  const payload = canonical({program, inputs});
  if (Buffer.byteLength(payload) > policy.messageBytes) fail('WORKER_BUDGET');
  const admitted = JSON.parse(payload);
  const programDigest = digest(admitted.program);
  const inputDigest = digest(admitted.inputs);
  // The OS backend is selected inside the host, never supplied by a caller.
  const output = await runLinuxWorker({payload, policy, signal, directory});
  if (signal?.aborted) fail('CANCELLED');
  let response;
  try { response = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(output)); }
  catch { fail('WORKER_PROTOCOL'); }
  if (response?.refused === 'INVALID') fail('INVALID');
  shape(response, ['intent']);
  shape(response.intent, ['kind', 'resource', 'data']);
  const normalized = canonical(response.intent);
  if (normalized !== canonical(runProgram(admitted.program, admitted.inputs))) fail('WORKER_PROTOCOL');
  const result = Object.freeze({programDigest, inputDigest,
    intentDigest: digest(response.intent), normalized});
  // Raw backend bytes cannot mint this opaque, in-process attestation.
  issued.add(result);
  return result;
}
