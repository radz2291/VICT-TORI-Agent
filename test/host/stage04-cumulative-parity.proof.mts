import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {ServerResponse} from 'node:http';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL, fileURLToPath} from 'node:url';

const args = process.argv.slice(2);
const ordinaryOnly = args.at(-1) === '--ordinary-only';
if (ordinaryOnly) args.pop();
const [variant, browserAssets, worker, ...extra] = args;
assert.ok(['baseline','baseline-scene','cumulative'].includes(variant ?? '') && browserAssets && !extra.length);
assert.ok(process.platform === 'win32' && (variant !== 'cumulative' || worker));
const sceneBaseline = variant === 'baseline-scene';
const chromium = process.env.TORI_BUILDER_PROOF_CHROMIUM;
assert.ok(chromium && existsSync(chromium), 'Set TORI_BUILDER_PROOF_CHROMIUM to the controlled browser executable');

const blockMs = 160;
const fragmentCount = 6;
const providers = [
  {route: 'mastra-api:zai-coding-plan', model: 'glm-5.3-flash', label: 'Parity coding model',
    endpoint: 'https://api.z.ai/api/coding/paas/v4/chat/completions'},
  {route: 'mastra-api:groq', model: 'llama-3.3-70b-versatile', label: 'Parity ordinary model',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions'},
] as const;
const syntheticKey = 'synthetic-only:' + randomUUID();
const builderTool = 'tori_builder_prepare';
const sceneTool = 'tori_scene-review_card_offer';
const protocol: Array<{fixture: string; model: string; step: number; requested: number; emitted: number[];
  tool: string | null}> = [];
const nativeFetch = globalThis.fetch;
const hostSpanProbe = globalThis[Symbol.for('tori.cadence.host-spans')];
const nativeWrite = ServerResponse.prototype.write;
const published = new Map<string, number>();
const awaitingApproval = new Map<string, number>();
const trialOrigins = new Set<string>();
let unmatched = 0;

// Observe when the existing local server publishes each fictional response
// fragment. The original write and its backpressure behavior are unchanged.
ServerResponse.prototype.write = function(chunk, ...args) {
  if (this.req?.url === '/api/workspace/events' && typeof chunk === 'string' &&
      chunk.startsWith('event: workspace\n')) {
    const now = Date.now();
    for (const match of chunk.matchAll(/Beat (?:ordinary|scene|builder)-\d-\d-\d\./g)) {
      if (!published.has(match[0])) published.set(match[0], now);
    }
    if (chunk.includes('"builderPreparations":[{')) {
      const fixture = protocol.findLast(call=>call.tool===builderTool)?.fixture;
      if (fixture && !awaitingApproval.has(fixture)) awaitingApproval.set(fixture,now);
    }
  }
  return Reflect.apply(nativeWrite,this,[chunk,...args]);
};

globalThis.fetch = async (resource, init) => {
  const request = new Request(resource, init);
  const provider = providers.find(row => row.endpoint === request.url);
  if (!provider) {
    const local = new URL(request.url);
    if (local.protocol === 'http:' && local.hostname === '127.0.0.1' && local.port) {
      // Preparing the real candidate verifies its own ephemeral stock preview.
      // Admit only its loopback bootstrap and the origin it bound in this run.
      if (protocol.at(-1)?.tool === builderTool && request.redirect === 'manual' &&
          /^\/bootstrap\/[\w-]{43}$/.test(local.pathname)) trialOrigins.add(local.origin);
      if (trialOrigins.has(local.origin)) return nativeFetch(resource,init);
    }
    unmatched++;
    throw Error('Unexpected provider egress refused in parity fixture');
  }
  assert.equal(request.method, 'POST');
  assert.ok(request.headers.get('authorization') === 'Bearer ' + syntheticKey, 'Expected fixture credential');
  const body = await request.json();
  assert.equal(body.model, provider.model);
  assert.equal(body.stream, true);
  const user = body.messages.findLast((message: {role: string}) => message.role === 'user');
  const fixture = JSON.stringify(user?.content ?? '').match(/\[PARITY:(ordinary-\d|scene-\d|builder-\d|override|default)\]/)?.[1];
  assert.ok(fixture, 'Only explicitly labeled synthetic prompts are accepted');
  const step = 1 + protocol.filter(call => call.fixture === fixture).length;
  const action = step === 1 && (fixture.startsWith('scene-') ? sceneTool : fixture.startsWith('builder-') ? builderTool : undefined);
  if (action) assert.ok(body.tools?.some((item: {function: {name: string}}) => item.function.name === action),
    'Expected supported tool: ' + action);
  const args = action === sceneTool ? {note:'A fictional lamp lights an empty rehearsal stage.'} : {
    slug: 'parity-log-' + fixture.at(-1), title: 'Parity Log ' + fixture.at(-1),
    description: 'Log fictional notes to compare the response cadence.',
    fields: [
      {name: 'practiceDate', label: 'Practice date', required: true, codec: 'date', role: 'group-date'},
      {name: 'nextExperiment', label: 'Next experiment', required: true, codec: 'text', role: 'next-step'},
    ],
  };
  const trace = {fixture, model: provider.model, step, requested: Date.now(), emitted: [] as number[], tool: action || null};
  protocol.push(trace);
  const id = 'chatcmpl-fixture-' + randomUUID();
  const event = (delta: object, finish_reason: string | null = null) => 'data: ' + JSON.stringify({
    id, object: 'chat.completion.chunk', created: 1, model: provider.model,
    choices: [{index: 0, delta, finish_reason}],
  }) + '\n\n';
  let index = 0;
  let cancelled = false;
  const stream = new ReadableStream({
    async pull(controller) {
      await delay(blockMs);
      if (cancelled || request.signal.aborted) return;
      const encoder = new TextEncoder();
      if (index < fragmentCount) {
        index++;
        trace.emitted.push(Date.now());
        const content = 'Beat ' + fixture + '-' + step + '-' + index + '. ';
        controller.enqueue(encoder.encode(event({...(index === 1 ? {role:'assistant'} : {}), content})));
        return;
      }
      if (action && index === fragmentCount) {
        index++;
        controller.enqueue(encoder.encode(event({tool_calls: [{
          index: 0, id: 'call_fixture_' + randomUUID(), type: 'function',
          function: {name: action, arguments: JSON.stringify(args)},
        }]})));
        return;
      }
      controller.enqueue(encoder.encode(event({}, action ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n'));
      controller.close();
    },
    cancel() { cancelled = true; },
  });
  return new Response(stream, {headers: {'content-type': 'text/event-stream'}});
};

const isolated = mkdtempSync(join(tmpdir(), 'tori-cumulative-cadence-'));
const oldTemp = process.env.TEMP;
const oldTmp = process.env.TMP;
process.env.TEMP = isolated;
process.env.TMP = isolated;
const readyFile = join(isolated,'ready.json');
type Ready = {bootstrap: string; verificationBootstrap: string; origin: string};
let close = async () => {};

try {
  let ready: Ready;
  if (variant === 'baseline') {
    const module = await import(pathToFileURL(resolve('src/host/dedicated-branch-tree-launcher.ts')).href);
    const directory = module.createDisposableBranchTreeReviewDirectory('owner-local');
    const app = await module.startDisposableBranchTreeReview(directory,resolve(browserAssets),{mode:'owner-local'});
    close = async () => app.close();
    const bootstrap = app.host.server.bootstrapUrl;
    ready = {bootstrap, verificationBootstrap: app.host.server.issueBootstrapUrl(), origin: new URL(bootstrap).origin};
  } else if (sceneBaseline) {
    const load = (file: string) => import(pathToFileURL(resolve(file)).href);
    const {startStage02Preview} = await load('src/host/stage02-preview.ts');
    const {sceneReviewExtension} = await load('extensions/scene-review/server/extension.ts');
    const {stage03DevelopmentGlm} = await load('src/host/stage03-development-provider.ts');
    const directory = mkdtempSync(join(isolated,'tori-stage03-live-glm-'));
    const vaultKey = randomBytes(32);
    const app = await startStage02Preview({directory,assetsDir:resolve(browserAssets),vaultKey,
      isolatedDevelopmentGlm:true,
      workspaceExtensions:[sceneReviewExtension({questionLifetimeMs:30*60*1000,chatRoutes:[stage03DevelopmentGlm]})],
    }).finally(()=>vaultKey.fill(0));
    close = async () => app.close();
    const bootstrap = app.server.bootstrapUrl;
    ready = {bootstrap,verificationBootstrap:app.server.issueBootstrapUrl(),origin:app.server.origin};
  } else {
    assert.equal(resolve(browserAssets), resolve('var/browser-build'), 'The cumulative launcher serves its ordinary asset path');
    const launcher = resolve('scripts/launch-tori-windows.mts');
    const oldArgs = process.argv;
    process.argv = [process.execPath, launcher, resolve(worker!), readyFile];
    let launchError: unknown;
    const running = import(pathToFileURL(launcher).href).catch(error => {launchError = error;});
    close = async () => {
      if (!launchError) writeFileSync(readyFile + '.stop', '');
      await running;
      if (launchError) throw launchError;
    };
    try {
      const deadline = performance.now() + 240_000;
      while (!existsSync(readyFile)) {
        if (launchError) throw launchError;
        if (performance.now() > deadline) throw Error('Review start exceeded fixture wait');
        await delay(40);
      }
      ready = JSON.parse(readFileSync(readyFile,'utf8'));
    } finally {
      process.argv = oldArgs;
    }
  }
  assert.match(ready.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(new URL(ready.bootstrap).origin,ready.origin);
  assert.equal(new URL(ready.verificationBootstrap).origin,ready.origin);
  const boot = await nativeFetch(ready.bootstrap,{redirect:'manual'});
  assert.equal(boot.status,303);
  const cookie = boot.headers.getSetCookie()[0]?.split(';')[0];
  assert.ok(cookie);
  const connections = '/api/environment/connections';
  async function local(path: string, intent?: object) {
    const response = await nativeFetch(ready.origin + path,{
      headers:{cookie:cookie!,origin:ready.origin,'content-type':'application/json'},redirect:'error',
      ...(intent?{method:'POST',body:JSON.stringify(intent)}:{}),
    });
    assert.equal(response.status,200,'Ordinary workspace path: ' + path);
    return response.json();
  }
  const settings = (intent?: object) => local(connections,intent);
  if (sceneBaseline) {
    const extensions = '/api/environment/extensions';
    const initialExtensions = await local(extensions);
    const staged = await local(extensions,{kind:'prepare',action:'enable',extensionId:'tori.scene-review',
      expectedRevision:initialExtensions.revision});
    assert.ok(staged.candidate);
    await local(extensions,{kind:'approve',candidateId:staged.candidate.id,expectedRevision:staged.revision});
  }
  const initial = await settings();
  if (!sceneBaseline) assert.equal(initial.canSignIn,true);
  assert.deepEqual(initial.connections,[]);
  assert.equal(initial.defaultSelection,undefined);
  const routes = initial.routes.map((r: any) => ({
    id:r.id, label:r.label ?? null, authorization:r.authorization ?? 'api-key',
    customEndpoint:!!r.customEndpoint,probesWithModel:!!r.probesWithModel,
    models:r.models.map((m: any) => ({id:m.id,thinking:m.thinking ?? null})),
  }));
  if (!sceneBaseline) assert.ok(routes.some((r: any) => r.id === 'chatgpt-plan' && r.authorization === 'sign-in'));
  const configured = sceneBaseline ? providers.slice(0,1) : providers;
  const chosenRoutes = routes.filter((r: any) => configured.some(p => p.route === r.id));
  assert.equal(chosenRoutes.length,configured.length);
  let view = initial;
  for (const provider of configured) {
    assert.ok(chosenRoutes.find((r: any) => r.id===provider.route)?.models.some((m: any) => m.id===provider.model));
    ({view} = await settings({action:'add',revision:view.revision, routeId:provider.route, label:provider.label,
      modelIds:[provider.model],secret:syntheticKey}));
    const connection = view.connections.find((r: any)=>r.routeId===provider.route);
    assert.ok(connection);
    ({view} = await settings({action:'set-enabled',revision:view.revision,connectionId:connection.id,enabled:true}));
  }
  const selected = view.connections.find((r: any)=>r.routeId===providers[0].route);
  ({view} = await settings({action:'set-default',revision:view.revision,
    selection:{connectionId:selected.id,modelId:providers[0].model,modeId:view.modes[0].id,tools:[]}}));
  assert.equal(view.defaultSelection.modelId,providers[0].model);
  assert.equal(protocol.length,0);
  const script = fileURLToPath(new URL('./stage04-cumulative-parity.py',import.meta.url));
  const browser = spawn('python',[script],{stdio:['pipe','pipe','inherit']});
  const data: Buffer[] = [];
  browser.stdout.on('data',(chunk: Buffer)=>data.push(chunk));
  browser.stdin.end(JSON.stringify({
    bootstrap:ready.verificationBootstrap,chromium,
    catalog:routes.map((r: any)=>({id:r.id,label:r.label??r.id,authorization:r.authorization})),
    examinedModelRoutes:chosenRoutes,variant,fragmentCount,ordinaryOnly,
  }));
  const observed = await new Promise<{samples: Array<{fixture:string;sent:number;fragments:number[];frameProxy:(number|null)[];
    second?:number[]; action?:number; clicked?:number; completed:number; previewVisible?:boolean}>;
    models: object; archiveDelete: boolean}>((resolve,reject) => {
      browser.once('error',reject);
      browser.once('close',code=>{
        if (code!==0) return reject(Error('Installed browser parity fixture failed ' +
          JSON.stringify(protocol.map(({fixture,model,step,emitted})=>({fixture,model,step,fragments:emitted.length})))));
        try {resolve(JSON.parse(Buffer.concat(data).toString('utf8')));} catch(error) {reject(error);}
      });
    });
  if (!sceneBaseline) {
    assert.equal(protocol.find(p=>p.fixture==='override')?.model,providers[1].model);
    assert.equal(protocol.find(p=>p.fixture==='default')?.model,providers[0].model);
  }
  assert.equal((await settings()).defaultSelection.modelId,providers[0].model);
  let prepared: number | undefined;
  if (variant === 'cumulative') {
    const roots = readdirSync(isolated,{withFileTypes:true}).filter(entry=>entry.isDirectory()&&
      /^(tori-integrated-review-|tori-guarded-tree-)/.test(entry.name)&&
      existsSync(join(isolated,entry.name,'stage04-worker.sqlite')));
    assert.equal(roots.length,1);
    const broker = new DatabaseSync(join(isolated,roots[0]!.name,'stage04-worker.sqlite'),{readOnly:true});
    try {
      prepared = Number(broker.prepare("SELECT count(*) AS total FROM tori_worker_commit_v1 WHERE kind='candidate.prepare'").get()?.total);
    } finally {
      broker.close();
    }
  }
  const rounded = (d: number)=>Math.round(d);
  const summarized = observed.samples.map(sample=>{
    const first = protocol.find(p=>p.fixture===sample.fixture && p.step===1);
    assert.ok(first && first.emitted.length === fragmentCount && sample.fragments.length === fragmentCount);
    assert.equal(first.model,providers[0].model);
    const diffs = (points:number[])=>points.slice(1).map((ms,i)=>ms-points[i]!);
    const second = protocol.find(p=>p.fixture===sample.fixture && p.step===2);
    if (sample.second) assert.ok(second && second.emitted.length===fragmentCount);
    const hostTimes = (step: number) => Array.from({length:fragmentCount},(_,i)=>
      published.get('Beat ' + sample.fixture + '-' + step + '-' + (i+1) + '.'));
    const host = hostTimes(1);
    const secondHost = sample.second ? hostTimes(2) : undefined;
    const pendingAt = awaitingApproval.get(sample.fixture);
    assert.ok(host.every(ms=>ms!==undefined), 'Missing first phase in host projection: ' + sample.fixture);
    return {
      fixture:sample.fixture, sendToProvider:rounded(first.requested-sample.sent),
      firstVisible:rounded(sample.fragments[0]!-sample.sent),
      paintLag:sample.fragments.map((ms,i)=>rounded(ms-first.emitted[i]!)),
      hostLag:host.map((ms,i)=>rounded(ms!-first.emitted[i]!)),
      browserLag:sample.fragments.map((ms,i)=>rounded(ms-host[i]!)),
      frameProxyLag:sample.frameProxy.map((ms,i)=>ms===null?null:rounded(ms-sample.fragments[i]!)),
      providerGaps:diffs(first.emitted).map(rounded), visibleGaps:diffs(sample.fragments).map(rounded),
      hostUpdates:new Set(host).size,
      distinctUpdates:new Set(sample.fragments).size, total:rounded(sample.completed-sample.sent),
      ...(second&&sample.second?{secondProviderAfterApproval:sample.clicked?rounded(second.requested-sample.clicked):undefined,
        secondPaintLag:sample.second.map((ms,i)=>rounded(ms-second.emitted[i]!)),
        secondHostLag:secondHost?.map((ms,i)=>ms===undefined?null:rounded(ms-second.emitted[i]!)),
        secondDistinctUpdates:new Set(sample.second).size}:{}),
      ...(sample.action?{actionVisibleAfterSend:rounded(sample.action-sample.sent)}:{}),
      ...(sample.previewVisible===undefined?{}:{previewVisible:sample.previewVisible}),
      ...(hostSpanProbe&&sample.fixture.startsWith('ordinary-')?{hostSpans:hostSpanProbe.summarize({
        fixture:sample.fixture,sent:sample.sent,providerAt:first.requested,emitted:first.emitted,published:host,
      })}:{}),
      ...(pendingAt&&sample.clicked?{approvalWait:rounded(sample.clicked-pendingAt)}:{}),
      ...(sample.action&&sample.clicked?{visibleApprovalToClick:rounded(sample.clicked-sample.action)}:{}),
    };
  });
  console.log(JSON.stringify({variant,node:process.version,providerCatalog:{routes:routes.length,
    digest:createHash('sha256').update(JSON.stringify(routes)).digest('hex'),models:observed.models,
    chatDefault:providers[0].model,...(!sceneBaseline?{override:providers[1].model}:{})},
    archiveDelete:observed.archiveDelete,unexpectedNetworkRefusals:unmatched,prepared,
    ...(hostSpanProbe?{hostSpanProvenance:hostSpanProbe.provenance()}:{}),samples:summarized}));
  assert.equal(unmatched,0);
  if (variant === 'cumulative') assert.equal(prepared,ordinaryOnly?0:3,'Unexpected number of durable prepares');
  assert.ok(observed.samples.every(sample=>sample.previewVisible!==false),'Prepared candidate Preview was absent');
} finally {
  try { await close(); }
  finally {
    globalThis.fetch = nativeFetch;
    ServerResponse.prototype.write = nativeWrite;
    if (oldTemp === undefined) delete process.env.TEMP; else process.env.TEMP = oldTemp;
    if (oldTmp === undefined) delete process.env.TMP; else process.env.TMP = oldTmp;
    await rm(isolated,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  }
}
