import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { MemoryLibSQL } from '@mastra/libsql';
import {
  createDedicatedMastraStore, MastraMemoryService, VictNativeMemoryError,
} from '@victframework/mastra';

test('installed managed Observation/Reflection refuses the ordinary local store before any egress or governed work', async (t) => {
  const directory = await mkdtemp(join(await realpath(tmpdir()), 'tori-local-memory-boundary-'));
  let factoryCalls = 0;
  let governedCalls = 0;
  let fetchCalls = 0;
  t.mock.method(globalThis, 'fetch', async () => { fetchCalls++; throw Error('No external calls'); });
  const local = await createDedicatedMastraStore({
    dataDir: directory,
    experimentalConversationBranches: true,
    retention: { messagesMaxAgeMs: 60_000, threadsMaxAgeMs: 60_000, spansMaxAgeMs: 60_000 },
  });
  try {
    const domain = await local.store.getStore('memory');
    assert(domain instanceof MemoryLibSQL);
    assert.equal(domain.supportsObservationalMemory, true);
    const options = {
      store: local.store,
      actorId: 'fictional-owner',
      get config(): never { assert.fail('Local rejection must precede model configuration'); },
      modelFactory() { factoryCalls++; assert.fail('No model may resolve'); },
      async governedWrite<T>(): Promise<T> { governedCalls++; assert.fail('No governed work may start'); },
    };
    // The normal TypeScript constructor excludes local stores; validate its runtime refusal too.
    assert.throws(
      () => new MastraMemoryService(options as unknown as ConstructorParameters<typeof MastraMemoryService>[0]),
      (error: unknown) => error instanceof VictNativeMemoryError && error.code === 'VICT_MEMORY_CONFIG_INVALID',
    );
    assert.deepEqual({ factoryCalls, governedCalls, fetchCalls }, { factoryCalls: 0, governedCalls: 0, fetchCalls: 0 });
  } finally {
    await local.close();
    await rm(directory, { recursive: true, force: true });
  }
});
