import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

// Safety invariant: each run accepts only the synthetic credential created below.
// All SDK fetch calls are intercepted before starting either production launcher.
const [mode, scenario, assets, worker, providerFlag, ...extra] = process.argv.slice(2);
assert.ok(extra.length === 0 && (providerFlag === undefined ||
  (mode === 'integrated' && ['--standard-zai','--owner-catalog'].includes(providerFlag))));
const ownerCatalog = providerFlag === '--owner-catalog';
const standardZai = ownerCatalog || providerFlag === '--standard-zai';
assert.ok(mode === 'one-shot' || mode === 'integrated');
assert.ok(scenario === 'success' || scenario === 'http-400' || scenario === 'stream-drop' || (mode === 'integrated' && ['build','lifecycle','browser-lifecycle','chat-access'].includes(scenario)));
assert.ok(scenario!=='chat-access'||ownerCatalog);
assert.ok(assets && worker && process.platform === 'win32');
const endpoint = standardZai ? 'https://api.z.ai/api/paas/v4/chat/completions' : 'https://api.z.ai/api/coding/paas/v4/chat/completions';
const routeId = standardZai ? 'mastra-api:zai' : 'mastra-api:zai-coding-plan';
const model = 'glm-5.3-flash';
const secret = 'fixture-only-no-real-credential';
const ordinaryProvider = {routeId: 'mastra-api:groq', model: 'llama-3.3-70b-versatile',
  endpoint: 'https://api.groq.com/openai/v1/chat/completions', secret: 'fictional-groq-parity-key',
  reply: 'Ordinary chat used the enabled Groq model.'};
const syntheticReply = 'A fictional rehearsal note.';
const chatEntry = {resetDate: '2026-12-14', reset: 'Reviewed a fictional blocking sketch.',
  nextStep: 'Confirm the doorway mark.'};
const buildsCandidate = ['build','lifecycle','browser-lifecycle'].includes(scenario);
const builderTool = 'tori_builder_prepare';
const sceneTool = 'tori_scene-review_card_offer';
const skillFlow = ownerCatalog && scenario === 'browser-lifecycle';
const skillName = 'tori-extension-builder';
const warmPrompt = 'Say hello after the fictional Builder review.';
const warmReply = 'Hello from the same conversation.';
const skillInstruction = 'Translate the request into the installed Builder tool';
const skillReference = 'Begin keys with a lowercase letter';
const skillCalls = [
  {name: 'search_skills', args: {query: 'workspace log Daily Reset'}},
  {name: 'load_skill', args: {skillName}},
  {name: 'skill_read', args: {skillName, path: 'workflow.md'}},
];
const dailyReset = {
  slug: 'daily-reset', title: 'Daily Reset', description: 'Track a fictional daily reset and the next step.',
  fields: [
    {name: 'resetDate', label: 'Reset date', codec: 'date', required: true, role: 'group-date'},
    {name: 'reset', label: 'What I reset', codec: 'text', required: true},
    {name: 'nextStep', label: 'Next step', codec: 'text', required: true, role: 'next-step'},
  ],
};
const malformedFieldName = 'fictional_should_not_reappear';
const malformedDailyReset = {...dailyReset, fields: dailyReset.fields.map((field, index) =>
  index === 0 ? {...field, name: malformedFieldName} : field)};
const nativeFetch = globalThis.fetch;
let phase = 'startup';
const detachedOrigins = new Set<string>();
let sentAt = 0;
const calls: Record<string, unknown>[] = [];
let unmatched = 0;

function builderFixtureWorkspace(root:string){
  const matches=readdirSync(root,{withFileTypes:true}).filter(entry=>entry.isDirectory()&&
    /^(tori-integrated-review-|tori-guarded-tree-)/.test(entry.name)&&
    existsSync(join(root,entry.name,'stage04-worker.sqlite')));
  assert.equal(matches.length,1,'Expected one Builder workspace inside the disposable fixture');
  return join(root,matches[0]!.name);
}

function streamResponse(drop: boolean, toolCall?: {name:string;args:object}, replyModel=model, reply=syntheticReply) {
  const chunk = (delta: object, finish: string | null) => 'data: ' + JSON.stringify({
    id: 'chatcmpl-fictional', object: 'chat.completion.chunk', created: 1, model: replyModel,
    choices: [{index: 0, delta, finish_reason: finish}],
  }) + '\n\n';
  const delta = toolCall ? {
    role: 'assistant', tool_calls: [{index: 0, id: 'call-fixture-' + randomUUID(), type: 'function',
      function: {name: toolCall.name, arguments: JSON.stringify(toolCall.args)}}],
  } : {role: 'assistant', content: reply};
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
  if (buildsCandidate && phase === 'chat' && /^http:\/\/127\.0\.0\.1:\d+\//.test(url)) {
    // Only the disposable trial's server-side loopback bootstrap, followed
    // by requests bound to that origin, may bypass the provider interceptor.
    const local = new URL(url);
    if (init?.redirect === 'manual' && /^\/bootstrap\/[\w-]{43}$/.test(local.pathname))
      detachedOrigins.add(local.origin);
    if (detachedOrigins.has(local.origin)) return nativeFetch(resource, init);
  }
  if (ownerCatalog && phase === 'ordinary-chat' && url === ordinaryProvider.endpoint) {
    const request = new Request(resource, init);
    assert.ok(request.headers.get('authorization') === 'Bearer ' + ordinaryProvider.secret, 'Expected the synthetic ordinary provider credential');
    const body = await request.json();
    assert.equal(request.method, 'POST');
    assert.equal(body.model, ordinaryProvider.model);
    assert.equal(body.stream, true);
    assert.equal(body.tools?.length ?? 0, 0, 'Ordinary chat must not expose the unsupported Builder or Scene Review tools');
    calls.push({phase, model: body.model, stream: true, tools: []});
    return streamResponse(false, undefined, ordinaryProvider.model, ordinaryProvider.reply);
  }
  if (url !== endpoint || phase === 'startup' || phase === 'ordinary-chat') {
    unmatched++;
    throw new TypeError('Blocked unmatched fixture request');
  }
  const request = new Request(resource, init);
  assert.ok(request.headers.get('authorization') === 'Bearer ' + secret, 'Expected the synthetic provider credential');
  const body = await request.json();
  const atMs = Math.round(performance.now() - sentAt);
  // Collect protocol metadata only. In particular, never retain the header
  // values, any prompt/message body, model response text or tool arguments.
  const recordTool = body.tools?.find(({function: fn}: any) => /^tori_daily-reset-[a-f0-9]{32}_save$/.test(fn.name));
  const latestUser = body.messages.findLastIndex((m: any) => m.role === 'user');
  const isWarm = skillFlow && JSON.stringify(body.messages[latestUser]?.content).includes(warmPrompt);
  const callPhase = isWarm ? 'warm-chat' : scenario === 'browser-lifecycle' && recordTool ? 'record-chat' : phase;
  calls.push({phase: callPhase, atMs, method: request.method, contentType: request.headers.get('content-type'),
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
    if (skillFlow && callPhase === 'warm-chat') {
      const payload = JSON.stringify(body.messages);
      assert.ok(payload.includes(syntheticReply), 'The warm turn must retain the earlier assistant reply');
      assert.ok(!payload.includes(skillInstruction) && !payload.includes(skillReference), 'Disabled guidance must not leak into the warm turn');
      const toolNames = (body.tools ?? []).map(({function: fn}: any) => fn.name);
      assert.ok(!toolNames.includes(builderTool) && skillCalls.every(tool=>!toolNames.includes(tool.name)));
      return streamResponse(false, undefined, model, warmReply);
    }
    if (skillFlow && callPhase === 'chat') {
      const results = body.messages.slice(latestUser + 1).filter((message: any) => message.role === 'tool');
      const systemPrompt = JSON.stringify(body.messages.filter((message: any) => message.role === 'system'));
      assert.equal(systemPrompt.includes(skillInstruction), results.length >= 2);
      assert.equal(systemPrompt.includes(skillReference), results.length >= 3);
      if (results.length === 1) assert.ok(JSON.stringify(results[0].content).includes(skillName));
      if (results.length === 2) assert.match(JSON.stringify(results[1].content), /Loaded approved skill revision sha256:[0-9a-f]{64}/);
      const builderSchema = body.tools.find(({function: fn}: any) => fn.name === builderTool)?.function.parameters;
      assert.equal(builderSchema.properties.fields.items.properties.name.pattern, '^[a-z][a-zA-Z0-9]*$');
      if (results.length === skillCalls.length + 1) {
        const feedback = JSON.stringify(results.at(-1).content);
        assert.match(feedback, /VICT_TOOL_INPUT_INVALID/);
        assert.match(feedback, /practiceDate/);
        assert.ok(!feedback.includes(malformedFieldName));
        const workspace = builderFixtureWorkspace(directory);
        const broker = new DatabaseSync(join(workspace, 'stage04-worker.sqlite'), {readOnly: true});
        const staging = new DatabaseSync(join(workspace, 'stage04-staging.sqlite'), {readOnly: true});
        try {
          assert.equal(broker.prepare("SELECT count(*) AS count FROM tori_worker_commit_v1 WHERE kind='candidate.prepare'").get()?.count, 0);
          assert.equal(staging.prepare('SELECT count(*) AS count FROM tori_build_staging_v1').get()?.count, 0);
        } finally {staging.close(); broker.close();}
      }
      const proposals = [{name: builderTool, args: malformedDailyReset}, {name: builderTool, args: dailyReset}];
      const next = [...skillCalls,...proposals][results.length];
      if (next) assert.ok(body.tools.some(({function: fn}: any)=>fn.name===next.name));
      return streamResponse(false, next);
    }
    const call = body.messages.at(-1)?.role === 'user' && buildsCandidate
      ? callPhase === 'record-chat'
        ? {name: recordTool?.function.name, args: chatEntry}
        : {name: builderTool, args: dailyReset}
      : undefined;
    if (call) assert.ok(call.name, 'Expected the installed declared chat action');
    return streamResponse(scenario === 'stream-drop', call);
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
const tempEnvironment = {TEMP: process.env.TEMP, TMP: process.env.TMP};
process.env.TEMP = directory;
process.env.TMP = directory;
const extensions = '/api/environment/extensions';
const connections = '/api/environment/connections';
const workspace = '/api/workspace';
let close = async () => {};
try {
  if (standardZai) {
    const {openStage02Coordinator} = await import('../../src/host/stage02-preview.ts');
    const input = {directory, vaultKey: new Uint8Array(32)};
    if (ownerCatalog) {
      await assert.rejects(openStage02Coordinator({...input, integratedOwnerCatalog: true}),
        /TORI_STAGE04_OWNER_CATALOG_REVIEW_REQUIRED/);
    } else {
      await assert.rejects(openStage02Coordinator({...input, isolatedDevelopmentGlm: 'standard-zai'}),
        /TORI_STAGE04_STANDARD_ZAI_REVIEW_REQUIRED/);
    }
    assert.equal(calls.length, 0, 'The review directory binding is required before provider setup');
  }
  let ready: {origin: string; bootstrap: string; verificationBootstrap?: string};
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
    const launcher = resolve(ownerCatalog ? 'scripts/launch-tori-windows.mts' : 'scripts/review-stage04-windows.mts');
    process.argv = [process.execPath, launcher, worker, readyFile, ...(standardZai && !ownerCatalog ? [providerFlag!] : [])];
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
      ? {method: 'POST', redirect: 'error', headers, body: JSON.stringify(body)}
      : {redirect: 'error', headers});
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
  if (ownerCatalog) {
    const routes = initial.routes.map((r: any) => ({
      id: r.id, label: r.label ?? null, authorization: r.authorization ?? 'api-key',
      customEndpoint: !!r.customEndpoint, probesWithModel: !!r.probesWithModel,
      models: r.models.map((m: any) => ({id: m.id, thinking: m.thinking ?? null})),
    }));
    assert.equal(initial.canSignIn, true);
    assert.equal(routes.length, 317);
    // Exact normalized Settings projection captured from the accepted owner-local launcher.
    assert.equal(createHash('sha256').update(JSON.stringify(routes)).digest('hex'),
      '1622b360fad8baa96bb9797e6aaccc95f20cb4793838807f6c0fd1df428a1e25');
    for (const [unavailableRoute, modelId] of [['mastra-api:fictional-absent',model], ['chatgpt-plan',model], [routeId,'fictional-unavailable-model']]) {
      const rejected = await local(connections, {action: 'add', revision: initial.revision,
        label: 'Fictional unavailable choice', routeId: unavailableRoute, modelIds: [modelId], secret}, 400);
      assert.equal(rejected.error, 'INVALID_SETTINGS');
    }
    assert.deepEqual((await local(connections)).connections, []);
  } else {
    assert.equal(initial.routes.length, 1);
    assert.equal(initial.routes[0].id, routeId);
    assert.deepEqual(initial.routes[0].models.map(({id}: {id:string}) => id), [model]);
    if (standardZai) {
      const rejected = await local(connections, {action: 'add', revision: initial.revision,
        label: 'Fictional unselected route', routeId: 'mastra-api:zai-coding-plan', modelIds: [model], secret}, 400);
      assert.equal(rejected.error, 'INVALID_SETTINGS');
      assert.deepEqual((await local(connections)).connections, []);
    }
  }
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

  if (ownerCatalog) {
    const {view: other} = await local(connections, {action: 'add', revision: selected.revision,
      label: 'Fictional Groq connection', routeId: ordinaryProvider.routeId, modelIds: [ordinaryProvider.model], secret: ordinaryProvider.secret});
    const ordinaryId = other.connections.find((connection: any) => connection.routeId === ordinaryProvider.routeId).id;
    const select = (connectionId: string, modelId: string) => ({connectionId, modelId, modeId: initial.modes[0].id, tools: []});
    const disabled = await local(connections, {action: 'set-default', revision: other.revision,
      selection: select(ordinaryId, ordinaryProvider.model)}, 409);
    assert.equal(disabled.error, 'SELECTION_UNAVAILABLE');
    const {view: ordinaryEnabled} = await local(connections, {action: 'set-enabled', revision: other.revision, connectionId: ordinaryId, enabled: true});
    const {view: ordinarySelected} = await local(connections, {action: 'set-default', revision: ordinaryEnabled.revision,
      selection: select(ordinaryId, ordinaryProvider.model)});
    assert.equal(ordinarySelected.defaultSelection.modelId, ordinaryProvider.model);
    const p = (await local(workspace)).nativeConversation.projection;
    assert.equal(p.canSend, true);
    phase = 'ordinary-chat';
    await local(workspace, {action: 'native-conversation', actionId: 'tori.conversation.send', release: p.release,
      sessionId: p.sessionId, projectionRevision: p.revision, requestId: randomUUID(), text: 'Send an ordinary reply for the Groq fixture.'});
    const settled = await until(async () => {
      const view = await local(workspace);
      if (view.run?.phase && view.run.phase !== 'running') return view;
    }, 'ordinary catalog provider');
    assert.equal(settled.run.phase, 'completed');
    assert.ok(settled.messages.some(({role,text}: any) => role === 'assistant' && text === ordinaryProvider.reply));
    assert.equal(settled.run.tools.length, 0);
    await local(connections, {action: 'set-default', revision: ordinarySelected.revision, selection: select(connectionId,model)});
  }

  if (scenario === 'chat-access') {
    const chromium=process.env.TORI_BUILDER_PROOF_CHROMIUM;
    assert.ok(chromium&&ready.verificationBootstrap);
    const settingsBrowser=spawn('python',['test/host/stage04-chat-access.py'],{stdio:['pipe','inherit','inherit']});
    settingsBrowser.stdin.end(JSON.stringify({bootstrap:ready.verificationBootstrap,chromium}));
    await new Promise<void>((resolve,reject)=>{
      settingsBrowser.once('error',reject);
      settingsBrowser.once('exit',code=>code===0?resolve():reject(Error('Tools and Skills browser walkthrough failed')));
    });
    const accessPath='/api/environment/chat-access';
    const view=await local(accessPath);
    const reviewer='tori.reviewer';
    const builder='tori.builder.prepare';
    const skill='tori.builder.guidance';
    const selectedItem=(state:any,kind:'tool'|'skill',id:string,agentId='tori')=>
      state[kind==='tool'?'tools':'skills'][agentId].find((item:any)=>item.id===id);
    const change=(kind:'tool'|'skill',id:string,enabled:boolean,revision:number,agentId='tori',status=200)=>
      local(accessPath,{kind,id,agentId,revision,enabled},status);
    assert.equal(selectedItem(view,'tool',builder)?.approval,true);
    assert.equal(selectedItem(view,'tool',builder,reviewer)?.assigned,false);
    assert.equal(selectedItem(view,'skill',skill,reviewer)?.assigned,false);
    assert.equal(selectedItem(view,'tool',builder)?.origin,'Extension Builder');
    assert.equal(selectedItem(view,'skill',skill)?.origin,'Extension Builder');
    await change('tool','tori.fixture.undeclared',true,view.revision,'tori',404);
    await change('skill','tori.fixture.undeclared',true,view.revision,'tori',404);
    await change('tool',builder,true,view.revision,reviewer,404);
    await change('skill',skill,true,view.revision,reviewer,404);
    assert.equal((await local(accessPath)).revision,view.revision);

    phase='chat';
    const userPrompt='Give a fictional note about camera blocking.';
    async function replyTools(){
      const before=await local(workspace);
      const p=before.nativeConversation.projection;
      const count=before.messages.filter(({role}: {role:string})=>role==='assistant').length;
      const start=calls.length;
      await local(workspace,{action:'native-conversation',actionId:'tori.conversation.send',
        release:p.release,sessionId:p.sessionId,projectionRevision:p.revision,requestId:randomUUID(),text:userPrompt});
      const settled=await until(async()=>{
        const current=await local(workspace);
        if(current.run?.phase==='completed'&&current.messages.filter(({role}: {role:string})=>role==='assistant').length>count)
          return current;
      },'assigned tool and skill ordinary reply');
      assert.ok(settled.messages.some(({role,text}:any)=>role==='assistant'&&text===syntheticReply));
      assert.equal(settled.run.tools.length,0);
      assert.equal(calls.length,start+1);
      return {view:settled,names:(calls[start]!.tools as {name:string}[]).map(item=>item.name)};
    }
    const initialAccess=(await replyTools()).names;
    assert.deepEqual(initialAccess,[builderTool,sceneTool,'search_skills','load_skill']);
    const skillOff=await change('skill',skill,false,view.revision);
    assert.equal(selectedItem(skillOff,'skill',skill)?.assigned,false);
    assert.equal(selectedItem(skillOff,'tool',builder)?.assigned,true);
    await change('tool',builder,false,view.revision,'tori',409);
    const toolsOnly=(await replyTools()).names;
    assert.deepEqual(toolsOnly,[builderTool,sceneTool]);
    const toolOff=await change('tool',builder,false,skillOff.revision);
    const sceneOff=await change('tool','tori.scene-review.card.offer',false,toolOff.revision);
    const skillOn=await change('skill',skill,true,sceneOff.revision);
    assert.equal(selectedItem(skillOn,'tool',builder)?.assigned,false);
    const skillsOnly=(await replyTools()).names;
    assert.deepEqual(skillsOnly,['search_skills','load_skill']);
    const switched=await local(workspace,{action:'select-agent',id:reviewer,sessionId:(await local(workspace)).sessionId,
      responderRevision:(await local(workspace)).responderRevision});
    assert.equal(switched.agentId,reviewer);
    const reviewerReply=await replyTools();
    assert.deepEqual(reviewerReply.names,[]);
    assert.equal(reviewerReply.view.messages.filter(({role}:any)=>role==='assistant').length>=4,true);
    assert.equal(reviewerReply.view.builderPreparations?.length??0,0);
    assert.equal(unmatched,0);
    console.log(JSON.stringify({scenario,initialAccess,toolsOnly,skillsOnly,reviewer:reviewerReply.names,historyRetained:true}));
  } else if (scenario === 'browser-lifecycle') {
    const chromium = process.env.TORI_BUILDER_PROOF_CHROMIUM;
    assert.ok(chromium && ready.verificationBootstrap);
    assert.equal(new URL(ready.verificationBootstrap).origin, ready.origin);
    phase = 'chat';
    sentAt = performance.now();
    const browser = spawn('python', ['test/host/stage04-integrated-lifecycle.py'], {stdio: ['pipe','inherit','inherit']});
    browser.stdin.end(JSON.stringify({bootstrap: ready.verificationBootstrap, chromium,
      ...(ownerCatalog?{providerLabels:initial.routes.filter((r:any)=>r.authorization!=='sign-in').map((r:any)=>r.label??r.id)}:{}),
      ...(skillFlow?{warmPrompt,warmReply}:{})}));
    await new Promise<void>((resolve, reject) => {
      browser.once('error', reject);
      browser.once('exit', code => code === 0 ? resolve() : reject(Error('Integrated browser lifecycle failed')));
    });
    assert.deepEqual(calls.map(call => call.phase), ['connection-check',...(ownerCatalog?['ordinary-chat']:[]),
      ...(skillFlow?[...skillCalls.map(()=> 'chat'),'chat']:[]),'chat','chat','record-chat','record-chat',...(skillFlow?['warm-chat']:[])]);
    assert.equal(unmatched, 0);
  } else {
    const armed = qualification && await qualification.arm({
      receipt: 'fictional-parity-' + randomUUID(), expiresAt: Date.now() + 60_000,
    });
    const prompt = armed?.prompt ?? (buildsCandidate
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
    if (buildsCandidate) {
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
    if (buildsCandidate) {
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
      assert.equal((await local(workspace)).nativeConversation.projection.release.selectionOccurrence,
        projection.release.selectionOccurrence, 'Try form cannot select the generated extension');
      trialEvidence = {candidateTitle: review.title, savedRows: 2, distinctDates: 1, latestNextStep: true};
      if (scenario === 'lifecycle') {
        const ownerReview = '/api/environment/extension-review';
        assert.ok(review.reviewId, 'Builder offers an exact Settings review');
        const before = await local(ownerReview + '?id=' + review.reviewId);
        assert.equal(before.review.id, review.reviewId);
        assert.equal(before.review.candidateId, review.candidateId);
        assert.equal(before.review.occurrence, surface.activation.selectionOccurrence);
        const baseRelease = surface.activation.releaseVersion;
        const installedSurface = async () => (await local(workspace)).extensionSurfaces
          .find(({title}: {title:string}) => title === dailyReset.title);
        assert.equal(await installedSurface(), undefined);
        const accepted = await local(ownerReview, {id: before.review.id, hash: before.review.hash});
        assert.equal(accepted.status, 'ready');
        assert.equal(accepted.occurrence, before.review.occurrence + 1);
        const published = await installedSurface();
        assert.ok(published);
        assert.equal(published.activation.releaseVersion, accepted.release);
        const installedPath = extensionSurfaceEndpoint(published);
        const empty = await local(installedPath);
        assert.deepEqual(empty.projection.rows, [], 'Trial records cannot cross into the installed workspace');
        const input = {resetDate, reset: 'Checked the fictional slate.', nextStep: 'Recheck the slate marks.'};
        const saved = await local(installedPath, {activation: published.activation,
          command: {actionId: actions[0], requestId: randomUUID(), input}});
        assert.equal(saved.ok, true);
        const reopened = await local(installedPath);
        assert.equal(reopened.projection.rows.length, 1);
        assert.deepEqual(reopened.projection.rows[0].fields, input);
        const recordProjection = (await local(workspace)).nativeConversation.projection;
        phase = 'record-chat';
        await local(workspace, {action: 'native-conversation', actionId: 'tori.conversation.send',
          release: recordProjection.release, sessionId: recordProjection.sessionId, projectionRevision: recordProjection.revision,
          requestId: randomUUID(), text: 'Record the fictional blocking sketch in Daily Reset.'});
        const pendingEntry = await until(async () => {
          const current = await local(workspace);
          if (current.builderPreparations?.length) return current;
          assert.ok(!current.run || current.run.phase === 'running', 'Chat write must await its own owner decision');
        }, 'explicit record decision');
        assert.equal(pendingEntry.builderPreparations[0].recordTitle, dailyReset.title);
        assert.equal((await local(installedPath)).projection.rows.length, 1);
        await local(workspace, {action: 'decide-builder-preparation', decision: 'approved',
          sessionId: recordProjection.sessionId, turnId: pendingEntry.nativeConversation.projection.activeRunId,
          approvalId: pendingEntry.builderPreparations[0].approvalId});
        await until(async () => {
          const current = await local(workspace);
          if (current.run?.phase === 'completed') return current;
        }, 'chat record saved');
        assert.equal((await local(installedPath)).projection.rows.length, 2);
        const change = async (kind: string) => local(extensions, {kind,
          extensionId: published.activation.extensionId, expectedRevision: (await local(extensions)).revision});
        await change('disable');
        assert.equal(await installedSurface(), undefined);
        await change('reenable');
        const restored = await installedSurface();
        assert.notEqual(restored.activation.epoch, published.activation.epoch);
        assert.equal((await local(extensionSurfaceEndpoint(restored))).projection.rows.length, 2);
        assert.equal((await local(ownerReview)).canPrepareRollback, true);
        const {review: rollback} = await local(ownerReview, {kind: 'prepare-rollback'});
        assert.equal(rollback.targetRelease, baseRelease);
        assert.equal(rollback.occurrence, accepted.occurrence);
        assert.ok(await installedSurface(), 'Preparing rollback must preserve the serving extension');
        const rolledBack = await local(ownerReview, {id: rollback.id, hash: rollback.hash});
        assert.equal(rolledBack.status, 'ready');
        assert.equal(rolledBack.release, baseRelease);
        assert.equal(rolledBack.occurrence, accepted.occurrence + 1);
        assert.equal(await installedSurface(), undefined);
        assert.equal((await local(ownerReview)).canPrepareRollback, undefined);
        const historical = await local(ownerReview, {id: before.review.id, hash: before.review.hash});
        assert.equal(historical.status, 'historical');
        assert.equal(await installedSurface(), undefined);
        const broker = new DatabaseSync(join(builderFixtureWorkspace(directory), 'stage04-worker.sqlite'), {readOnly: true});
        try {
          const retained = broker.prepare("SELECT count(*) AS count FROM tori_worker_commit_v1 WHERE kind='artifact.append'").get();
          assert.equal(retained?.count, 2, 'Rollback preserves the two records in this disposable workspace');
        } finally { broker.close(); }
        trialEvidence = {...trialEvidence, installedEmpty: true, formAndChatRecords: true,
          disableReenable: true, rollback: true, retainedRecords: 2, before: before.review.occurrence,
          installed: accepted.occurrence, restored: rolledBack.occurrence};
      }
    }
    const replyPreserved = view.messages.some(({role, text}: {role:string;text:string}) => role === 'assistant' && text === syntheticReply);
    const successful = scenario === 'success' || buildsCandidate;
    assert.equal(view.run.phase, successful ? 'completed' : 'failed');
    if (successful) assert.ok(replyPreserved);
    assert.equal(view.run.tools.length, buildsCandidate ? 1 : 0);
    assert.equal(unmatched, 0);
    const expectedPhases = ['connection-check',...(ownerCatalog?['ordinary-chat']:[]),'chat'];
    if (buildsCandidate) expectedPhases.push('chat');
    if (scenario === 'lifecycle') expectedPhases.push('record-chat','record-chat');
    assert.deepEqual(calls.map(call => call.phase), expectedPhases);
    assert.deepEqual(calls[0]!.keys, ['messages', 'model']);
    assert.deepEqual(calls[0]!.tools, []);
    assert.equal(calls[0]!.stream, false);
    const chatCall = calls[ownerCatalog?2:1]!;
    assert.deepEqual(chatCall.keys, ['messages', 'model', 'stream', 'tool_choice', 'tools']);
    assert.deepEqual(chatCall.options, {tool_choice: 'auto'});
    assert.equal(chatCall.stream, true);
    const exposedNames = (chatCall.tools as {name:string}[]).map(tool => tool.name);
    assert.deepEqual(exposedNames, mode === 'integrated'
      ? [builderTool, sceneTool, ...(ownerCatalog?['search_skills','load_skill']:[])] : [builderTool]);
    const environment = Object.fromEntries([
      'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY',
      'NODE_EXTRA_CA_CERTS', 'NODE_OPTIONS',
    ].map(name => [name, Object.hasOwn(process.env, name)]));
    console.log(JSON.stringify({mode, scenario, nodeVersion: process.version, environment, routeId,
      model, selectedSyntheticCredential: true, checkPort: qualification ? 'direct-adapter' : 'settings',
      check, replyPreserved, chatPhase: view.run.phase,
      toolInvocations: view.run.tools.length, trialEvidence, probeMs, chatMs, calls}));
  }
} finally {
  try { await close(); } finally {
    for (const [name,value] of Object.entries(tempEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(directory, {recursive: true, force: true, maxRetries: 8, retryDelay: 75});
  }
}
