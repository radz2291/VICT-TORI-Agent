import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, dirname, join, relative, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';

const launcher = resolve('scripts/launch-tori-windows.mts');
const thisFile = fileURLToPath(import.meta.url);
const fixtureKey = 'fixture-only-guarded-archive';
const ordinaryProvider = {routeId: 'mastra-api:groq', modelId: 'llama-3.3-70b-versatile',
  endpoint: 'https://api.groq.com/openai/v1/chat/completions'};
const builderProvider = {routeId: 'mastra-api:zai', modelId: 'glm-5.3-flash',
  endpoint: 'https://api.z.ai/api/paas/v4/chat/completions'};
const builderPrompt = 'Build a Daily Reset log with a date, what I reset and my next step. Let me try it first.';
const builderReply = 'The fictional Daily Reset candidate is ready.';
const builderTool = 'tori_builder_prepare';
const builderInput = {
  slug: 'daily-reset', title: 'Daily Reset', description: 'Track a fictional daily reset and the next step.',
  fields: [
    {name: 'resetDate', label: 'Reset date', codec: 'date', required: true, role: 'group-date'},
    {name: 'reset', label: 'What I reset', codec: 'text', required: true},
    {name: 'nextStep', label: 'Next step', codec: 'text', required: true, role: 'next-step'},
  ],
};
const target = {
  title: 'Fictional archive target',
  original: {prompt: 'Archive fixture rehearsal slate original marker.', reply: 'Fictional rehearsal reply for target original.'},
  revision: {prompt: 'Archive fixture rehearsal slate revision marker.', reply: 'Fictional rehearsal reply for target revision.'},
};
const keeper = {
  title: 'Fictional archive keeper',
  original: {prompt: 'Archive fixture reflector keeper marker.', reply: 'Fictional rehearsal reply for keeper.'},
};
const prompts = new Map([
  [target.original.prompt, {id: 'target-original', reply: target.original.reply}],
  [target.revision.prompt, {id: 'target-revision', reply: target.revision.reply}],
  [keeper.original.prompt, {id: 'keeper', reply: keeper.original.reply}],
]);

function interceptFixtureProvider() {
  assert.equal(resolve(process.argv[1]!), launcher);
  const mode = process.env.TORI_GUARDED_DELETE_FIXTURE;
  assert.ok(mode === 'plain' || mode === 'generated' || mode === 'crash');
  if (mode === 'crash') {
    const exec = DatabaseSync.prototype.exec;
    DatabaseSync.prototype.exec = function (sql: string) {
      if (sql === 'VACUUM;') process.exit(86);
      return exec.call(this, sql);
    };
  }
  const provider = mode === 'generated' ? builderProvider : ordinaryProvider;
  const nativeFetch = globalThis.fetch;
  const detachedOrigins = new Set<string>();
  const detachedSurface = /^\/api\/extensions\/surfaces\/(tori\.daily-reset-[a-f0-9]{32})\/\1\.workspace\/[1-9]\d*\/[1-9]\d*$/;
  globalThis.fetch = async (resource, init) => {
    const request = new Request(resource, init);
    const url = new URL(request.url);
    if (mode === 'generated' && /^http:\/\/127\.0\.0\.1:[1-9]\d*$/.test(url.origin) &&
        !url.username && !url.password && !url.search && !url.hash) {
      // Review qualification and Try use fresh, detached servers in this fixture root.
      if (request.method === 'GET' && request.redirect === 'manual' && init?.signal &&
          /^\/bootstrap\/[\w-]{43}$/.test(url.pathname)) {
        const response = await nativeFetch(request);
        if (response.status === 303) detachedOrigins.add(url.origin);
        return response;
      }
      if (detachedOrigins.has(url.origin) && request.redirect === 'error' && request.headers.has('cookie') &&
          ((request.method === 'GET' && url.pathname === '/api/workspace') ||
            (['GET', 'POST'].includes(request.method) && detachedSurface.test(url.pathname))))
        return nativeFetch(request);
    }
    assert.ok(request.url === provider.endpoint && request.method === 'POST', 'Unexpected fixture egress refused');
    assert.ok(request.headers.get('authorization') === 'Bearer ' + fixtureKey, 'Expected the synthetic fixture credential');
    const body = await request.json() as {model: string; stream: boolean; messages: {role: string; content: unknown}[]; tools?: {function: {name: string}}[]};
    assert.equal(body.model, provider.modelId);
    assert.equal(body.stream, true);
    const raw = body.messages.findLast(message => message.role === 'user')?.content;
    const prompt = typeof raw === 'string' ? raw : Array.isArray(raw)
      ? raw.filter(part => part?.type === 'text').map(part => part.text).join('') : undefined;
    let fixture = prompt && prompts.get(prompt);
    let toolCall = false;
    if (mode === 'generated' && prompt === builderPrompt) {
      const lastRole = body.messages.at(-1)?.role;
      assert.ok(lastRole === 'user' || lastRole === 'tool', 'Expected a fresh Builder request or tool continuation');
      toolCall = lastRole === 'user';
      if (toolCall) assert.ok(body.tools?.some(tool => tool.function.name === builderTool));
      else {
        const result = JSON.stringify(body.messages.at(-1)?.content ?? '');
        const code = result.match(/\b(?:VICT_[A-Z0-9_]+|WORKER_[A-Z0-9_]+|BUILD_UNAVAILABLE|vict-[a-z-]+)\b/)?.[0];
        console.log(JSON.stringify({archiveBuilderTerminal: {candidate: /\bcandidateId\b/.test(result), code}}));
      }
      fixture = {id: toolCall ? 'builder-prepare' : 'builder-complete', reply: builderReply};
    }
    assert.ok(fixture, 'Only the exact fictional archive prompts are authorized');
    console.log(JSON.stringify({archiveFixturePrompt: fixture.id}));
    const id = 'chatcmpl-fixture-' + randomUUID();
    const chunk = (delta: object, finish: string | null) => 'data: ' + JSON.stringify({
      id, object: 'chat.completion.chunk', created: 1, model: provider.modelId,
      choices: [{index: 0, delta, finish_reason: finish}],
    }) + '\n\n';
    const delta = toolCall ? {role: 'assistant', tool_calls: [{index: 0, id: 'call-fixture-' + randomUUID(),
      type: 'function', function: {name: builderTool, arguments: JSON.stringify(builderInput)}}]}
      : {role: 'assistant', content: fixture.reply};
    return new Response(chunk(delta, null) + chunk({}, toolCall ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n',
      {headers: {'content-type': 'text/event-stream'}});
  };
}

function fixtureEnvironment(directory: string, extra: readonly string[] = []): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {TEMP: directory, TMP: directory};
  for (const name of ['SystemRoot', 'WINDIR', 'Path', 'PATHEXT', ...extra]) {
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  return env;
}

type Ready = {bootstrap: string; verificationBootstrap: string; origin: string; pid: number};
type BrowserRelease = {applicationVersion: string; conversationSourceDigest: string; selectionOccurrence: string};
type WarmEvidence = {targetId: string; keeperId: string; release: BrowserRelease; namedCancel?: boolean;
  wrongReceiptRefused?: boolean; staleArchiveRefused?: boolean; warmDeletePending: boolean; widths: number[]};
type ColdEvidence = {release: BrowserRelease; recoveredAfterRestart: boolean; keeperTranscriptRetained: boolean};

async function until<T>(read: () => T | undefined, label: string): Promise<T> {
  const deadline = performance.now() + 60_000;
  while (performance.now() < deadline) {
    const value = read();
    if (value !== undefined) return value;
    await delay(40);
  }
  throw Error('Archive fixture timed out at ' + label);
}

async function setupFixtureModel(ready: Ready, provider: typeof ordinaryProvider) {
  const {routeId, modelId} = provider;
  const boot = await fetch(ready.bootstrap, {redirect: 'manual'});
  assert.equal(boot.status, 303);
  const cookie = boot.headers.getSetCookie()[0]?.split(';')[0];
  assert.ok(cookie);
  const endpoint = ready.origin + '/api/environment/connections';
  async function settings(command?: object) {
    const response = await fetch(endpoint, {
      headers: {cookie: cookie!, ...(command ? {origin: ready.origin, 'content-type': 'application/json'} : {})},
      ...(command ? {method: 'POST', body: JSON.stringify(command)} : {}),
    });
    assert.equal(response.status, 200, 'Disposable provider setup');
    return response.json();
  }
  const initial = await settings();
  const {view: added} = await settings({action: 'add', revision: initial.revision, routeId, label: 'Fictional archive provider',
    modelIds: [modelId], secret: fixtureKey});
  const connectionId = added.connections.find((row: {routeId: string}) => row.routeId === routeId)?.id;
  assert.ok(connectionId);
  const {view: enabled} = await settings({action: 'set-enabled', revision: added.revision, connectionId, enabled: true});
  const {view: configured} = await settings({action: 'set-default', revision: enabled.revision,
    selection: {connectionId, modelId, modeId: initial.modes[0].id, tools: []}});
  assert.equal(configured.defaultSelection.modelId, modelId);
}

async function browser<T>(ready: Ready, chromium: string, directory: string, phase: 'warm' | 'cold',
  afterGeneratedSelection: boolean): Promise<T> {
  const proc = spawn('python', ['test/host/stage04-guarded-delete.py'], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: fixtureEnvironment(directory, ['PYTHONPATH']),
  });
  let output = '', diagnostics = '';
  proc.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  proc.stderr.setEncoding('utf8').on('data', chunk => { diagnostics += chunk; });
  proc.stdin.end(JSON.stringify({origin: ready.origin, bootstrap: ready.verificationBootstrap, phase,
    chromium, target, keeper, afterGeneratedSelection, builderPrompt, builderReply}));
  const code = await new Promise<number | null>((done, reject) => {
    proc.once('error', reject);
    proc.once('close', done);
  });
  if (code !== 0) {
    const safe = diagnostics.replaceAll(ready.bootstrap, '[fixture bootstrap]')
      .replaceAll(ready.verificationBootstrap, '[fixture browser bootstrap]')
      .replace(/\/bootstrap\/[\w-]{43}/g, '/bootstrap/[fixture]');
    throw Error('Guarded archive browser fixture failed during ' + phase + '\n' + safe);
  }
  return JSON.parse(output) as T;
}

function fixtureFiles(directory: string): string[] {
  return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? fixtureFiles(path) : entry.isFile() ? [path] : [];
  });
}

function findLogicalMarker(path: string, marker: string) {
  const base = path.replace(/-(wal|shm|journal)$/, '');
  assert.match(basename(base), /^mastra[\w.-]*\.(?:db|sqlite)$/);
  const db = new DatabaseSync(base, {readOnly: true});
  const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
  const matches: string[] = [];
  try {
    db.exec('PRAGMA query_only=ON');
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name LIKE 'mastra_%'").all();
    for (const row of tables) {
      const table = String(row.name);
      for (const column of db.prepare('SELECT name FROM pragma_table_info(?)').all(table)) {
        const field = String(column.name);
        if (db.prepare('SELECT 1 FROM ' + quote(table) + ' WHERE instr(CAST(' + quote(field) + ' AS TEXT),?)>0 LIMIT 1').get(marker))
          matches.push(table + '.' + field);
      }
    }
  } finally { db.close(); }
  return matches;
}

function proveStoredChats(root: string, evidence: WarmEvidence, deleted: boolean) {
  const files = fixtureFiles(root);
  const workspaces = files.filter(path => basename(path) === 'workspaces.sqlite');
  assert.equal(workspaces.length, 1, 'One disposable workspace store');
  const db = new DatabaseSync(workspaces[0]!, {readOnly: true});
  try {
    db.exec('PRAGMA query_only=ON');
    const row = db.prepare('SELECT 1 FROM tori_work_session WHERE id=?');
    const fence = db.prepare('SELECT state FROM tori_conversation_deletion_fence WHERE chat_id=?').get(evidence.targetId);
    assert.equal(Boolean(row.get(evidence.targetId)), !deleted);
    assert.ok(row.get(evidence.keeperId));
    assert.equal(fence?.state, deleted ? 'deleted' : 'deleting');
  } finally { db.close(); }
  const checked = files.filter(path =>
    /^(?:(?:workspaces|switch-control|extension-releases)\.sqlite|mastra[\w.-]*\.(?:db|sqlite))(?:-wal|-shm|-journal)?$/.test(basename(path)));
  const pages = checked.map(path => ({path, file: basename(path), bytes: readFileSync(path)}));
  const targetMarkers = {
    title: target.title, original: target.original.prompt, revision: target.revision.prompt,
    ...(deleted ? {originalReply: target.original.reply, revisedReply: target.revision.reply} : {}),
  };
  const retained: Array<{marker: string; files: string[]; logical: string[]}> = [];
  for (const [label, marker] of Object.entries(targetMarkers)) {
    const matching = pages.filter(page => page.bytes.includes(Buffer.from(marker)));
    if (deleted && matching.length) retained.push({marker: label, files: matching.map(page => page.file),
      logical: matching.filter(page => /^mastra[\w.-]*\.(?:db|sqlite)(?:-wal|-shm|-journal)?$/.test(page.file))
        .flatMap(page => findLogicalMarker(page.path, marker))});
    if (!deleted) assert.ok(matching.length, 'Target ' + label + ' marker before recovery');
  }
  assert.deepEqual(retained, [], 'No target canaries after cold recovery');
  assert.ok(pages.some(page => page.bytes.includes(Buffer.from(keeper.original.prompt))), 'Keeper marker in owned SQLite files');

}

function readDurableSelection(root: string) {
  const controls = fixtureFiles(root).filter(path => basename(path) === 'extension-releases.sqlite');
  assert.equal(controls.length, 1, 'One cumulative release selection ledger');
  const ledger = new DatabaseSync(controls[0]!, {readOnly: true});
  try {
    ledger.exec('PRAGMA query_only=ON');
    const current = ledger.prepare('SELECT release_version AS release, selection_revision AS occurrence FROM vict_release_selection ' +
      'WHERE application_id=? ORDER BY selection_revision DESC LIMIT 1').get('tori.stage01-native-conversation');
    assert.ok(typeof current?.release === 'string' && Number.isSafeInteger(current.occurrence));
    return {release: current.release, occurrence: current.occurrence};
  } finally { ledger.close(); }
}

function nativeStoreFileProof(root: string) {
  const stores = fixtureFiles(root).filter(path => /^mastra[\w.-]*\.(?:db|sqlite)$/.test(basename(path)));
  assert.equal(stores.length, 1, 'One native conversation database');
  const file = stores[0]!;
  const {dev, ino} = lstatSync(file, {bigint: true});
  assert.ok(ino, 'NTFS must identify the native file');
  const descriptor = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    '$ErrorActionPreference="Stop"; $sections=[Security.AccessControl.AccessControlSections]' +
    '"Owner,Group,Access"; (Get-Acl -LiteralPath $env:TORI_FIXTURE_NATIVE_STORE).GetSecurityDescriptorSddlForm($sections)'],
    {windowsHide: true, encoding: 'utf8', env: {...fixtureEnvironment(root), TORI_FIXTURE_NATIVE_STORE: file}}).trim();
  assert.match(descriptor, /^O:[^\r\n]+G:[^\r\n]+D:/);
  return {dev, ino, acl: createHash('sha256').update(descriptor).digest('hex')};
}

async function recoverCrashFixture(path: string) {
  assert.equal(process.env.TORI_GUARDED_DELETE_CRASH_RECOVERY, '1');
  globalThis.fetch = async () => { throw Error('No network during guarded cold recovery'); };
  const root = realpathSync(path);
  const parent = realpathSync(tmpdir());
  assert.match(basename(parent), /^tori-guarded-delete-browser-[a-zA-Z\d]+$/);
  assert.equal(dirname(root), parent);
  assert.match(basename(root), /^tori-guarded-tree-[a-f0-9]{24}$/);
  const {startDisposableBranchTreeReview} = await import('../../src/host/dedicated-branch-tree-launcher.ts');
  let recovered = false;
  await assert.rejects(startDisposableBranchTreeReview(root, resolve('var/browser-build'), {
    mode: 'owner-local',
    async openCumulative(context) {
      recovered = context.recoveredCount === 1;
      throw Error('The recovery fixture stops before opening routes');
    },
  }), /TORI_DEDICATED_DELETE_UNAVAILABLE/);
  assert.ok(recovered, 'The dedicated startup gate must settle the fence before route assembly');
  console.log('FIXTURE_VICT_FENCE_RECOVERED');
}

function proveCrashRecovery(directory: string, warm: WarmEvidence) {
  const matches = readdirSync(directory, {withFileTypes: true})
    .filter(entry => entry.isDirectory() && /^tori-guarded-tree-[a-f0-9]{24}$/.test(entry.name));
  assert.equal(matches.length, 1);
  const root = realpathSync(join(directory, matches[0]!.name));
  assert.equal(dirname(root), directory);
  const state = new DatabaseSync(join(root, 'workspaces.sqlite'), {readOnly: true});
  try {
    const fence = state.prepare('SELECT state FROM tori_conversation_deletion_fence WHERE chat_id=?').get(warm.targetId);
    const session = state.prepare('SELECT 1 FROM tori_work_session WHERE id=?');
    assert.equal(fence?.state, 'deleting');
    assert.equal(session.get(warm.targetId), undefined);
    assert.ok(session.get(warm.keeperId));
  } finally { state.close(); }
  const result = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', thisFile, '--recover-crash-fixture', root], {
    windowsHide: true, timeout: 60000, encoding: 'utf8',
    env: {...fixtureEnvironment(directory), TORI_GUARDED_DELETE_CRASH_RECOVERY: '1'},
  });
  assert.ok(result.includes('FIXTURE_VICT_FENCE_RECOVERED'));
}

async function runFixture() {
  const [worker, option, ...extra] = process.argv.slice(2);
  const afterGeneratedSelection = option === '--after-generated-selection';
  const crashBeforeCompaction = option === '--crash-before-compaction';
  const chromium = process.env.TORI_BUILDER_PROOF_CHROMIUM;
  assert.ok(process.platform === 'win32' && worker && extra.length === 0 && chromium && existsSync(chromium) &&
    (option === undefined || afterGeneratedSelection || crashBeforeCompaction));
  assert.ok(existsSync('var/browser-build/index.html'), 'Build the browser assets served by the real launcher');
  const temp = realpathSync(tmpdir());
  const directory = mkdtempSync(join(temp, 'tori-guarded-delete-browser-'));
  const checkRelative = relative(temp, directory);
  assert.match(checkRelative, /^tori-guarded-delete-browser-[\da-zA-Z]+$/);
  assert.equal(dirname(directory), temp);
  const readyFile = join(directory, 'ready.json');
  const fixtureEvents: string[] = [];
  let builderTerminal: {candidate: boolean; code?: string} | undefined;
  let childExit: number | null | undefined;
  let launchFailure = false;
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', pathToFileURL(thisFile).href,
    launcher, resolve(worker), readyFile], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: {...fixtureEnvironment(directory), TORI_GUARDED_DELETE_FIXTURE: crashBeforeCompaction ? 'crash' : afterGeneratedSelection ? 'generated' : 'plain'},
  });
  let partial = '';
  child.stdout.setEncoding('utf8').on('data', chunk => {
    partial += chunk;
    const lines = partial.split('\n');
    partial = lines.pop()!;
    for (const line of lines) {
      try {
        const event = JSON.parse(line);
        const id = event.archiveFixturePrompt;
        if (event.archiveBuilderTerminal) builderTerminal = event.archiveBuilderTerminal;
        if (['keeper', 'target-original', 'target-revision', 'builder-prepare', 'builder-complete'].includes(id)) fixtureEvents.push(id);
      } catch { /* Launcher and SDK logs are not browser evidence. */ }
    }
  });
  const startupDiagnostics = new Set<string>();
  child.stderr.setEncoding('utf8').on('data', chunk => {
    for (const code of chunk.match(/\b(?:TORI_[A-Z0-9_]+|ERR_[A-Z0-9_]+|BUILD_UNAVAILABLE|ISOLATION_UNAVAILABLE)\b/g) ?? [])
      startupDiagnostics.add(code);
  });
  const exited = new Promise<void>(done => {
    child.once('error', () => { launchFailure = true; done(); });
    child.once('close', code => { childExit = code; done(); });
  });
  async function readyAfter(previous?: Ready) {
    return until(() => {
      if (launchFailure || childExit !== undefined) throw Error('Integrated archive launcher exited before readiness: ' + ([...startupDiagnostics].join(', ') || childExit));
      let value: Ready;
      try { value = JSON.parse(readFileSync(readyFile, 'utf8')); }
      catch { return undefined; }
      if (previous && value.origin === previous.origin) return undefined;
      assert.equal(value.pid, child.pid);
      assert.match(value.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
      for (const candidate of [value.bootstrap, value.verificationBootstrap]) {
        let boot: URL;
        try { boot = new URL(candidate); }
        catch { throw Error('Invalid private launcher readiness address'); }
        assert.ok(boot.origin === value.origin && /^\/bootstrap\/[\w-]{43}$/.test(boot.pathname));
      }
      return value;
    }, previous ? 'cold readiness' : 'initial readiness');
  }
  try {
    const ready = await readyAfter();
    const initialSelection = readDurableSelection(directory);
    await setupFixtureModel(ready, afterGeneratedSelection ? builderProvider : ordinaryProvider);
    let warm: WarmEvidence;
    try {
      warm = await browser<WarmEvidence>(ready, chromium, directory, 'warm', afterGeneratedSelection);
    } catch (error) {
      if (afterGeneratedSelection) console.error(JSON.stringify({builderTerminal}));
      throw error;
    }
    assert.ok(warm.warmDeletePending);
    if (!afterGeneratedSelection) assert.ok(warm.namedCancel && warm.wrongReceiptRefused && warm.staleArchiveRefused);
    proveStoredChats(directory, warm, false);
    const durableSelection = readDurableSelection(directory);
    if (afterGeneratedSelection) {
      assert.equal(durableSelection.occurrence, initialSelection.occurrence + 1, 'Exact generated release selection');
      assert.notEqual(durableSelection.release, initialSelection.release, 'The generated extension changed the selected release');
    } else assert.deepEqual(durableSelection, initialSelection);

    const nativeFileBefore = afterGeneratedSelection ? nativeStoreFileProof(directory) : undefined;
    writeFileSync(readyFile + '.restart', '', {flag: 'wx'});
    if (crashBeforeCompaction) {
      assert.equal(await until(() => childExit, 'simulated interruption before VACUUM'), 86);
      proveCrashRecovery(directory, warm);
      proveStoredChats(directory, warm, true);
      assert.deepEqual(readDurableSelection(directory), durableSelection);
      assert.deepEqual(fixtureEvents, ['keeper', 'target-original', 'target-revision']);
      console.log(JSON.stringify({interruptedBeforeVacuum: true, freshRecovery: true,
        targetMarkersRemoved: true, keeperRetained: true, selectedReleasePreserved: true, noRecoveryRoutes: true}));
      return;
    }
    const reopened = await readyAfter(ready);
    const cold = await browser<ColdEvidence>(reopened, chromium, directory, 'cold', afterGeneratedSelection);
    assert.ok(cold.recoveredAfterRestart && cold.keeperTranscriptRetained);
    assert.equal(cold.release.applicationVersion, warm.release.applicationVersion);
    assert.equal(cold.release.conversationSourceDigest, warm.release.conversationSourceDigest);
    assert.notEqual(cold.release.selectionOccurrence, warm.release.selectionOccurrence, 'Cold mount must get a fresh browser binding');
    proveStoredChats(directory, warm, true);
    assert.deepEqual(readDurableSelection(directory), durableSelection, 'Deletion must preserve the authoritative VICT selection');
    if (nativeFileBefore) assert.deepEqual(nativeStoreFileProof(directory), nativeFileBefore,
      'SQLite cold compaction must preserve the native file identity and owner, group and access descriptor');
    const earlier = afterGeneratedSelection ? ['builder-prepare', 'builder-complete'] : [];
    assert.deepEqual(fixtureEvents, [...earlier, 'keeper', 'target-original', 'target-revision']);
    console.log(JSON.stringify({afterGeneratedSelection, initialSelection, durableSelection,
      nativeFileAndAclPreserved: nativeFileBefore ? true : undefined, builderTerminal,
      namedCancel: warm.namedCancel, wrongReceiptRefused: warm.wrongReceiptRefused,
      staleArchiveRefused: warm.staleArchiveRefused, warmDeletePending: warm.warmDeletePending,
      recoveredAfterRestart: cold.recoveredAfterRestart, keeperTranscriptRetained: cold.keeperTranscriptRetained,
      selectedReleasePreserved: true, targetMarkersRemoved: true, fictionalProviderCalls: fixtureEvents.length, widths: warm.widths}));
  } finally {
    if (!launchFailure && childExit === undefined) {
      writeFileSync(readyFile + '.stop', '');
      const timer = setTimeout(() => child.kill('SIGTERM'), 30_000);
      try { await exited; } finally { clearTimeout(timer); }
    }
    await rm(directory, {recursive: true, force: true, maxRetries: 8, retryDelay: 75});
  }
}

if (resolve(process.argv[1] ?? '') !== thisFile) interceptFixtureProvider();
else if (process.argv[2] === '--recover-crash-fixture') await recoverCrashFixture(process.argv[3]!);
else await runFixture();
