import assert from 'node:assert/strict';
import test from 'node:test';
import { CHATGPT_PLAN_PROVIDER, createChatGPTPlanModel } from '../../src/host/chatgpt-plan-model.ts';

const modelId = 'gpt-test';
const testToken = 'not-a-real-token';
const prompt = [
  { role: 'system', content: 'Use plain language.' },
  { role: 'user', content: [{ type: 'text', text: 'One?' }] },
  { role: 'assistant', content: [{ type: 'text', text: 'One.' }] },
  { role: 'user', content: [{ type: 'text', text: 'Two?' }] },
];
const created = { type: 'response.created', response: { model: modelId } };
const completed = { type: 'response.completed', response: {
  model: modelId, status: 'completed', usage: { input_tokens: 21, output_tokens: 4, output_tokens_details: { reasoning_tokens: 1 } },
} };
const text = (delta: string) => ({ type: 'response.output_text.delta', delta });

function sse(events: readonly unknown[]): Response {
  const raw = new TextEncoder().encode(': heartbeat\r\n\r\n' + events.map(value =>
    'data: ' + JSON.stringify(value) + '\r\n\r\n').join(''));
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      // Exercise arbitrary byte boundaries, including partial UTF-8 and CRLF.
      for (let index = 0; index < raw.length; index += 5) controller.enqueue(raw.slice(index, index + 5));
      controller.close();
    },
  }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

async function collect<T>(stream: ReadableStream<T>): Promise<T[]> {
  const reader = stream.getReader();
  const parts: T[] = [];
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) return parts;
      parts.push(next.value);
    }
  } finally { reader.releaseLock(); }
}

test('uses the fixed subscription endpoint and allows only text history in the open request', async () => {
  let calls = 0;
  const model = createChatGPTPlanModel({
    modelId, getAccessToken: async () => testToken,
    fetch: async (url, init) => {
      calls++;
      assert.equal(url, 'https://api.openai.com/v1/responses');
      assert.equal(init?.redirect, 'error');
      assert.equal(init?.credentials, 'omit');
      assert.equal(init?.method, 'POST');
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + testToken);
      assert.deepEqual(JSON.parse(String(init?.body)), {
        model: modelId, store: false, stream: true,
        input: [
          { role: 'developer', content: 'Use plain language.' },
          { role: 'user', content: 'One?' },
          { role: 'assistant', content: 'One.' },
          { role: 'user', content: 'Two?' },
        ],
      });
      return sse([
        created,
        { type: 'response.output_item.added', item: { type: 'reasoning', encrypted_content: 'opaque-canary' } },
        { type: 'response.reasoning_text.delta', delta: 'raw-canary' },
        { type: 'response.reasoning_summary_text.delta', delta: 'summary-canary-unqualified' },
        text('T'), text('wö.'), completed,
      ]);
    },
  });
  assert.equal(model.provider, CHATGPT_PLAN_PROVIDER);
  const call = { prompt, maxOutputTokens: 100, temperature: 0.8, headers: { 'x-untrusted': 'ignored' } };
  const result = await model.doStream(call);
  const parts = await collect(result.stream);
  assert.deepEqual(parts.map(value => value.type), [
    'stream-start', 'response-metadata', 'text-start', 'text-delta', 'text-delta', 'text-end', 'finish',
  ]);
  assert.doesNotMatch(JSON.stringify(parts), /canary|not-a-real-token/);
  const generated = await model.doGenerate(call);
  assert.deepEqual(generated.content, [{ type: 'text', text: 'Twö.' }]);
  assert.equal(generated.usage.outputTokens.text, 3);
  assert.equal(calls, 2);
});

test('rejects tools, non-text history and pre-aborted calls before resolving authorization', async () => {
  const client = createChatGPTPlanModel({
    modelId, getAccessToken: async () => assert.fail('Token resolver must remain untouched'),
    fetch: async () => assert.fail('No request may be made'),
  });
  await assert.rejects(client.doStream({ prompt, tools: [{ name: 'forbidden' }] }), /UNSUPPORTED/);
  await assert.rejects(client.doStream({ prompt: [{ role: 'tool', content: [] }] }), /UNSUPPORTED/);
  await assert.rejects(client.doStream({ prompt: [{ role: 'user', content: [{ type: 'file' }] }] }), /UNSUPPORTED/);
  await assert.rejects(client.doStream({ prompt, abortSignal: AbortSignal.abort(new Error('private reason')) }), /CANCELLED/);
});

test('sanitizes upstream error content and refuses unverified identity, tools and truncated streams', async () => {
  const client = (fetch: typeof globalThis.fetch) => createChatGPTPlanModel({ modelId, getAccessToken: async () => testToken, fetch });
  const failsWith = (code: string) => (error: unknown) =>
    error instanceof Error && error.message === 'TORI_CHATGPT_PLAN_' + code && error.cause === undefined;
  await assert.rejects(client(async () => { throw new Error('token or upstream details'); }).doStream({ prompt }), failsWith('FAILED'));
  await assert.rejects(client(async () => new Response('sensitive denial', { status: 401 })).doStream({ prompt }), failsWith('AUTH_REQUIRED'));
  for (const [events, code] of [
    [[{ type: 'response.created', response: { model: 'another-model' } }, text('private')], 'MODEL_MISMATCH'],
    [[created, { type: 'response.output_item.added', item: { type: 'function_call', arguments: 'private' } }], 'UNSUPPORTED'],
    [[created, { type: 'response.failed', response: { error: { message: 'private' } } }], 'FAILED'],
    [[created, text('Partial')], 'FAILED'],
  ] as const) {
    const stream = (await client(async () => sse(events)).doStream({ prompt })).stream;
    await assert.rejects(collect(stream), failsWith(code));
  }
});

test('Stop cancels the provider body and never finishes a pending response', async () => {
  const abort = new AbortController();
  let cancelled = false;
  let requestSignal: AbortSignal | null | undefined;
  const model = createChatGPTPlanModel({
    modelId, getAccessToken: async () => testToken,
    fetch: async (_url, init) => {
      requestSignal = init?.signal;
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          const initial = [created, text('Early')].map(value => 'data: ' + JSON.stringify(value) + '\n\n').join('');
          controller.enqueue(new TextEncoder().encode(initial));
        },
        cancel() { cancelled = true; },
      }), { headers: { 'Content-Type': 'text/event-stream' } });
    },
  });
  const stream = (await model.doStream({ prompt, abortSignal: abort.signal })).stream;
  const reader = stream.getReader();
  for (const type of ['stream-start', 'response-metadata', 'text-start', 'text-delta']) {
    assert.equal((await reader.read()).value?.type, type);
  }
  const pending = reader.read();
  abort.abort('private cancellation detail');
  await assert.rejects(pending, /TORI_CHATGPT_PLAN_CANCELLED/);
  assert.equal(requestSignal?.aborted, true);
  assert.equal(cancelled, true);
});


test('emits only allowlisted diagnostics for HTTP 200 provider failures', async () => {
  for (const [code, category] of [
    ['rate_limit_exceeded', 'RATE_LIMIT'],
    ['server_error', 'SERVER_ERROR'],
    ['subscription_sharing_usage_unavailable', 'PLAN_USAGE_UNAVAILABLE'],
    ['invalid_prompt', 'INVALID_PROMPT'],
    ['private-provider-canary', 'UNCLASSIFIED'],
  ]) {
    const diagnostics: string[] = [];
    const model = createChatGPTPlanModel({
      modelId, getAccessToken: async () => testToken,
      onDiagnostic: code => diagnostics.push(code),
      fetch: async () => sse([created, {
        type: 'response.failed', response: { error: { code, message: 'private-message-canary' } },
      }]),
    });
    const result = await model.doStream({ prompt });
    await assert.rejects(collect(result.stream), /^Error: TORI_CHATGPT_PLAN_FAILED$/);
    assert.deepEqual(diagnostics, [
      'TORI_PLAN_DISPATCH', 'TORI_PLAN_EVENT_STREAM',
      'TORI_PLAN_PROVIDER_' + category, 'TORI_CHATGPT_PLAN_FAILED',
    ]);
  }
});


test('classifies a malformed non-stream HTTP 200 response without exposing its contents', async () => {
  const diagnostics: string[] = [];
  const model = createChatGPTPlanModel({
    modelId, getAccessToken: async () => testToken,
    onDiagnostic: code => diagnostics.push(code),
    fetch: async () => new Response('private-canary', { headers: { 'Content-Type': 'application/json' } }),
  });
  await assert.rejects(model.doStream({ prompt }), /^Error: TORI_CHATGPT_PLAN_FAILED$/);
  assert.deepEqual(diagnostics, [
    'TORI_PLAN_DISPATCH', 'TORI_PLAN_NON_STREAM_JSON', 'TORI_PLAN_HTTP_200', 'TORI_CHATGPT_PLAN_FAILED',
  ]);
});


test('diagnostics distinguish confirmed completion, explicit incomplete and a stream ending early', async () => {
  const safeText = text('private-text-canary');
  for (const [events, terminal] of [
    [[created, safeText, completed], 'TORI_PLAN_RESPONSE_COMPLETED'],
    [[created, safeText, { type: 'response.incomplete', response: { reason: 'private-body' } }], 'TORI_PLAN_RESPONSE_INCOMPLETE'],
    [[created, safeText], 'TORI_PLAN_STREAM_ENDED_EARLY'],
  ] as const) {
    const diagnostics: string[] = [];
    const model = createChatGPTPlanModel({ modelId, getAccessToken: async () => testToken,
      onDiagnostic: code => diagnostics.push(code), fetch: async () => sse(events) });
    const result = await model.doStream({ prompt });
    if (terminal === 'TORI_PLAN_RESPONSE_COMPLETED') await collect(result.stream);
    else await assert.rejects(collect(result.stream), /^Error: TORI_CHATGPT_PLAN_FAILED$/);
    assert.deepEqual(diagnostics, [
      'TORI_PLAN_DISPATCH', 'TORI_PLAN_EVENT_STREAM', 'TORI_PLAN_TEXT_STARTED', terminal,
      ...(terminal === 'TORI_PLAN_RESPONSE_COMPLETED' ? [] : ['TORI_CHATGPT_PLAN_FAILED']),
    ]);
  }
});

test('recognizes a documented plan denial in bounded JSON but never treats it as a reply', async () => {
  const diagnostics: string[] = [];
  const model = createChatGPTPlanModel({
    modelId, getAccessToken: async () => testToken,
    onDiagnostic: code => diagnostics.push(code),
    fetch: async () => new Response(JSON.stringify({ error: {
      code: 'subscription_sharing_usage_limit_exceeded', message: 'private message canary',
      param: 'private parameter canary',
    } }), { headers: { 'Content-Type': 'application/json' } }),
  });
  await assert.rejects(model.doStream({ prompt }), /^Error: TORI_CHATGPT_PLAN_FAILED$/);
  assert.deepEqual(diagnostics, [
    'TORI_PLAN_DISPATCH', 'TORI_PLAN_NON_STREAM_JSON', 'TORI_PLAN_HTTP_200',
    'TORI_PLAN_PROVIDER_PLAN_LIMIT', 'TORI_CHATGPT_PLAN_FAILED',
  ]);
});

test('does not expose an oversized, ambiguous or unrecognized JSON error envelope', async () => {
  for (const [payload, category] of [
    [{ error: { code: 'private-code-canary' } }, 'TORI_PLAN_PROVIDER_UNCLASSIFIED'],
    [{ detail: 'private-detail-canary' }, undefined],
    [{ error: { code: 'subscription_sharing_invalid_user', message: 'a'.repeat(17_000) } }, undefined],
  ] as const) {
    const diagnostics: string[] = [];
    const model = createChatGPTPlanModel({
      modelId, getAccessToken: async () => testToken, onDiagnostic: code => diagnostics.push(code),
      fetch: async () => new Response(JSON.stringify(payload), {
        status: 403, headers: { 'Content-Type': 'application/problem+json' },
      }),
    });
    await assert.rejects(model.doStream({ prompt }), /^Error: TORI_CHATGPT_PLAN_AUTH_REQUIRED$/);
    assert.deepEqual(diagnostics, [
      'TORI_PLAN_DISPATCH', 'TORI_PLAN_HTTP_403', ...(category ? [category] : []),
      'TORI_CHATGPT_PLAN_AUTH_REQUIRED',
    ]);
  }
});

test('accepts untyped bodies only when the approved endpoint supplies a validated event stream', async () => {
  const diagnostics: string[] = [];
  const model = createChatGPTPlanModel({
    modelId, getAccessToken: async () => testToken,
    onDiagnostic: code => diagnostics.push(code),
    fetch: async () => new Response(sse([created, text('Live text'), completed]).body),
  });
  const result = await model.doGenerate({ prompt });
  assert.deepEqual(result.content, [{ type: 'text', text: 'Live text' }]);
  assert.deepEqual(diagnostics, [
    'TORI_PLAN_DISPATCH', 'TORI_PLAN_UNTYPED_STREAM', 'TORI_PLAN_UNTYPED_STREAM_VERIFIED',
    'TORI_PLAN_TEXT_STARTED', 'TORI_PLAN_RESPONSE_COMPLETED',
  ]);
});

test('rejects untyped HTML, JSON, an unframed prefix and an unverified model before text', async () => {
  const encoder = new TextEncoder();
  for (const [body, category] of [
    [encoder.encode('<html>Private-canary</html>'), 'HTML_LIKE'],
    [encoder.encode(JSON.stringify({ answer: 'Private-canary' })), 'JSON_LIKE'],
    [encoder.encode('unframed\n\ndata: ' + JSON.stringify(created) + '\n\n'), 'OTHER'],
    [new Uint8Array(), 'EMPTY'],
    [sse([completed]).body!, undefined],
    [sse([{ type: 'response.created', response: { model: 'unapproved' } }, text('Private-canary')]).body!, undefined],
  ] as const) {
    const diagnostics: string[] = [];
    const model = createChatGPTPlanModel({
      modelId, getAccessToken: async () => testToken, onDiagnostic: code => diagnostics.push(code),
      fetch: async () => new Response(body),
    });
    await assert.rejects(model.doGenerate({ prompt }), /^Error: TORI_CHATGPT_PLAN_(FAILED|MODEL_MISMATCH)$/);
    assert.ok(!diagnostics.includes('TORI_PLAN_TEXT_STARTED'));
    assert.ok(!diagnostics.includes('TORI_PLAN_UNTYPED_STREAM_VERIFIED'));
    if (category) assert.ok(diagnostics.includes('TORI_PLAN_UNTYPED_BODY_' + category));
    assert.doesNotMatch(diagnostics.join('\n'), /Private-canary/);
  }
});
