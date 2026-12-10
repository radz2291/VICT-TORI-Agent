/**
 * Bounded text-only ChatGPT plan model for VICT's native Mastra model factory.
 * The caller supplies an access-token resolver backed by app-specific consent.
 * No sign-in state, API keys, arbitrary destinations, or response logs live here.
 */
export const CHATGPT_PLAN_PROVIDER = 'openai-chatgpt-plan';
const endpoint = 'https://api.openai.com/v1/responses';
const maxFrame = 512 * 1024;
const maxAnswer = 128 * 1024;
const maxPrompt = 256 * 1024;
const maxEvents = 20_000;

type Role = 'developer' | 'user' | 'assistant';
type Message = { role: string; content: unknown };
type Call = {
  prompt: readonly Message[];
  tools?: readonly unknown[];
  toolChoice?: { type: string };
  responseFormat?: { type: string };
  abortSignal?: AbortSignal;
};
type Usage = {
  inputTokens: { total: number | undefined; noCache: number | undefined; cacheRead: number | undefined; cacheWrite: undefined };
  outputTokens: { total: number | undefined; text: number | undefined; reasoning: number | undefined };
};
type Part =
  | { type: 'stream-start'; warnings: [] }
  | { type: 'response-metadata'; modelId: string }
  | { type: 'text-start' | 'text-end'; id: string }
  | { type: 'text-delta'; id: string; delta: string }
  | { type: 'finish'; finishReason: 'stop'; usage: Usage };

type JsonObject = Record<string, unknown>;
const obj = (value: unknown): JsonObject | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined;
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
const fail = (code: 'UNSUPPORTED' | 'AUTH_REQUIRED' | 'FAILED' | 'CANCELLED' | 'MODEL_MISMATCH') =>
  new Error('TORI_CHATGPT_PLAN_' + code);
const abortIfNeeded = (signal: AbortSignal) => { if (signal.aborted) throw fail('CANCELLED'); };


const providerCategories = new Map([
  ['rate_limit_exceeded', 'RATE_LIMIT'], ['server_error', 'SERVER_ERROR'],
  ['invalid_prompt', 'INVALID_PROMPT'],
  ['subscription_sharing_user_not_eligible', 'PLAN_INELIGIBLE'],
  ['subscription_sharing_usage_limit_exceeded', 'PLAN_LIMIT'],
  ['subscription_sharing_usage_unavailable', 'PLAN_USAGE_UNAVAILABLE'],
  ['subscription_sharing_unsupported_capability', 'PLAN_UNSUPPORTED_INPUT'],
  ['subscription_sharing_route_not_supported', 'PLAN_UNSUPPORTED_ROUTE'],
  ['subscription_sharing_invalid_user', 'PLAN_INVALID_USER'],
  ['subscription_sharing_user_unavailable', 'PLAN_USER_UNAVAILABLE'],
  ['chatpass_v2_scope_not_authorized', 'PLAN_PERMISSION'],
  ['chatpass_v2_invalid_authorization_context', 'PLAN_PERMISSION'],
]);
const classify = (code: unknown) =>
  typeof code === 'string' ? providerCategories.get(code) ?? 'UNCLASSIFIED' : 'UNCLASSIFIED';

/** Inspect only small JSON error responses, with a fixed read deadline.
 * Never return body text, arbitrary fields, or exceptions from the provider. */
async function readPlanFailure(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(1_000)]);
  const stop = () => { void reader.cancel().catch(() => {}); };
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '';
  let size = 0;
  deadline.addEventListener('abort', stop, { once: true });
  try {
    while (!deadline.aborted) {
      const next = await reader.read();
      if (deadline.aborted) return undefined;
      if (next.done) {
        const parsed = obj(JSON.parse(buffer + decoder.decode()));
        const error = obj(parsed?.error);
        return error ? classify(error.code) : undefined;
      }
      size += next.value.byteLength;
      if (size > 16_384) return undefined;
      buffer += decoder.decode(next.value, { stream: true });
    }
  } catch {
    return undefined;
  } finally {
    deadline.removeEventListener('abort', stop);
    stop();
    reader.releaseLock();
  }
}
function textInput(call: Call): Array<{ role: Role; content: string }> {
  if (call.tools?.length || (call.toolChoice && !['auto', 'none'].includes(call.toolChoice.type)) ||
      (call.responseFormat && call.responseFormat.type !== 'text') ||
      !Array.isArray(call.prompt) || !call.prompt.length) throw fail('UNSUPPORTED');
  let size = 0;
  let hasUser = false;
  const input = call.prompt.map<{ role: Role; content: string }>(message => {
    const { role, content } = message;
    if (role !== 'system' && role !== 'user' && role !== 'assistant') throw fail('UNSUPPORTED');
    if (role === 'user') hasUser = true;
    const value = role === 'system' && typeof content === 'string'
      ? content
      : Array.isArray(content) && content.length
        ? content.map((part: unknown) => {
            const item = obj(part);
            if (!item || item.type !== 'text' || typeof item.text !== 'string') throw fail('UNSUPPORTED');
            return item.text;
          }).join('')
        : undefined;
    if (value === undefined || (size += value.length) > maxPrompt) throw fail('UNSUPPORTED');
    return { role: role === 'system' ? 'developer' as const : role, content: value };
  });
  if (!hasUser) throw fail('UNSUPPORTED');
  return input;
}

function usageFor(response: JsonObject): Usage {
  const raw = obj(response.usage);
  const input = count(raw?.input_tokens);
  const cached = count(obj(raw?.input_tokens_details)?.cached_tokens);
  const output = count(raw?.output_tokens);
  const reasoning = count(obj(raw?.output_tokens_details)?.reasoning_tokens);
  return {
    inputTokens: { total: input, noCache: input !== undefined && cached !== undefined && cached <= input ? input - cached : undefined, cacheRead: cached, cacheWrite: undefined },
    outputTokens: { total: output, text: output !== undefined && reasoning !== undefined && reasoning <= output ? output - reasoning : undefined, reasoning },
  };
}

/** Separate SSE framing from provider projection; never return an upstream event object. */
async function* frames(body: ReadableStream<Uint8Array>, signal: AbortSignal, onUntypedInvalid?: (category: 'EMPTY' | 'HTML_LIKE' | 'JSON_LIKE' | 'OTHER') => void): AsyncGenerator<JsonObject> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let data = '';
  let events = 0;
  let sawBytes = false;
  const invalid = (value: string) => {
    const prefix = value.trimStart().slice(0, 1);
    onUntypedInvalid?.(!sawBytes ? 'EMPTY'
      : prefix === '<' ? 'HTML_LIKE' : prefix === '{' || prefix === '[' ? 'JSON_LIKE' : 'OTHER');
  };
  const stop = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    for (;;) {
      abortIfNeeded(signal);
      const read = await reader.read();
      abortIfNeeded(signal);
      if (read.done) {
        if (events === 0) invalid(pending);
        break;
      }
      sawBytes ||= read.value.byteLength > 0;
      pending += decoder.decode(read.value, { stream: true });
      let newline: number;
      while ((newline = pending.indexOf('\n')) !== -1) {
        const line = pending.slice(0, newline).replace(/\r$/, '');
        pending = pending.slice(newline + 1);
        if (line.length > maxFrame || (onUntypedInvalid && line !== '' &&
            !/^(?::|(?:data|event|id|retry)(?::|$))/.test(line))) {
          invalid(line);
          throw fail('FAILED');
        }
        if (line === '') {
          if (!data) continue;
          const value = data.slice(0, -1);
          data = '';
          if (value === '[DONE]') return;
          if (++events > maxEvents) throw fail('FAILED');
          const payload = obj(JSON.parse(value));
          if (!payload) throw fail('FAILED');
          yield payload;
        } else if (line === 'data' || line.startsWith('data:')) {
          data += line.slice(5).replace(/^ /, '') + '\n';
          if (data.length > maxFrame) throw fail('FAILED');
        }
      }
      if (pending.length > maxFrame) throw fail('FAILED');
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
    reader.releaseLock();
  }
}

export function createChatGPTPlanModel(options: {
  readonly modelId: string;
  readonly getAccessToken: (signal?: AbortSignal) => Promise<string>;
  /** Trusted server injection for deterministic test transport; not caller-controlled. */
  readonly fetch?: typeof globalThis.fetch;
  readonly onDiagnostic?: (code:string)=>void;
}) {
  const { modelId, getAccessToken } = options;
  const request = options.fetch ?? globalThis.fetch;
  const report=(code:string)=>{try{options.onDiagnostic?.(code);}catch{/* diagnostics do not affect controls */}};
  const safeCode=(error:unknown)=>error instanceof Error && /^TORI_CHATGPT_PLAN_(UNSUPPORTED|AUTH_REQUIRED|FAILED|CANCELLED|MODEL_MISMATCH)$/.test(error.message)
    ? error.message : 'TORI_CHATGPT_PLAN_FAILED';
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(modelId)) throw fail('UNSUPPORTED');

  async function open(call: Call): Promise<{ stream: ReadableStream<Part> }> {
    const input = textInput(call);
    const controller = new AbortController();
    const signal = call.abortSignal ? AbortSignal.any([controller.signal, call.abortSignal]) : controller.signal;
    abortIfNeeded(signal);
    let token: string;
    try {
      token = await getAccessToken(signal);
      if (typeof token !== 'string' || !/^[a-zA-Z0-9._~+\/=-]{1,16384}$/.test(token)) throw fail('AUTH_REQUIRED');
    } catch {
      if (signal.aborted) throw fail('CANCELLED');
      throw fail('AUTH_REQUIRED');
    }
    abortIfNeeded(signal);

    let response: Response;
    try {
      report("TORI_PLAN_DISPATCH");
      response = await request(endpoint, {
        method: 'POST',
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ model: modelId, store: false, stream: true, input }),
        signal,
      });
    } catch {
      if (signal.aborted) throw fail('CANCELLED');
      throw fail('FAILED');
    } finally {
      token = '';
    }
    const contentType = response.headers.get('content-type') ?? '';
    const declaredSse = /^text\/event-stream(?:\s*;|$)/i.test(contentType);
    // Some transports omit a response's Content-Type. Only this fixed HTTPS
    // route can qualify by protocol, and a declared non-SSE type still fails.
    const undeclaredSse = contentType === '';
    if (!response.ok || !response.body || (!declaredSse && !undeclaredSse)) {
      if (response.ok) {
        const category = !response.body ? 'NO_BODY'
          : /^application\/(?:json|problem\+json)(?:\s*;|$)/i.test(contentType) ? 'JSON'
          : /^text\/html(?:\s*;|$)/i.test(contentType) ? 'HTML'
          : !contentType ? 'MISSING_TYPE' : 'OTHER';
        report('TORI_PLAN_NON_STREAM_' + category);
      }
      report("TORI_PLAN_HTTP_" + response.status);

      if (response.body && /^application\/(?:json|problem\+json)(?:\s*;|$)/i.test(contentType)) {
        const category = await readPlanFailure(response.body, signal);
        if (category) report('TORI_PLAN_PROVIDER_' + category);
      } else {
        void response.body?.cancel().catch(() => {});
      }
      abortIfNeeded(signal);
      if (response.status === 401 || response.status === 403) throw fail('AUTH_REQUIRED');
      throw fail('FAILED');
    }
    report(undeclaredSse ? 'TORI_PLAN_UNTYPED_STREAM' : 'TORI_PLAN_EVENT_STREAM');
    const source = response.body;

    async function* project(): AsyncGenerator<Part> {
      yield { type: 'stream-start', warnings: [] };
      let hasModel = false;
      let textStarted = false;
      let size = 0;
      const id = 'reply';
      for await (const event of frames(source, signal, undeclaredSse ? category => report('TORI_PLAN_UNTYPED_BODY_' + category) : undefined)) {
        if (undeclaredSse && !hasModel && event.type !== 'response.created' &&
            event.type !== 'response.failed' && event.type !== 'error') throw fail('FAILED');
        abortIfNeeded(signal);
        const item = obj(event.item);
        if (event.type === 'response.output_item.added' && item?.type !== 'message' && item?.type !== 'reasoning') {
          throw fail('UNSUPPORTED');
        }
        if (event.type === 'response.created' || event.type === 'response.completed') {
          const row = obj(event.response);
          if (!row || row.model !== modelId) throw fail('MODEL_MISMATCH');
          if (!hasModel) {
            hasModel = true;
            if (undeclaredSse) report('TORI_PLAN_UNTYPED_STREAM_VERIFIED');
            yield { type: 'response-metadata', modelId };
          }
          if (event.type === 'response.completed') {
            if (row.status !== 'completed' || !textStarted) throw fail('FAILED');
            report('TORI_PLAN_RESPONSE_COMPLETED');
            yield { type: 'text-end', id };
            yield { type: 'finish', finishReason: 'stop', usage: usageFor(row) };
            return;
          }
        }
        if (event.type === 'response.failed' || event.type === 'error') {
          const error = obj(obj(event.response)?.error) ?? obj(event.error) ?? event;
          const category = classify(error.code);
          report('TORI_PLAN_PROVIDER_' + category);
          throw fail('FAILED');
        }
        if (event.type === 'response.incomplete') {
          report('TORI_PLAN_RESPONSE_INCOMPLETE');
          throw fail('FAILED');
        }
        if (
            event.type === 'response.refusal.delta' || event.type === 'response.refusal.done') throw fail('FAILED');
        if (event.type === 'response.output_text.delta') {
          if (!hasModel || typeof event.delta !== 'string' || (size += event.delta.length) > maxAnswer) throw fail('FAILED');
          if (!event.delta) continue;
          if (!textStarted) {
            textStarted = true;
            report('TORI_PLAN_TEXT_STARTED');
            yield { type: 'text-start', id };
          }
          yield { type: 'text-delta', id, delta: event.delta };
        }
        // Reasoning, raw events, opaque metadata and errors are never projected.
      }
      report('TORI_PLAN_STREAM_ENDED_EARLY');
      throw fail('FAILED');
    }

    const events = project();
    return {
      stream: new ReadableStream<Part>({
        async pull(out) {
          try {
            abortIfNeeded(signal);
            const next = await events.next();
            abortIfNeeded(signal);
            if (next.done) out.close();
            else out.enqueue(next.value);
          } catch (error) {
            controller.abort();
            await events.return(undefined).catch(() => {});
            await source.cancel().catch(() => {});
            const code=safeCode(error);
            report(code);
            out.error(new Error(code));
          }
        },
        async cancel() {
          controller.abort();
          await events.return(undefined).catch(() => {});
          await source.cancel().catch(() => {});
        },
      }),
    };
  }

  async function start(call:Call) {
    try { return await open(call); }
    catch(error) { const code=safeCode(error); report(code); throw new Error(code); }
  }

  return Object.freeze({
    specificationVersion: 'v2' as const,
    provider: CHATGPT_PLAN_PROVIDER,
    modelId,
    supportedUrls: {},
    doStream: start,
    async doGenerate(call: Call) {
      const reader = (await start(call)).stream.getReader();
      let answer = '';
      try {
        for (;;) {
          const next = await reader.read();
          if (next.done) throw fail('FAILED');
          const part = next.value;
          if (part.type === 'text-delta') answer += part.delta;
          if (part.type === 'finish') return {
            content: [{ type: 'text' as const, text: answer }],
            usage: part.usage,
            finishReason: part.finishReason,
            warnings: [],
          };
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    },
  });
}
