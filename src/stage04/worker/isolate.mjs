import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve, isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonical, digest, fail, runProgram, shape} from './program.mjs';

const issued = new WeakSet();
const directory = fileURLToPath(new URL('.', import.meta.url));
const numeric = ['cpuSeconds', 'addressBytes', 'openFiles', 'wallMs', 'heapMiB', 'messageBytes'];
const pinned = ['unshare', 'bwrap', 'prlimit', 'node', 'libraries'];

function verifyPin(pin) {
  shape(pin, ['path', 'digest']);
  if (typeof pin.path !== 'string' || !isAbsolute(pin.path) ||
      !/^sha256:[a-f0-9]{64}$/u.test(pin.digest)) fail('ISOLATION_UNAVAILABLE');
  try {
    const actual = 'sha256:' + createHash('sha256').update(readFileSync(pin.path)).digest('hex');
    if (actual !== pin.digest) fail('ISOLATION_UNAVAILABLE');
  } catch { fail('ISOLATION_UNAVAILABLE'); }
}

export function requireWorkerResult(result) {
  if (!issued.has(result)) fail('DENIED');
}

export async function runStage04Worker({program, inputs, policy, signal}) {
  if (process.platform !== 'linux') fail('ISOLATION_UNAVAILABLE');
  if (signal?.aborted) fail('CANCELLED');
  shape(policy, [...pinned, ...numeric]);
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
  for (const key of pinned.slice(0, -1)) verifyPin(policy[key]);
  if (!Array.isArray(policy.libraries)) fail('INVALID');
  const libraryMounts = [];
  for (const lib of policy.libraries) {
    verifyPin(lib);
    if (!/^\/lib(?:64)?\//u.test(lib.path) || resolve(lib.path) !== lib.path) fail('INVALID');
    libraryMounts.push('--ro-bind', lib.path, lib.path);
  }
  if (signal?.aborted) fail('CANCELLED');
  const args = ['--user', '--map-root-user', '--net', policy.bwrap.path,
    '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--die-with-parent',
    '--new-session', '--clearenv', '--cap-drop', 'ALL', '--dev', '/dev',
    ...libraryMounts, '--ro-bind', policy.node.path, '/runtime/node',
    '--ro-bind', resolve(directory, 'entry.mjs'), '/runtime/entry.mjs',
    '--ro-bind', resolve(directory, 'program.mjs'), '/runtime/program.mjs',
    '--dir', '/work', '--remount-ro', '/', '--chdir', '/work',
    '/runtime/node', '--jitless', '--max-old-space-size=' + policy.heapMiB, '/runtime/entry.mjs'];
  return await new Promise((resolvePromise, reject) => {
    const child = spawn(policy.prlimit.path, [
      '--cpu=' + policy.cpuSeconds, '--as=' + policy.addressBytes, '--nofile=' + policy.openFiles,
      '--fsize=0', '--core=0', '--', policy.unshare.path, ...args,
    ], {detached:true, env:{}, stdio:['pipe', 'pipe', 'ignore']});
    const chunks = [];
    let stopped, total = 0;
    const stop = code => {
      stopped ??= code;
      // The private PID namespace and die-with-parent cover the bwrap session.
      try { if (child.pid) process.kill(-child.pid, 'SIGKILL'); } catch {}
    };
    const abort = () => stop('CANCELLED');
    const timer = setTimeout(() => stop('WORKER_BUDGET'), policy.wallMs);
    signal?.addEventListener('abort', abort, {once:true});
    if (signal?.aborted) abort();
    child.stdin.on('error', () => {});
    child.once('error', () => { stopped ??= 'ISOLATION_UNAVAILABLE'; });
    child.stdout.on('data', chunk => {
      total += chunk.length;
      if (total > policy.messageBytes) stop('WORKER_BUDGET');
      if (!stopped) chunks.push(chunk);
    });
    child.once('close', (code, termination) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      try {
        if (stopped || signal?.aborted) fail(stopped ?? 'CANCELLED');
        if (termination) fail('WORKER_TERMINATED');
        if (code !== 0) fail('ISOLATION_UNAVAILABLE');
        let response;
        try { response = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks))); }
        catch { fail('WORKER_PROTOCOL'); }
        if (response?.refused === 'INVALID') fail('INVALID');
        shape(response, ['intent']);
        shape(response.intent, ['kind', 'resource', 'data']);
        const normalized = canonical(response.intent);
        if (normalized !== canonical(runProgram(admitted.program, admitted.inputs))) fail('WORKER_PROTOCOL');
        // The opaque in-process attestation is never accepted over HTTP/agent input.
        const result = Object.freeze({programDigest, inputDigest,
          intentDigest: digest(response.intent), normalized});
        issued.add(result);
        resolvePromise(result);
      } catch (error) { reject(error); }
    });
    child.stdin.end(payload);
  });
}
