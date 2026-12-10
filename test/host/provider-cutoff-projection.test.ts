import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import type { AgentTurnRecord } from '@victframework/runtime';
import { createWorkspacePorts, type WorkspaceRuntime } from '../../src/host/workspace-projection.ts';

test('only an exact VICT cutoff receipt is labeled interrupted; Stop and other failures stay distinct', async () => {
  for (const [status, errorCode, expected] of [
    ['failed', 'VICT_AGENT_PROVIDER_OUTPUT_LIMIT', 'interrupted'],
    ['failed', 'VICT_AGENT_TURN_FAILED', 'failed'],
    ['cancelled', undefined, 'cancelled'],
  ] as const) {
    const turn = {
      turnId: 'turn-1', streamId: 'stream-1', threadId: 'thread-1',
      actorId: 'owner', status: 'running', errorCode: undefined,
    } as AgentTurnRecord;
    const history = [{ id: 'user-1', role: 'user', text: 'Test cutoff' },
      ...(expected === 'interrupted' ? [{ id: 'assistant-1', role: 'assistant', text: 'Partial output.' }] : []),
    ] as Awaited<ReturnType<WorkspaceRuntime['history']>>;
    let dispatches = 0;
    let settle!: (record: AgentTurnRecord) => void;
    const runtime: WorkspaceRuntime = {
      agents: [{ id: 'agent-1', title: 'Agent' }],
      sessions: () => [{ id: 'session-1', title: 'Session', profileId: 'agent-1' }],
      hub: { subscribe: async () => {}, unsubscribe() {} } as unknown as WorkspaceRuntime['hub'],
      history: async () => dispatches > 0 ? history : [],
      start: async () => {
        dispatches += 1;
        return { turn, outcomePromise: new Promise(resolve => { settle = resolve; }) };
      },
      stop: async () => {},
    };
    const ports = createWorkspacePorts(runtime);
    const first = ports('one');
    await first.send('Test cutoff');
    settle({ ...turn, status, errorCode });
    await setImmediate();
    assert.equal((await first.read()).run?.phase, expected);
    assert.deepEqual((await ports('reconnected').read()).messages, history);
    assert.equal(dispatches, 1);
  }
});
