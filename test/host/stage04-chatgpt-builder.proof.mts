import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, realpathSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createWindowsToriReview} from '../../scripts/review-stage04-windows.mts';
import {startDisposableBranchTreeReview} from '../../src/host/dedicated-branch-tree-launcher.ts';
import {stage04ChatGptPlan} from '../../src/host/qualified-plan-summary.ts';
import {createChatGptPlanProvider} from '../../src/host/chatgpt-plan-provider.ts';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {readWindowsWorkerPolicy} from '../../src/stage04/worker/windows-helper/policy.mjs';

const [assets, worker, scenario, ...extra] = process.argv.slice(2);
const chromium = process.env.TORI_BUILDER_PROOF_CHROMIUM;
const unsupportedModel = scenario === '--unsupported-model' ? 'gpt-6.1-sol' : undefined;
const disconnectDuringBuild = scenario === '--disconnect-during-build';
const invalidBuilderInput = scenario === '--invalid-builder-input';
const unknownAction = scenario === '--unknown-action';
let disconnectFixture: (()=>Promise<void>)|undefined;
assert.ok(process.platform === 'win32' && assets && worker && chromium && existsSync(chromium) && !extra.length &&
  (scenario === undefined || unsupportedModel || disconnectDuringBuild || invalidBuilderInput || unknownAction),
  'Pass <browser-build> <Windows worker> [--unsupported-model|--disconnect-during-build|--invalid-builder-input|--unknown-action] and TORI_BUILDER_PROOF_CHROMIUM on Windows.');

const model = stage04ChatGptPlan.modelId;
const route = stage04ChatGptPlan.routeId;
const syntheticGrant = 'fixture-only-chatgpt-builder-token';
const endpoint = 'https://api.openai.com/v1/responses';
const buildPrompt = 'Build a Film Practice Log for my fictional rehearsal, with a date, what I practiced, what worked and why, a next experiment, and an optional HTTPS source link. Show me a preview first.';
const buildReply = 'The fictional Film Practice Log is ready to preview.';
const rejectedReply = 'The fictional Builder inputs were rejected.';
const ordinaryPrompt = 'Say one short line about the fictional lantern.';
const followUpPrompt = 'Say one short line about the fictional lantern in the same conversation.';
const followUpReply = 'The lantern stays by the fictional doorway.';
const skillName = 'tori-extension-builder';
const skillInstructions = 'Translate the request into the installed Builder tool';
const skillReference = 'Begin keys with a lowercase letter';
const summaryText = 'Fictional approved summary before the tool call.';
const opaqueCanary = 'fixture-private-encrypted-continuation-01';
const filmPractice = {
  slug: 'film-practice-log', title: 'Film Practice Log', description: 'Track fictional film practice and the next experiment.',
  fields: [
    {name: 'practiceDate', label: 'Practice date', codec: 'date', required: true, role: 'group-date'},
    {name: 'practice', label: 'What I practiced', codec: 'text', required: true},
    {name: 'why', label: 'What worked and why', codec: 'text', required: true},
    {name: 'nextExperiment', label: 'Next experiment', codec: 'text', required: true, role: 'next-step'},
    {name: 'sourceLink', label: 'Source link', codec: 'https', required: false},
  ],
};
// The live Responses turn represented three omitted optional field roles as null.
const filmPracticeOnWire={...filmPractice,fields:filmPractice.fields.map(field=>({role:null,...field}))};
const invalidRequired={...filmPracticeOnWire,fields:filmPracticeOnWire.fields.map((field,index)=>
  index===1?{...field,required:null}:field)};
const invalidRole={...filmPracticeOnWire,fields:filmPracticeOnWire.fields.map((field,index)=>
  index===1?{...field,role:'unregistered-role'}:field)};
const steps = [
  {name: 'search_skills', args: {query: 'workspace log Film Practice Log'}},
  {name: 'load_skill', args: {skillName}},
  {name: 'skill_read', args: {skillName, path: 'workflow.md'}},
  ...(invalidBuilderInput
    ? [invalidRequired,invalidRole].map(args=>({name:'tori_builder_prepare',args}))
    : [{name:'tori_builder_prepare',args:filmPracticeOnWire}]),
];
const pin = (index: number) => ({id: 'fc_fixture_' + index, call_id: 'call_fixture_' + index});
const fetchLocal = globalThis.fetch;
const successfulLocalBoots = new Set<string>();
const detachedRead = /^\/api\/extensions\/surfaces\/(tori\.film-practice-log-[a-f0-9]{32})\/\1\.workspace\/[1-9]\d*\/[1-9]\d*$/u;
const requests: {turn: 'build' | 'follow-up' | 'ordinary'; priorToolResults: number; continuedOpaque: boolean}[] = [];
let accountCatalogReads = 0;
let wireFailure: string | undefined;
let skillRevision: string | undefined;

function providerFrames(index: number, call?: {name:string;args:object}, reply?: string) {
  const output: object[] = [];
  const response = {id: 'resp_fixture_' + index, model: unsupportedModel ?? model, created_at: 1};
  const frames: object[] = [{type: 'response.created', response}];
  if (index === 0 && !unsupportedModel) {
    const item_id = 'rs_fixture_0';
    const reasoning = {type: 'reasoning', id: item_id, encrypted_content: opaqueCanary};
    const part = {type: 'summary_text', text: ''};
    const at = {item_id, output_index: 0, summary_index: 0};
    frames.push({type: 'response.output_item.added', output_index: 0, item: reasoning},
      {type: 'response.reasoning_summary_part.added', ...at, sequence_number: 1, part},
      {type: 'response.reasoning_summary_text.delta', ...at, sequence_number: 2, delta: summaryText},
      {type: 'response.reasoning_summary_part.done', ...at, sequence_number: 3, part},
      {type: 'response.output_item.done', output_index: 0, item: reasoning});
    output.push(reasoning);
  }
  const output_index = output.length;
  if (call) {
    const item = {type: 'function_call', ...pin(index), name: call.name, namespace: 'vict'};
    const args = JSON.stringify(call.args);
    const at = {item_id: item.id, output_index};
    const done = {...item, status: 'completed', arguments: args};
    frames.push({type: 'response.output_item.added', output_index, item: {...item, status: 'in_progress', arguments: ''}},
      {type: 'response.function_call_arguments.delta', ...at, delta: args.slice(0, -1)},
      {type: 'response.function_call_arguments.delta', ...at, delta: args.slice(-1)},
      {type: 'response.function_call_arguments.done', ...at, arguments: args},
      {type: 'response.output_item.done', output_index, item: done});
    output.push(done);
  } else {
    const message = {type: 'message', id: 'msg_fixture_' + index, role: 'assistant', phase: 'final_answer'};
    const done = {...message, status: 'completed', content: [{type: 'output_text', text: reply, annotations: []}]};
    frames.push({type: 'response.output_item.added', output_index, item: {...message, status: 'in_progress', content: []}},
      {type: 'response.output_text.delta', item_id: message.id, output_index, content_index: 0, delta: reply},
      {type: 'response.output_item.done', output_index, item: done});
    output.push(done);
  }
  frames.push({type: 'response.completed', response: {...response, status: 'completed', output,
    usage: {input_tokens: 3, output_tokens: 4, output_tokens_details: {reasoning_tokens: 1}}}});
  return new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join(''),
    {headers: {'content-type': 'text/event-stream'}});
}

type WireItem = {type?: string; role?: string; id?: string; call_id?: string; namespace?: string;
  name?: string; arguments?: string; output?: unknown; encrypted_content?: string; content?: unknown};
type WireTool = {type?: string; name?: string; strict?:boolean; tools?: WireTool[];
  parameters?: {properties:{fields:{items:{required:string[]; 'x-optional':string[]; properties:{
    name:{description:string};role:{anyOf:readonly unknown[]};required:{type:string};
  }}}}}};
async function runProvider(request: Request) {
  assert.ok(request.url === endpoint && request.method === 'POST', 'Blocked any nonfixture provider endpoint');
  assert.ok(request.headers.get('authorization') === 'Bearer ' + syntheticGrant, 'Expected the synthetic plan grant');
  const body = await request.json() as {model: string; store: boolean; stream: boolean; previous_response_id?: string;
    reasoning?: {summary: string}; input: WireItem[]; tools?: WireTool[]};
  assert.equal(body.model, unsupportedModel ?? model);
  assert.equal(body.store, false);
  assert.equal(body.stream, true);
  assert.equal(body.previous_response_id, undefined);
  assert.ok(Array.isArray(body.input), 'Expected public Responses input array');
  if (unsupportedModel) {
    assert.equal(requests.length, 0, 'Builder dispatch must not follow the ordinary turn');
    assert.equal(body.reasoning?.summary, undefined);
    assert.equal(body.tools?.length ?? 0, 0);
    assert.ok(JSON.stringify(body.input.findLast(item => item.role === 'user')).includes(ordinaryPrompt));
    assert.ok(!JSON.stringify(body.input).includes(skillInstructions));
    requests.push({turn: 'ordinary', priorToolResults: 0, continuedOpaque: false});
    return providerFrames(0, undefined, followUpReply);
  }
  assert.equal(body.reasoning?.summary, 'auto');

  const stepIndex = requests.length;
  assert.ok(!disconnectDuringBuild || stepIndex===0, 'A disabled connection attempted a continuation');
  const isFollowUp = stepIndex === steps.length + 1;
  assert.ok(stepIndex <= steps.length + 1, 'Unexpected additional model request');
  const input = JSON.stringify(body.input);
  const lastUser = body.input.findLast(item => item.role === 'user');
  assert.ok(JSON.stringify(lastUser).includes(isFollowUp ? followUpPrompt : buildPrompt), 'Unexpected fixture turn');
  assert.ok(!input.includes(summaryText), 'Provider summary text must not enter model context');
  const outputs = body.input.filter(item => item.type === 'function_call_output');
  const earlierCalls = body.input.filter(item => item.type === 'function_call');
  const retainedOpaque = body.input.filter(item => item.type === 'reasoning' && item.encrypted_content === opaqueCanary);
  if (isFollowUp) {
    assert.equal(earlierCalls.length, 0);
    assert.equal(outputs.length, 0);
    assert.ok(!input.includes(opaqueCanary) && !input.includes('call_fixture_'));
    assert.ok(!input.includes(skillInstructions) && !input.includes(skillReference), 'No skill context on the later turn');
    assert.ok(input.includes(invalidBuilderInput?rejectedReply:buildReply), 'Later user turn must preserve the public previous reply');
  } else {
    const onlyNamespace = body.tools?.[0];
    assert.equal(body.tools?.length, 1, 'Builder must send one governed namespace');
    assert.equal(onlyNamespace?.type, 'namespace');
    assert.equal(onlyNamespace.name, 'vict');
    for (const step of steps.slice(0, 2).concat(steps.slice(3))) {
      assert.ok(onlyNamespace.tools?.some(tool => tool.type === 'function' && tool.name === step.name));
    }
    if (stepIndex >= 2) assert.ok(onlyNamespace.tools?.some(tool => tool.name === 'skill_read'));
    const prepare=onlyNamespace.tools?.find(tool=>tool.name==='tori_builder_prepare');
    assert.equal(prepare?.strict,false);
    const field=prepare.parameters?.properties.fields.items;
    // The installed SDK applies the strict-compatible projection even when the wire flag is false.
    assert.ok(field?.required.includes('role'));
    assert.deepEqual(field['x-optional'],['role']);
    assert.ok(field.properties.role.anyOf.some(branch=>JSON.stringify(branch)==='{"type":"null"}'));
    assert.ok(field.properties.role.anyOf.some(branch=>JSON.stringify(branch).includes('"enum":["group-date","next-step"]')));
    assert.equal(field.properties.required.type,'boolean');
    assert.ok(field.properties.name.description.includes('^[a-z][a-zA-Z0-9]*$'));
    if (unknownAction) {
      const name='tori_unregistered_fixture_action';
      assert.equal(stepIndex,0);
      assert.ok(!onlyNamespace.tools?.some(tool=>tool.name===name));
      requests.push({turn:'build',priorToolResults:0,continuedOpaque:false});
      return providerFrames(stepIndex,{name,args:{}});
    }
    assert.equal(earlierCalls.length, stepIndex);
    assert.equal(outputs.length, stepIndex);
    for (let i = 0; i < stepIndex; ++i) {
      // The public Responses SDK can omit output-item IDs for store:false.
      if (earlierCalls[i]?.id !== undefined) assert.equal(earlierCalls[i].id, pin(i).id);
      assert.equal(earlierCalls[i]?.call_id, pin(i).call_id);
      assert.equal(earlierCalls[i]?.name, steps[i]!.name);
      assert.equal(earlierCalls[i]?.namespace, 'vict');
      assert.deepEqual(JSON.parse(earlierCalls[i]!.arguments!), steps[i]!.args);
      assert.equal(outputs[i]?.call_id, pin(i).call_id);
    }
    assert.equal(retainedOpaque.length, stepIndex > 0 ? 1 : 0,
      'Opaque provider state belongs only to its own in-flight turn');
    if (stepIndex > 0) assert.equal(retainedOpaque[0]?.id, 'rs_fixture_0');
    if (stepIndex === 1) assert.ok(JSON.stringify(outputs[0]?.output).includes(skillName), 'Installed skill search result');
    if (stepIndex === 2) {
      skillRevision = JSON.stringify(outputs[1]?.output).match(/Loaded approved skill revision (sha256:[a-f0-9]{64})/)?.[1];
      assert.ok(skillRevision, 'Durable skill must load by exact approved revision');
    }
    const instructions = JSON.stringify(body.input.filter(item => item.role === 'system' || item.role === 'developer'));
    assert.equal(instructions.includes(skillInstructions), stepIndex >= 2, 'Skill guidance starts only after actual load');
    assert.equal(instructions.includes(skillReference), stepIndex >= 3, 'Reference text stays in current-trust prompt context');
    if (stepIndex === 3) {
      const readResult = outputs[2]?.output;
      assert.deepEqual(typeof readResult === 'string' ? JSON.parse(readResult) : readResult, {read: true});
    }
    if (stepIndex>=4) {
      if (invalidBuilderInput) assert.ok(JSON.stringify(outputs.at(-1)?.output).includes('vict-contract-rejected'));
      else assert.ok(JSON.stringify(outputs[3]?.output).includes('candidateId'), 'Builder returned a real candidate');
    }
  }
  requests.push({turn: isFollowUp ? 'follow-up' : 'build', priorToolResults: outputs.length, continuedOpaque: retainedOpaque.length === 1});
  if(disconnectDuringBuild)await disconnectFixture!();
  return providerFrames(stepIndex, steps[stepIndex], isFollowUp ? followUpReply : invalidBuilderInput ? rejectedReply : buildReply);
}

globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  try {
    if (/^http:\/\/127\.0\.0\.1:[1-9]\d*$/u.test(url.origin) && !url.username && !url.password && !url.search) {
      // Native Builder's detached stock form qualifies the candidate locally.
      if (request.method === 'GET' && request.redirect === 'manual' && init?.signal &&
          /^\/bootstrap\/[\w-]{43}$/u.test(url.pathname)) {
        const result = await fetchLocal(request);
        if (result.status === 303) successfulLocalBoots.add(url.origin);
        return result;
      }
      if (successfulLocalBoots.has(url.origin) && request.headers.has('cookie') && request.redirect === 'error' &&
          (request.method === 'GET' && url.pathname === '/api/workspace' ||
            ['GET', 'POST'].includes(request.method) && detachedRead.test(url.pathname)))
        return fetchLocal(request);
    }
    return await runProvider(request);
  } catch (error) {
    wireFailure = error instanceof Error ? error.message : 'Fixture boundary failed';
    throw error;
  }
};

function readServingSelection(directory: string) {
  const db = new DatabaseSync(join(directory, 'extension-releases.sqlite'), {readOnly: true});
  try {
    const current = db.prepare('SELECT release_version, selection_revision FROM vict_release_selection ' +
      'WHERE application_id=? ORDER BY selection_revision DESC LIMIT 1').get('tori.stage01-native-conversation');
    assert.ok(current);
    return current;
  } finally { db.close(); }
}

function proveCandidateReceipt(directory: string) {
  const staging = new DatabaseSync(join(directory, 'stage04-staging.sqlite'), {readOnly: true});
  const broker = new DatabaseSync(join(directory, 'stage04-worker.sqlite'), {readOnly: true});
  try {
    const candidate = staging.prepare('SELECT id, revision FROM tori_build_staging_v1').all();
    assert.equal(candidate.length, 1);
    assert.match(String(candidate[0]!.id), /^[a-f0-9]{32}$/u);
    assert.equal(candidate[0]!.revision, '1');
    const events = broker.prepare("SELECT json_extract(binding,'$.proposalId') AS proposalId, " +
      "json_extract(binding,'$.nativeRunId') AS boundRun, json_extract(receipt,'$.nativeRunId') AS receiptRun, " +
      "json_extract(receipt,'$.receiptId') AS receiptId FROM tori_worker_commit_v1 WHERE kind='candidate.prepare'").all();
    assert.equal(events.length, 1);
    assert.equal(events[0]!.proposalId, candidate[0]!.id, 'Broker binding matches the durable candidate');
    assert.equal(events[0]!.receiptRun, events[0]!.boundRun);
    assert.ok(events[0]!.receiptId);
    return {id: candidate[0]!.id, revision: candidate[0]!.revision};
  } finally {
    broker.close();
    staging.close();
  }
}

async function accountConnection() {
  if (!unsupportedModel) return {
    routeId: route, label: 'Fictional ChatGPT connection', modelIds: [model],
    protectedGrant: JSON.stringify({schema: 'tori.chatgpt-plan-grant@1', token: syntheticGrant,
      expiresAt: Date.now() + 600_000, models: [model]}),
  };
  // Only the network-free consent fixture is driven here. Its catalogue uses the
  // real Plan adapter's normalization and the normal trusted connection store.
  const fixture = createChatGptPlanProvider({
    auth: {start: () => ({
      authorizationUrl: 'https://fictional.invalid/authorize',
      cancel() {},
      async complete() {
        return {accessToken: syntheticGrant, expiresAt: Date.now() + 600_000,
          clientId: 'fixture-client', subject: 'fictional-owner', scopes: ['chatgpt.tokens.use.direct', 'resource.invoke']};
      },
    })},
    async request(url, init) {
      assert.equal(url, 'https://api.openai.com/v1/models');
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + syntheticGrant);
      accountCatalogReads++;
      return Response.json({models: [{slug: unsupportedModel, visibility: 'list'}]});
    },
  });
  return fixture.start({hostId: 'fixture-host', redirectUri: 'http://127.0.0.1:8000/auth/callback'})
    .finish('http://127.0.0.1:8000/auth/callback?code=fixture');
}

async function browserProof(input: object, bootstrap: string) {
  const child = spawn('python', ['test/host/stage04-chatgpt-builder.py'], {windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
  let output = '', diagnostics = '';
  child.stdout.setEncoding('utf8').on('data', data => {output += data;});
  child.stderr.setEncoding('utf8').on('data', data => {diagnostics += data;});
  child.stdin.end(JSON.stringify({bootstrap, chromium, buildPrompt, buildReply, followUpPrompt, followUpReply,
    summaryText, opaqueCanary, ordinaryPrompt, rejectedReply, ...input}));
  const exit = await new Promise<number | null>((done, failed) => {
    child.once('error', failed);
    child.once('close', done);
  });
  if (exit !== 0) throw Error(diagnostics.replaceAll(bootstrap, '[fixture bootstrap]')
    .replace(/\/bootstrap\/[\w-]{43}/gu, '/bootstrap/[fixture]'));
  return JSON.parse(output);
}

const assetsDir = resolve(assets);
const packageSetDigest = JSON.parse(execFileSync(process.execPath, [
  'scripts/verify-stage02-package-pins.mjs', 'vendor/stage02/manifest.json', 'package-lock.json',
], {encoding: 'utf8'})).packageSetDigest;
let app: Awaited<ReturnType<typeof startStage02Preview>> | undefined;
let closing = false;
const review = createWindowsToriReview({mode: 'owner', assetsDir, workerPolicy: readWindowsWorkerPolicy(resolve(worker)),
  packageSetDigest, isClosing: () => closing, readOperator: () => app?.stage04});
const {directory, workspaceExtensions} = review;
assert.equal(dirname(realpathSync(directory)), realpathSync(tmpdir()));
assert.match(basename(directory), /^tori-guarded-tree-[a-f0-9]{24}$/u);
let launch: Awaited<ReturnType<typeof startDisposableBranchTreeReview>> | undefined;
try {
  launch = await startDisposableBranchTreeReview(directory, assetsDir, {
    mode: 'owner-local',
    async openCumulative(archive) {
      app = await startStage02Preview({directory, assetsDir, vaultKey: archive.vaultKey,
        integratedOwnerCatalog: true, integratedArchive: archive, stage04Activation: review.activation,
        ownerBuilderPreparation: true, workspaceExtensions, selectBundledReviewExtensions: true});
      return app;
    },
  });
  const initialSelection = readServingSelection(directory);
  const connections = launch.host.runtime.providerConnections;
  assert.ok(connections);
  const initial = await connections.view();
  assert.deepEqual(initial.connections, []);
  const expectedCatalog = initial.routes.map(r => ({id: r.id, label: r.label ?? null, authorization: r.authorization ?? 'api-key',
    customEndpoint: !!r.customEndpoint, probesWithModel: !!r.probesWithModel,
    models: r.models.map(m => ({id: m.id, thinking: m.thinking ?? null}))}));
  assert.equal(expectedCatalog.length, 317);
  assert.equal(createHash('sha256').update(JSON.stringify(expectedCatalog)).digest('hex'),
    '1622b360fad8baa96bb9797e6aaccc95f20cb4793838807f6c0fd1df428a1e25');
  const added = await connections.recordConsentedConnection(initial.revision, await accountConnection());
  assert.deepEqual(added.connections[0]?.modelIds, [unsupportedModel ?? model]);
  const connectionId = added.connections[0]!.id;
  const {server} = launch.host;
  const boot = await fetchLocal(server.bootstrapUrl, {redirect: 'manual'});
  assert.equal(boot.status, 303);
  const cookie = boot.headers.getSetCookie()[0]?.split(';')[0];
  assert.ok(cookie);
  const configure = async (body: object) => {
    const response = await fetchLocal(server.origin + '/api/environment/connections', {method: 'POST',
      headers: {cookie, origin: server.origin, 'content-type': 'application/json'}, body: JSON.stringify(body)});
    assert.equal(response.status, 200, 'Fixture Settings selection');
    return (await response.json()).view;
  };
  const enabled = await configure({action: 'set-enabled', revision: added.revision, connectionId, enabled: true});
  const expectedCapabilities = unsupportedModel
    ? {connection:'enabled',chat:'supported',nativeTools:'unsupported',thinking:'unsupported'}
    : {connection:'enabled',chat:'supported',nativeTools:'supported',thinking:'supported',
      thinkingDisplay:{format:'summary',availability:'all-turns'}};
  const selectedModel = unsupportedModel ?? model;
  assert.deepEqual(added.connections[0]?.capabilities, {[selectedModel]: {...expectedCapabilities,connection:'disabled'}});
  assert.deepEqual(enabled.connections[0]?.capabilities, {[selectedModel]: expectedCapabilities});
  const selected = await configure({action: 'set-default', revision: enabled.revision,
    selection: {connectionId, modelId: unsupportedModel ?? model, modeId: initial.modes[0]!.id, tools: []}});
  disconnectFixture = async()=>{
    const disabled=await configure({action:'set-enabled',revision:selected.revision,connectionId,enabled:false});
    assert.equal(disabled.connections[0]!.enabled,false);
  };
  const browser = await browserProof({origin: server.origin, unsupportedModel, disconnectDuringBuild, invalidBuilderInput, unknownAction,
    apiKeyRoutes: initial.routes.filter(r => r.authorization !== 'sign-in').length}, server.issueBootstrapUrl());
  assert.equal(wireFailure, undefined);
  assert.equal(requests.length, unsupportedModel || disconnectDuringBuild || unknownAction ? 1 : steps.length + (invalidBuilderInput?1:2));
  assert.equal(accountCatalogReads, unsupportedModel ? 1 : 0);
  if (unsupportedModel) {
    assert.equal(requests[0]?.turn, 'ordinary');
    const after = await connections.view();
    assert.equal(after.revision, selected.revision, 'The Builder path must not switch model or rewrite Settings');
    assert.deepEqual(after.connections[0]?.modelIds, [unsupportedModel]);
  }
  const candidate = unsupportedModel || disconnectDuringBuild || invalidBuilderInput || unknownAction ? undefined : proveCandidateReceipt(directory);
  if (disconnectDuringBuild || unsupportedModel || invalidBuilderInput || unknownAction) {
    const staging=new DatabaseSync(join(directory,'stage04-staging.sqlite'),{readOnly:true});
    try{assert.equal(staging.prepare('SELECT count(*) AS count FROM tori_build_staging_v1').get()?.count,0);}
    finally{staging.close();}
    if (invalidBuilderInput || unknownAction) {
      const control=new DatabaseSync(join(directory,'switch-control.sqlite'),{readOnly:true});
      try {
        assert.equal(control.prepare("SELECT count(*) AS count FROM vict_agent_approval WHERE tool_name='tori_builder_prepare'").get()?.count,0);
        assert.equal(control.prepare("SELECT count(*) AS count FROM vict_agent_stream_event WHERE kind='tool.failed' AND json_extract(payload,'$.toolName')='tori_builder_prepare'").get()?.count,unknownAction?0:2);
        if (unknownAction) assert.equal(control.prepare("SELECT count(*) AS count FROM vict_agent_tool_invocation").get()?.count,0);
      } finally { control.close(); }
    }
  }
  assert.deepEqual(readServingSelection(directory), initialSelection);
  console.log(JSON.stringify({browser, candidate, skillRevision, requests, servingSelectionUnchanged: true, settingsCapabilities: expectedCapabilities, accountCatalogReads, packageSetDigest}));
} catch (error) {
  console.error(JSON.stringify({wireFailure, modelRequests: requests.length, skillRevision}));
  throw error;
} finally {
  closing = true;
  try {
    try { await review.close(); } finally { await launch?.close(); }
  } finally {
    globalThis.fetch = fetchLocal;
    await rm(directory, {recursive: true, force: true, maxRetries: 8, retryDelay: 75});
  }
}
