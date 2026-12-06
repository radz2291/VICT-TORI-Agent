import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { Agent } from '@mastra/core/agent';
import { AgentController } from '@mastra/core/agent-controller';
import { getProviderConfig } from '@mastra/core/llm';
import { RequestContext } from '@mastra/core/request-context';
import { LocalFilesystem, LocalSandbox, Workspace } from '@mastra/core/workspace';
import { LibSQLStore } from '@mastra/libsql';
import { MCPClient } from '@mastra/mcp';
import { Memory } from '@mastra/memory';
import { OpenAIVoice } from '@mastra/voice-openai';
import { validateAgentStreamEvent } from '@victframework/contracts';
import { AgentProfileRegistry, pinAgentTurnRunner } from '@victframework/runtime';
import {
  MASTRA_ADAPTER_COMPATIBILITY,
  MastraProductAgent,
  MastraThreadCoordinator,
  createDedicatedMastraStore,
  mastraThreadIdForConversation,
} from '@victframework/mastra';

const privateMarker = 'synthetic-private-model-marker';
const publicReply = 'Stage 00 public fixture answer';
const retention = {
  messagesMaxAgeMs: 86_400_000,
  threadsMaxAgeMs: 86_400_000,
  spansMaxAgeMs: 86_400_000,
};

function fixtureReply(modelId) {
  const chunks = [
    { choices: [{ index: 0, delta: { role: 'assistant', reasoning_content: privateMarker } }] },
    { choices: [{ index: 0, delta: { content: publicReply } }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    { choices: [], usage: { prompt_tokens: 4, completion_tokens: 5, total_tokens: 9 } },
  ];
  const data = chunks.map(chunk => 'data: ' + JSON.stringify({
    id: 'stage00-reply', created: 1, model: modelId, ...chunk,
  })).join('\n\n') + '\n\ndata: [DONE]\n\n';
  return new Response(data, { headers: { 'content-type': 'text/event-stream' } });
}

// Each synthetic model route uses an injected fixture fetch.
function fixtureModel({ route, modelId, calls }) {
  return createOpenAICompatible({
    name: route,
    baseURL: `https://${route}.invalid/v1`,
    apiKey: `synthetic-${route}`,
    fetch: async (url, init) => {
      const request = new Request(url, init);
      const body = await request.json();
      assert.equal(new URL(request.url).hostname, `${route}.invalid`);
      assert.equal(request.headers.get('authorization'), `Bearer synthetic-${route}`);
      calls.push({ route, body });
      return fixtureReply(modelId);
    },
  }).chatModel(modelId);
}

function fixtureProfile(registry, id, route, modelId) {
  const instructions = { id: `${id}-instructions`, revision: '1' };
  const memoryPolicy = { id: `${id}-memory`, revision: '1' };
  registry.installArtifacts([
    { kind: 'instructions', ...instructions, text: 'Use the pinned test instructions.' },
    { kind: 'memory-policy', ...memoryPolicy,
      config: { lastMessages: false, workingMemory: { enabled: false }, semanticRecall: false } },
  ]);
  registry.registerProfile({
    schema: 'vict.agent-profile@1', id, revision: '1', instructions, memoryPolicy,
    modelProfile: { id: route, revision: '1', routerModel: `${route}/${modelId}`, provider: route },
    generation: { maxOutputTokens: 512, temperature: 0.25, maxRetries: 0 },
    turnPolicy: { maxSteps: 1, maxToolCalls: 0, onLimit: 'fail-closed' },
    adapter: MASTRA_ADAPTER_COMPATIBILITY,
  });
  return registry.activateAgentProfile({ id, revision: '1' });
}

test('Mastra sends two routes, different instructions and provider settings per turn', async () => {
  const calls = [];
  const models = {
    'fixture-a': fixtureModel({ route: 'fixture-a', modelId: 'alpha', calls }),
    'fixture-b': fixtureModel({ route: 'fixture-b', modelId: 'beta', calls }),
  };
  const agent = new Agent({
    id: 'stage00-routing',
    name: 'Stage 00 routing',
    model: ({ requestContext }) => models[requestContext.get('route')],
    instructions: ({ requestContext }) => requestContext.get('instructions'),
  });
  for (const [route, instructions, effort, temperature] of [
    ['fixture-a', 'Use planning mode.', 'high', 0.2],
    ['fixture-b', 'Use concise mode.', 'low', 0.6],
  ]) {
    const stream = await agent.stream('Return the fixture answer.', {
      requestContext: new RequestContext([['route', route], ['instructions', instructions]]),
      modelSettings: { temperature, maxRetries: 0 },
      providerOptions: { [route]: { reasoningEffort: effort } },
      maxSteps: 1,
    });
    const deltas = [];
    for await (const delta of stream.textStream) deltas.push(delta);
    assert.equal(deltas.join(''), publicReply);
    const { body } = calls.at(-1);
    assert.ok(body.messages.some(message => message.content === instructions));
    assert.equal(body.temperature, temperature);
    assert.equal(body.reasoning_effort, effort);
  }
  assert.deepEqual(calls.map(({ route, body }) => [route, body.model]), [
    ['fixture-a', 'alpha'], ['fixture-b', 'beta'],
  ]);
});

test('Pinned Mastra router selects Z.AI Coding Plan and Ollama Cloud with independent credentials', async t => {
  const providers = new Map([
    ['zai-coding-plan', 'https://api.z.ai/api/coding/paas/v4'],
    ['ollama-cloud', 'https://ollama.com/v1'],
  ]);
  const model = 'glm-5.3-flash';
  const checked = [];
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url, init) => {
    const request = new Request(url, init);
    const provider = [...providers].find(([, base]) => request.url === base + '/chat/completions')?.[0];
    assert.ok(provider, 'The fixture only allows the two expected model API routes.');
    assert.equal(request.headers.get('authorization'), `Bearer synthetic-${provider}`);
    const body = await request.json();
    assert.equal(body.model, model);
    checked.push(provider);
    return fixtureReply(model);
  };

  for (const [provider, url] of providers) {
    const config = getProviderConfig(provider);
    assert.equal(config.url, url);
    assert.ok(config.models.includes(model));
    const agent = new Agent({
      id: `stage00-${provider}`,
      name: provider,
      instructions: 'Return the test answer.',
      model: { id: `${provider}/${model}`, apiKey: `synthetic-${provider}` },
    });
    const stream = await agent.stream('Return the fixture answer.', {
      maxSteps: 1, modelSettings: { maxRetries: 0 },
    });
    assert.equal(await stream.text, publicReply);
  }
  assert.deepEqual(checked, [...providers.keys()]);
});

test('Packed VICT executes both registered profiles with their respective pins and public events', async () => {
  const registry = new AgentProfileRegistry();
  const calls = [];
  const factories = [];
  const dataDir = await mkdtemp(join(tmpdir(), 'tori-stage00-vict-'));
  const storage = await createDedicatedMastraStore({ dataDir, retention });
  try {
    const alpha = fixtureProfile(registry, 'stage00-alpha', 'fixture-a', 'alpha');
    const beta = fixtureProfile(registry, 'stage00-beta', 'fixture-b', 'beta');
    assert.notEqual(alpha.agentProfileVersion, beta.agentProfileVersion);
    const execute = async activation => {
      const adapter = MastraProductAgent.create(activation, {
        store: storage.store,
        threadCoordinator: new MastraThreadCoordinator(),
        tracing: { sampling: { type: 'never' } },
        modelFactory: ({ provider, routerModel }) => {
          factories.push(routerModel);
          return fixtureModel({ route: provider, modelId: routerModel.split('/').at(-1), calls });
        },
      });
      const runner = pinAgentTurnRunner(adapter, activation);
      const events = [];
      const result = await runner.runTurn({
        turnId: randomUUID(),
        threadId: mastraThreadIdForConversation(randomUUID()),
        actorId: 'stage00-actor',
        input: 'Return the fixture answer.',
      }, { onEvent: event => { events.push(event); } });
      await adapter.flush();
      assert.equal(result.status, 'completed');
      assert.equal(result.text, publicReply);
      assert.ok(events.every(event => validateAgentStreamEvent(event).ok));
      assert.ok(events.every(event => event.agentProfileVersion === activation.agentProfileVersion));
      assert.ok(events.some(event => event.kind === 'text.delta'));
      assert.ok(events.some(event => event.kind === 'response.completed'));
      assert.ok(!JSON.stringify(events).includes(privateMarker));
      assert.ok(!events.some(event => event.kind.startsWith('reasoning.')));
      assert.throws(() => pinAgentTurnRunner(adapter, activation === alpha ? beta : alpha), /MISMATCH/);
    };
    await execute(alpha);
    await execute(beta);
    assert.deepEqual(factories, ['fixture-a/alpha', 'fixture-b/beta']);
    assert.deepEqual(calls.map(({ body }) => body.model), ['alpha', 'beta']);
    assert.ok(calls.every(({ body }) => body.temperature === 0.25));
  } finally {
    await storage.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('Pinned upstream Controller changes mode and model, then reopens a stored thread', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'tori-stage00-controller-'));
  const url = pathToFileURL(join(dataDir, 'threads.db')).href;
  const calls = [];
  const modelA = 'stage00/fixture/alpha';
  const modelB = 'stage00/fixture/beta';
  const openController = async () => {
    const storage = new LibSQLStore({ id: 'stage00-controller', url });
    const agent = new Agent({
      id: 'stage00-controller-agent',
      name: 'Controller fixture',
      instructions: 'Return the fixture answer.',
      model: ({ requestContext }) => {
        const modelId = requestContext?.get('controller')?.session.modelId ?? modelA;
        return fixtureModel({ route: 'fixture', modelId: modelId.split('/').at(-1), calls });
      },
    });
    const controller = new AgentController({
      id: 'stage00-controller',
      agent,
      storage,
      memory: new Memory({ storage, options: { lastMessages: 8, semanticRecall: false } }),
      defaultModeId: 'plan',
      modes: [
        { id: 'plan', defaultModelId: modelA, instructions: 'Fixture plan mode.', availableTools: [] },
        { id: 'build', defaultModelId: modelA, instructions: 'Fixture build mode.', availableTools: [] },
      ],
    });
    await controller.init();
    return { storage, controller };
  };
  const binding = {
    id: 'stage00-session-a', ownerId: 'stage00-owner-a',
    resourceId: 'stage00-resource-a', threadId: 'stage00-thread-a',
  };
  let host;
  try {
    host = await openController();
    const session = await host.controller.createSession(binding);
    const events = [];
    const unsubscribe = session.subscribe(event => { events.push(event.type); });
    try {
      await session.sendMessage({ content: 'Controller first turn marker.' });
      await session.mode.switch({ modeId: 'build' });
      await session.model.switch({ modelId: modelB });
      await session.sendMessage({ content: 'Controller second turn marker.' });
    } finally {
      unsubscribe();
    }
    assert.ok(events.includes('message_start'));
    assert.ok(events.includes('message_end'));
    assert.ok(events.includes('mode_changed'));
    assert.ok(events.includes('model_changed'));
    assert.ok(calls.some(({ body }) => body.model === 'alpha'
      && JSON.stringify(body.messages).includes('Fixture plan mode.')));
    assert.ok(calls.some(({ body }) => body.model === 'beta'
      && JSON.stringify(body.messages).includes('Fixture build mode.')));
    assert.equal(session.thread.getId(), binding.threadId);
    const other = await host.controller.createSession({
      id: 'stage00-session-b', ownerId: 'stage00-owner-b',
      resourceId: 'stage00-resource-b', threadId: 'stage00-thread-b',
    });
    assert.equal((await other.thread.listActiveMessages()).length, 0);
    await host.controller.destroy();
    await host.storage.close();
    host = undefined;
    host = await openController();
    const reopened = await host.controller.createSession(binding);
    assert.equal(reopened.thread.getId(), binding.threadId);
    assert.equal(reopened.mode.get(), 'build');
    assert.equal(reopened.model.get(), modelB);
    const stored = JSON.stringify(await reopened.thread.listActiveMessages());
    assert.ok(stored.includes('Controller first turn marker.'));
    assert.ok(stored.includes('Controller second turn marker.'));
  } finally {
    await host?.controller.destroy();
    await host?.storage.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('Mastra reads a SKILL.md and runs a harmless local workspace command', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'tori-stage00-workspace-'));
  const skillDir = join(dataDir, 'skills', 'audit-marker');
  const sandbox = new LocalSandbox({ workingDirectory: dataDir });
  const workspace = new Workspace({
    filesystem: new LocalFilesystem({ basePath: dataDir }),
    sandbox,
    skills: ['skills'],
  });
  try {
    await mkdir(skillDir, { recursive: true });
    await writeFile(join(skillDir, 'SKILL.md'), [
      '---', 'name: audit-marker', 'description: Read a synthetic workspace marker.', '---',
      '', 'Use the fixture marker only.', '',
    ].join('\n'));
    await workspace.init();
    assert.ok((await workspace.skills.list()).some(skill => skill.name === 'audit-marker'));
    const skill = await workspace.skills.get('audit-marker');
    assert.match(skill.instructions, /Use the fixture marker only/);
    const calls = [];
    const agent = new Agent({
      id: 'stage00-workspace-agent', name: 'Workspace fixture', instructions: 'Use fixture data.',
      model: fixtureModel({ route: 'fixture', modelId: 'workspace', calls }), workspace,
    });
    const stream = await agent.stream('Return a marker.', { maxSteps: 1 });
    assert.equal(await stream.text, publicReply);
    assert.ok(calls[0].body.tools.some(tool => tool.function.name === 'skill'));
    const result = await sandbox.executeCommand(process.execPath, [
      '-e', 'process.stdout.write("STAGE00_LOCAL_FIXTURE")',
    ], { timeout: 5_000 });
    assert.equal(result.exitCode, 0);
    assert.equal(result.stdout.trim(), 'STAGE00_LOCAL_FIXTURE');
  } finally {
    await workspace.destroy();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('Compatible Mastra MCP discovers and invokes a fixture server over stdio', async () => {
  const client = new MCPClient({
    id: 'stage00-mcp-client',
    servers: { local: {
      command: process.execPath,
      args: [fileURLToPath(new URL('./mcp-fixture.mjs', import.meta.url))],
      env: { MASTRA_TELEMETRY_DISABLED: '1' },
    } },
  });
  try {
    const tools = await client.listTools();
    assert.deepEqual(Object.keys(tools), ['local_echo']);
    const result = await tools.local_echo.execute({ marker: 'STAGE00_MCP_FIXTURE' });
    assert.ok(JSON.stringify(result).includes('STAGE00_MCP_FIXTURE'));
  } finally {
    await client.disconnect();
  }
});

test('Mastra Voice sends public text for speech and accepts a transcript through fixture transport', async () => {
  // A single silent PCM sample in a WAV container, supplied by the fixture.
  const wav = Buffer.from('524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000', 'hex');
  const requests = [];
  const options = {
    baseURL: 'https://fixture-voice.invalid/v1',
    fetch: async (url, init) => {
      const request = new Request(url, init);
      const path = new URL(request.url).pathname;
      if (path.endsWith('/speech')) {
        requests.push(path);
        const body = await request.json();
        assert.equal(body.input, publicReply);
        return new Response(wav, { headers: { 'content-type': 'audio/wav' } });
      }
      assert.ok(path.endsWith('/transcriptions'));
      const body = await request.formData();
      assert.ok(body.get('file').size > 0);
      requests.push(path);
      return Response.json({ text: 'Stage 00 fixture transcript' });
    },
  };
  const voice = new OpenAIVoice({
    speechModel: { name: 'tts-1', apiKey: 'synthetic-voice', options },
    listeningModel: { name: 'whisper-1', apiKey: 'synthetic-voice', options },
  });
  const agent = new Agent({
    id: 'stage00-voice', name: 'Stage 00 voice', instructions: 'Use the public answer.',
    model: fixtureModel({ route: 'fixture', modelId: 'voice', calls: [] }), voice,
  });
  const response = await agent.stream('Return the public answer.');
  const speech = await agent.voice.speak(await response.text, { response_format: 'wav' });
  const chunks = [];
  for await (const chunk of speech) chunks.push(Buffer.from(chunk));
  assert.deepEqual(Buffer.concat(chunks), wav);
  const transcript = await agent.voice.listen(Readable.from([wav]), { filetype: 'wav' });
  assert.equal(transcript, 'Stage 00 fixture transcript');
  assert.deepEqual(requests, ['/v1/audio/speech', '/v1/audio/transcriptions']);
});
