import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createDeterministicOfflineModel } from '@victframework/mastra';
import { openOwnerConfiguredNativeConversation } from '../../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../../src/host/workspace-projection.ts';

test('native conversation retains exact cutoff text and stock transcript label after full host reopen without redispatch', async t => {
  const tempRoot = realpathSync(tmpdir());
  const prefix = 'tori-cutoff-proof-';
  const directory = realpathSync(mkdtempSync(join(tempRoot, prefix)));
  t.after(async () => {
    assert.equal(dirname(directory), tempRoot);
    assert.ok(basename(directory).startsWith(prefix));
    assert.equal(realpathSync(directory), directory);
    // Retry transient Windows handle releases after the native host has closed.
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const vaultKey = randomBytes(32);
  const providerId = 'openai-chatgpt-plan';
  const modelId = 'gpt-cutoff-fixture';
  const partial = 'Partial café.  Exact second fragment.';
  const prompt = 'Test a provider output limit.';
  let dispatches = 0;
  const adapter = {
    routeId: 'chatgpt-plan', providerId, authorization: 'sign-in' as const, models: [{ id: modelId }],
    async probe() { return 'passed' as const; },
    prepare() {
      const base = createDeterministicOfflineModel({ script: { [prompt]: { kind: 'text', text: partial } } });
      return {
        ...base, provider: providerId, modelId, providerModelIdentity: providerId + '/' + modelId,
        async doStream(...args: Parameters<typeof base.doStream>) {
          dispatches++;
          const result = await base.doStream(...args);
          return { ...result, stream: result.stream.pipeThrough(new TransformStream({
            transform(part, out) {
              out.enqueue(part.type === 'finish' ? { ...part, finishReason: 'length' } : part);
            },
          })) };
        },
      };
    },
  };
  const open = () => openOwnerConfiguredNativeConversation({
    directory, vaultKey, adapters: [adapter], modeId: 'chat-only',
  });
  let runtime: Awaited<ReturnType<typeof open>> | undefined;
  try {
    runtime = await open();
    const settings = runtime.providerConnections;
    assert.ok(settings);
    const initial = await settings.view();
    const consented = await settings.recordConsentedConnection(initial.revision, {
      routeId: adapter.routeId, label: 'Synthetic provider cutoff', modelIds: [modelId], protectedGrant: 'synthetic-consent',
    });
    const connection = consented.connections.find(item => item.routeId === adapter.routeId);
    assert.ok(connection);
    const enabled = await settings.mutate({
      action: 'set-enabled', revision: consented.revision, connectionId: connection.id, enabled: true,
    });
    await settings.mutate({ action: 'set-default', revision: enabled.view.revision, selection: {
      connectionId: connection.id, modelId, modeId: 'chat-only', tools: [],
    } });
    const port = createWorkspacePorts(runtime, { installedConversation: runtime.installedConversation })('cutoff-first');
    const projection = (await port.read()).nativeConversation?.projection;
    assert.ok(projection);
    assert.equal(await port.dispatchInstalledConversation!({
      actionId: 'tori.conversation.send', requestId: randomUUID(), text: prompt, release: projection.release,
      sessionId: projection.sessionId, projectionRevision: projection.revision,
    }), true);
    const deadline = AbortSignal.timeout(10_000);
    let view = await port.read();
    while (view.run?.phase === 'running') {
      await delay(20, undefined, { signal: deadline });
      view = await port.read();
    }
    assert.equal(view.run?.phase, 'interrupted');
    assert.equal(view.messages.at(-1)?.text, partial);
    assert.equal(view.messages.at(-1)?.completion, 'provider-output-limit');
    await runtime.close();
    runtime = await open();
    const reopened = createWorkspacePorts(runtime, { installedConversation: runtime.installedConversation })('cutoff-reopened');
    const durable = await reopened.read();
    assert.equal(durable.run, null);
    assert.equal(durable.messages.at(-1)?.text, partial);
    assert.equal(durable.messages.at(-1)?.completion, 'provider-output-limit');
    const transcript = JSON.parse(durable.nativeConversation?.projection?.transcriptData ?? '{}');
    assert.deepEqual(transcript.messages.at(-1).events.map((event: { text: string }) => event.text),
      [partial, 'Partial reply · Provider output limit']);
    assert.equal(dispatches, 1);
  } finally {
    await runtime?.close();
    vaultKey.fill(0);
  }
});
