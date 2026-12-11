import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve,isAbsolute} from 'node:path';
import {fail,shape} from '../program.mjs';

const pinned = ['unshare', 'bwrap', 'prlimit', 'node'];
function verifyPin(pin) {
  shape(pin, ['path', 'digest']);
  if (typeof pin.path !== 'string' || !isAbsolute(pin.path) ||
      !/^sha256:[a-f0-9]{64}$/u.test(pin.digest)) fail('ISOLATION_UNAVAILABLE');
  try {
    const actual = 'sha256:' + createHash('sha256').update(readFileSync(pin.path)).digest('hex');
    if (actual !== pin.digest) fail('ISOLATION_UNAVAILABLE');
  } catch { fail('ISOLATION_UNAVAILABLE'); }
}

// Internal fixed Linux transport; returns bytes only, never a broker result.
export async function runLinuxWorker({payload, policy, signal, directory}) {
  for (const key of pinned) verifyPin(policy[key]);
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
    '--ro-bind', resolve(directory, 'rules.mjs'), '/runtime/rules.mjs',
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
        resolvePromise(Buffer.concat(chunks));
      } catch (error) { reject(error); }
    });
    child.stdin.end(payload);
  });
}
