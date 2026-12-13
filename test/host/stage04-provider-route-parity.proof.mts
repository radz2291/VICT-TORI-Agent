import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

// Safety invariant: each run accepts only the synthetic credential created below.
// All SDK fetch calls are intercepted before starting either production launcher.
const [mode, scenario, assets, worker] = process.argv.slice(2);
assert.ok(mode === 'one-shot' || mode === 'integrated');
assert.ok(scenario === 'success' || scenario === 'http-400' || scenario === 'stream-drop' || (mode === 'integrated' && scenario === 'build'));
assert.ok(assets && worker && process.platform === 'win32');
const endpoint = 'https://api.z.ai/api/coding/paas/v4/chat/completions';
const routeId = 'mastra-api:zai-coding-plan';
const model = 'glm-5.3-flash';
const secret = 'fixture-only-no-real-credential';
const syntheticReply = 'A fictional rehearsal note.';
const builderTool = 'tori_builder_prepare';
const sceneTool = 'tori_scene-review_card_offer';
const dailyReset = {
  slug: 'daily-reset', title: 'Daily Reset', description: 'Track a fictional daily reset and the next step.',
  fields: [
    {name: 'resetDate', label: 'Reset date', codec: 'date', required: true, role: 'group-date'},
    {name: 'reset', label: 'What I reset', codec: 'text', required: true},
    {name: 'nextStep', label: 'Next step', codec: 'text', required: true, role: 'next-step'},
  ],
};
const nativeFetch = globalThis.fetch;
let phase = 'startup';
let detachedOrigin: string | undefined;
let checkingTrial = false;
let sentAt = 0;
const calls: Record<string, unknown>[] = [];
let unmatched = 0;

function streamResponse(drop: boolean, toolCall: boolean) {
  const chunk = (delta: object, finish: string | null) => 'data: ' + JSON.stringify({
    id: 'chatcmpl-fictional', object: 'chat.completion.chunk', created: 1, model,
    choices: [{index: 0, delta, finish_reason: finish}],
  }) + '\n\n';
  const delta = toolCall ? {
    role: 'assistant', tool_calls: [{index: 0, id: 'call-fictional-reset', type: 'function',
      function: {name: builderTool, arguments: JSON.stringify(dailyReset)}}],
  } : {role: 'assistant', content: syntheticReply};
  const first = chunk(delta, null);
  const end = chunk({}, toolCall ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n';
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode(first)); },
    pull(controller) {
      if (drop) controller.error(new TypeError('Fictional stream closed'));
      else {
        controller.enqueue(new TextEncoder().encode(end));
        controller.close();
      }
    },
  });
  return new Response(body, {headers: {'content-type': 'text/event-stream'}});
}

globalThis.fetch = async (resource, init) => {
  const url = resource instanceof Request ? resource.url : String(resource);
  if (checkingTrial && /^http:\/\/127\.0\.0\.1:\d+\//.test(url)) {
    // Only the disposable trial's server-side loopback bootstrap, followed
    // by requests bound to that origin, may bypass the provider interceptor.
    const local = new URL(url);
    if (!detachedOrigin && init?.redirect === 'manual' && /^\/bootstrap\/[\w-]{43}$/.test(local.pathname))
      detachedOrigin = local.origin;
    if (local.origin === detachedOrigin) return nativeFetch(resource, init);
  }
  if (url !== endpoint || phase === 'startup') {
    unmatched++;
    throw new TypeError('Blocked unmatched fixture request');
  }
  const request = new Request(resource, init);
  const body = await request.json();
  const atMs = Math.round(performance.now() - sentAt);
  // Collect protocol metadata only. In particular, never retain the header
  // values, any prompt/message body, model response text or tool arguments.
  calls.push({phase, atMs, method: request.method, contentType: request.headers.get('content-type'),
    keys: Object.keys(body).sort(), model: body.model, stream: body.stream === true,
    roles: (body.messages ?? []).map(({role}: {role:string}) => role),
    options: Object.fromEntries(Object.entries(body).filter(([key, value]) =>
      ['temperature','top_p','max_tokens','max_completion_tokens','frequency_penalty','presence_penalty','parallel_tool_calls','tool_choice'].includes(key) &&
      ['boolean','number','string'].includes(typeof value))),
    streamOptionKeys: Object.keys(body.stream_options ?? {}).sort(),
    tools: (body.tools ?? []).map(({type, function: fn}: any) => ({
      type, name: fn.name, fields: Object.keys(fn.parameters?.properties ?? {}).sort(),
      required: fn.parameters?.required ?? [], strict: fn.strict ?? null,
    })),
  });
  assert.equal(request.method, 'POST');
  assert.equal(body.model, model);
  if (scenario === 'http-400') return Response.json({
    error: {code: 'fixture_invalid_request', message: 'Fictional rejected request', type: 'invalid_request_error'},
  }, {status: 400});
  if (body.stream) {
    const callBuilder = scenario === 'build' && !body.messages.some(({role}: {role:string}) => role === 'tool');
    return streamResponse(scenario === 'stream-drop', callBuilder);
  }
  return Response.json({
    id: 'chatcmpl-fictional', object: 'chat.completion', created: 1, model,
    choices: [{index: 0, message: {role: 'assistant', content: syntheticReply}, finish_reason: 'stop'}],
    usage: {prompt_tokens: 5, completion_tokens: 5, total_tokens: 10},
  });
};

async function until<T>(read: () => T | undefined | Promise<T | undefined>, label: string) {
  const deadline = performance.now() + 45_000;
  do {
    const result = await read();
    if (result !== undefined) return result;
    await delay(40);
  } while (performance.now() < deadline);
  throw Error('Fixture timed out at ' + label);
}

const directory = mkdtempSync(join(tmpdir(), 'tori-provider-parity-'));
const readyFile = join(directory, 'ready.json');
const extensions = '/api/environment/extensions';
const connections = '/api/environment/connections';
const workspace = '/api/workspace';
let close = async () => {};
try {
  let ready: {origin: string; bootstrap: string};
  let qualification: Awaited<ReturnType<typeof import('../../scripts/preview-stage04-live-glm.mts')['openStage04LiveGlmPreview']>> | undefined;

  if (mode === 'one-shot') {
    const {openStage04LiveGlmPreview} = await import('../../scripts/preview-stage04-live-glm.mts');
    const consentLedger = new DatabaseSync(':memory:');
    close = async () => { try { await qualification?.close(); } finally { consentLedger.close(); } };
    qualification = await openStage04LiveGlmPreview(assets, {permitLedger: consentLedger, windowsWorkerDirectory: worker});
    ready = {origin: qualification.server.origin, bootstrap: qualification.server.bootstrapUrl};
  } else {
    // Evaluate the actual integrated CLI in this process, under the same
    // interceptor and Node environment. It still opens the native local server.
    const oldArgs = process.argv;
    const launcher = resolve('scripts/review-stage04-windows.mts');
    process.argv = [process.execPath, launcher, worker, readyFile];
    let launchError: unknown;
    const running = import(pathToFileURL(launcher).href).catch(error => { launchError = error; });
    close = async () => {
      if (existsSync(readyFile)) writeFileSync(readyFile + '.stop', '');
      await running;
      if (launchError) throw launchError;
    };
    try {
      ready = await until(() => {
        if (launchError) throw launchError;
        if (existsSync(readyFile)) return JSON.parse(readFileSync(readyFile, 'utf8'));
      }, 'integrated launcher');
    } finally {
      process.argv = oldArgs;
    }
  }
  assert.match(ready.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(new URL(ready.bootstrap).origin, ready.origin);
  const response = await nativeFetch(ready.bootstrap, {redirect: 'manual'});
  assert.equal(response.status, 303);
  const cookie = response.headers.getSetCookie()[0]!.split(';')[0]!;
  const headers = {cookie, origin: ready.origin, 'content-type': 'application/json'};

  async function local(path: string, body?: object, expectedStatus = 200) {
    const response = await nativeFetch(ready.origin + path, body
      ? {method: 'POST', headers, body: JSON.stringify(body)}
      : {headers});
    assert.equal(response.status, expectedStatus, 'Local ' + (body ? 'POST ' : 'GET ') + path);
    return response.json();
  }

  if (qualification) {
    const {revision} = await local(extensions);
    const {candidate} = await local(extensions, {kind: 'prepare', action: 'enable', extensionId: 'tori.builder', expectedRevision: revision});
    await local(extensions, {kind: 'approve', candidateId: candidate.id, expectedRevision: (await local(extensions)).revision});
  }
  const initial = await local(connections);
  assert.deepEqual(initial.connections, []);
  assert.equal(initial.routes.length, 1);
  assert.equal(initial.routes[0].id, routeId);
  assert.deepEqual(initial.routes[0].models.map(({id}: {id:string}) => id), [model]);
  const {view: added} = await local(connections, {action: 'add', revision: initial.revision,
    label: 'Fictional parity connection', routeId, modelIds: [model], secret});
  const connectionId = added.connections[0].id;
  const {view: enabled} = await local(connections, {action: 'set-enabled', revision: added.revision, connectionId, enabled: true});
  const {view: selected} = await local(connections, {action: 'set-default', revision: enabled.revision,
    selection: {connectionId, modelId: model, modeId: initial.modes[0].id, tools: []}});
  assert.equal(selected.connections[0].enabled, true);
  assert.equal(selected.defaultSelection.modelId, model);
  assert.equal(calls.length, 0, 'Settings and selection must make no SDK requests');

  // The historical launcher has no Settings probe. Confirm this at its HTTP
  // port, then exercise its exact shared adapter probe with the same fixture.
  phase = 'connection-check';
  sentAt = performance.now();
  const probeIntent = {action: 'test', revision: selected.revision, connectionId, modelId: model};
  let check: string;
  if (qualification) {
    const denied = await local(connections, probeIntent, 503);
    assert.equal(denied.error, 'CONNECTION_SETTINGS_UNAVAILABLE');
    assert.equal(calls.length, 0);
    const {stage03DevelopmentProvider} = await import('../../src/host/stage03-development-provider.ts');
    check = await stage03DevelopmentProvider().probe(model, secret);
  } else {
    ({check} = await local(connections, probeIntent));
  }
  const probeMs = Math.round(performance.now() - sentAt);
  assert.equal(check, scenario === 'http-400' ? 'unavailable' : 'passed');

  const armed = qualification && await qualification.arm({
    receipt: 'fictional-parity-' + randomUUID(), expiresAt: Date.now() + 60_000,
  });
  const prompt = armed?.prompt ?? (scenario === 'build'
    ? 'Build a Daily Reset log with a date, what I reset and my next step. Let me try it first.'
    : 'Please write one fictional rehearsal note.');
  const projection = (await local(workspace)).nativeConversation.projection;
  assert.equal(projection.canSend, true);
  phase = 'chat';
  sentAt = performance.now();
  await local(workspace, {action: 'native-conversation', actionId: 'tori.conversation.send',
    release: projection.release, sessionId: projection.sessionId, projectionRevision: projection.revision,
    requestId: randomUUID(), text: prompt});
  let trialEvidence: object | undefined;
  if (scenario === 'build') {
    const pending = await until(async () => {
      const current = await local(workspace);
      if (current.builderPreparations?.length) return current;
      assert.ok(!current.run || current.run.phase === 'running', 'Builder must await the owner decision');
    }, 'explicit Builder preparation decision');
    assert.equal(pending.extensionReferences?.length ?? 0, 0, 'No candidate before owner decision');
    await local(workspace, {action: 'decide-builder-preparation', decision: 'approved',
      sessionId: projection.sessionId, turnId: pending.nativeConversation.projection.activeRunId,
      approvalId: pending.builderPreparations[0].approvalId});
  }
  const view = await until(async () => {
    const snapshot = await local(workspace);
    return snapshot.run && snapshot.run.phase !== 'running' ? snapshot : undefined;
  }, 'chat terminal projection');
  const chatMs = Math.round(performance.now() - sentAt);
  if (scenario === 'build') {
    const snapshot = await until(async () => {
      const current = await local(workspace);
      if (current.extensionReferences?.some(({label}: {label:string}) => label.includes(dailyReset.title))) return current;
    }, 'staged Daily Reset reference');
    const reference = snapshot.extensionReferences.find(({label}: {label:string}) => label.includes(dailyReset.title));
    const surface = snapshot.extensionSurfaces.find(({id}: {id:string}) => id === reference.surfaceId);
    assert.ok(surface);
    const {extensionSurfaceEndpoint} = await import('../../src/extensions/ui-contract.ts');
    const path = extensionSurfaceEndpoint(surface);
    const {review} = await local(path + '?candidate=' + encodeURIComponent(reference.artifactId));
    assert.equal(review.title, dailyReset.title);
    assert.equal(review.canTry, true);
    const action = (command: object) => local(path, {activation: surface.activation,
      command: {candidateId: review.candidateId, ...command}});
    checkingTrial = true;
    const trial = await action({kind: 'try-form'});
    assert.equal(trial.ok, true);
    const actions = Object.keys(trial.form.plan.actions);
    assert.equal(actions.length, 1);
    const resetDate = '2026-12-14';
    const entries = [
      {resetDate, reset: 'Cleared the fictional editing desk.', nextStep: 'Label the scene bins.'},
      {resetDate, reset: 'Sorted the fictional reference stills.', nextStep: 'Check the morning shot list.'},
    ];
    for (const input of entries) {
      const save = await action({kind: 'save-form', previewId: trial.previewId,
        actionId: actions[0], requestId: randomUUID(), input});
      assert.equal(save.ok, true);
    }
    const records = await action({kind: 'read-records', previewId: trial.previewId});
    assert.equal(records.ok, true);
    assert.equal(records.projection.rows.length, 2);
    assert.deepEqual(records.projection.summary, [
      {label: 'Distinct dates', value: '1'},
      {label: 'Next step', value: entries[1]!.nextStep},
    ]);
    await action({kind: 'close-form', previewId: trial.previewId});
    checkingTrial = false;
    assert.equal((await local(workspace)).nativeConversation.projection.release.selectionOccurrence,
      projection.release.selectionOccurrence, 'Try form cannot select the generated extension');
    trialEvidence = {candidateTitle: review.title, savedRows: 2, distinctDates: 1, latestNextStep: true};
  }
  const replyPreserved = view.messages.some(({role, text}: {role:string;text:string}) => role === 'assistant' && text === syntheticReply);
  const successful = scenario === 'success' || scenario === 'build';
  assert.equal(view.run.phase, successful ? 'completed' : 'failed');
  if (successful) assert.ok(replyPreserved);
  assert.equal(view.run.tools.length, scenario === 'build' ? 1 : 0);
  assert.equal(unmatched, 0);
  assert.deepEqual(calls.map(call => call.phase),
    scenario === 'build' ? ['connection-check', 'chat', 'chat'] : ['connection-check', 'chat']);
  assert.deepEqual(calls[0]!.keys, ['messages', 'model']);
  assert.deepEqual(calls[0]!.tools, []);
  assert.equal(calls[0]!.stream, false);
  assert.deepEqual(calls[1]!.keys, ['messages', 'model', 'stream', 'tool_choice', 'tools']);
  assert.deepEqual(calls[1]!.options, {tool_choice: 'auto'});
  assert.equal(calls[1]!.stream, true);
  const exposedNames = (calls[1]!.tools as {name:string}[]).map(tool => tool.name);
  assert.deepEqual(exposedNames, mode === 'integrated' ? [builderTool, sceneTool] : [builderTool]);
  const environment = Object.fromEntries([
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY',
    'NODE_EXTRA_CA_CERTS', 'NODE_OPTIONS',
  ].map(name => [name, Object.hasOwn(process.env, name)]));
  console.log(JSON.stringify({mode, scenario, nodeVersion: process.version, environment, routeId,
    model, selectedSyntheticCredential: true, checkPort: qualification ? 'direct-adapter' : 'settings',
    check, replyPreserved, chatPhase: view.run.phase,
    toolInvocations: view.run.tools.length, trialEvidence, probeMs, chatMs, calls}));
} finally {
  try { await close(); } finally { await rm(directory, {recursive: true, force: true}); }
}
