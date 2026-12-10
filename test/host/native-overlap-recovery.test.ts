import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { AgentTurnService } from '@victframework/control';
import { authenticatedActorContext } from '@victframework/runtime';
import { createSqliteAgentControlStores } from '@victframework/store-sqlite';
import { openNativeFixture } from '../../src/host/native-fixture.ts';

function fixtureReadActor(actorId: string) {
  return authenticatedActorContext({ actorId, status: 'active', roles: [], scopes: ['run.read'], createdAt: Date.now() }, actorId);
}

test('overlapping native turns deny foreign inspection and retain separate terminal evidence after restart', async () => {
  const base = join(process.cwd(), 'var');
  mkdirSync(base, { recursive: true });
  const directory = mkdtempSync(join(base, 'overlap-recovery-proof-'));
  const vaultKey = randomBytes(32);
  const ready = Promise.withResolvers<void>();
  const release = new AbortController();
  const entered = new Map<string, AbortSignal>();
  const options = { directory, vaultKey };
  const first = await openNativeFixture({
    ...options,
    async beforeStream(profileId, signal) {
      assert.ok(signal, 'Mastra must deliver the native cancellation signal');
      entered.set(profileId, signal);
      if (entered.size === 2) ready.resolve();
      try {
        await delay(12_000, undefined, { signal: AbortSignal.any([signal, release.signal]) });
        assert.fail('The test did not release the fixture in time');
      } catch (error) {
        signal.throwIfAborted();
        if (!release.signal.aborted) throw error;
      }
    },
  });
  const [primary, reviewer] = first.sessions();
  assert.ok(primary && reviewer);
  const primaryInput = 'Synthetic only: primary context 286.';
  const reviewerInput = 'Synthetic only: reviewer context 539.';
  const dbPath = join(directory, 'fixture-control.sqlite');
  let saved!: { ownerId: string; cancelledId: string; completedId: string; cancelledStreamId: string; completedStreamId: string };
  let beforeRestart!: { primary: Awaited<ReturnType<typeof first.history>>; reviewer: Awaited<ReturnType<typeof first.history>> };
  try {
    try {
      const [a, b] = await Promise.all([
        first.start(primary.id, primaryInput),
        first.start(reviewer.id, reviewerInput),
      ]);
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          ready.promise,
          new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('No overlap at Mastra dispatch')), 8_000); }),
        ]);
      } finally { clearTimeout(timeout); }

      assert.notEqual(a.turn.threadId, b.turn.threadId);
      assert.notEqual(a.turn.streamId, b.turn.streamId);
      assert.equal(a.turn.admission?.applicationReleaseVersion, b.turn.admission?.applicationReleaseVersion);
      assert.notEqual(a.turn.admission?.agentProfileVersion, b.turn.admission?.agentProfileVersion);

      // Hit the installed control package's actual authorization path while both runs are
      // blocked inside their Mastra models. The foreign actor has run.read, but owns neither.
      const observer = createSqliteAgentControlStores({ path: dbPath });
      try {
        const foreignId = 'tori.overlap.foreign-reader';
        // The SQLite adapter uses a per-instance actor directory; simulate authenticated fixture actors.
        const foreign = fixtureReadActor(foreignId);
        const owner = fixtureReadActor(a.turn.actorId);
        assert.ok(foreign && owner);
        const control = new AgentTurnService({ stores: observer });
        for (const id of [a.turn.turnId, b.turn.turnId]) {
          assert.equal((await control.getTurn(owner, id)).status, 'running');
          await assert.rejects(control.getTurn(foreign, id), { code: 'VICT_TURN_ACTOR_MISMATCH' });
        }
      } finally { observer.close(); }

      await assert.rejects(first.stop(reviewer.id, a.turn.turnId), /TORI_FIXTURE_SCOPE_DENIED/);
      assert.equal(entered.get(primary.profileId)?.aborted, false);
      assert.equal(entered.get(reviewer.profileId)?.aborted, false);

      await first.stop(primary.id, a.turn.turnId);
      assert.equal((await a.outcomePromise).status, 'cancelled');
      assert.equal(entered.get(primary.profileId)?.aborted, true);
      assert.equal(entered.get(reviewer.profileId)?.aborted, false);
      release.abort();
      assert.equal((await b.outcomePromise).status, 'completed');

      beforeRestart = { primary: await first.history(primary.id), reviewer: await first.history(reviewer.id) };
      assert.deepEqual(beforeRestart.primary.map(m => [m.role, m.text]), [['user', primaryInput]]);
      assert.deepEqual(beforeRestart.reviewer.map(m => m.role), ['user', 'assistant']);
      assert.equal(beforeRestart.reviewer[0]?.text, reviewerInput);
      assert.match(beforeRestart.reviewer[1]?.text ?? '', /^Reviewer received/);
      saved = {
        ownerId: a.turn.actorId, cancelledId: a.turn.turnId, completedId: b.turn.turnId,
        cancelledStreamId: a.turn.streamId, completedStreamId: b.turn.streamId,
      };
    } finally {
      release.abort();
      await first.close();
    }

    const reopened = await openNativeFixture({
      ...options,
      async beforeStream() { assert.fail('Reopening history must not dispatch a model'); },
    });
    try {
      assert.deepEqual(reopened.sessions(), [primary, reviewer]);
      assert.deepEqual(await reopened.history(primary.id), beforeRestart.primary);
      assert.deepEqual(await reopened.history(reviewer.id), beforeRestart.reviewer);
      const ledger = createSqliteAgentControlStores({ path: dbPath });
      try {
        const owner = fixtureReadActor(saved.ownerId);
        assert.ok(owner);
        const control = new AgentTurnService({ stores: ledger });
        const cancelled = await control.getTurn(owner, saved.cancelledId);
        const completed = await control.getTurn(owner, saved.completedId);
        assert.equal(cancelled.status, 'cancelled');
        assert.equal(completed.status, 'completed');
        assert.equal(cancelled.streamId, saved.cancelledStreamId);
        assert.equal(completed.streamId, saved.completedStreamId);
        for (const [turn, terminal] of [[cancelled, 'response.cancelled'], [completed, 'response.completed']] as const) {
          const frames = await ledger.streamLedger.listEventsFrom(turn.streamId, 0);
          assert.ok(frames.length > 0);
          assert.ok(frames.every((frame, i) => frame.streamId === turn.streamId && frame.seq > (frames[i - 1]?.seq ?? 0)));
          const oppositeContext = turn === cancelled ? reviewerInput : primaryInput;
          assert.ok(frames.every(frame => !frame.payload.includes(oppositeContext)));
          assert.deepEqual(frames.filter(frame => /^response\.(completed|cancelled|failed)$/.test(frame.kind)).map(frame => frame.kind), [terminal]);
          if (turn === cancelled) assert.ok(!frames.some(frame => frame.kind === 'text.delta'));
        }
      } finally { ledger.close(); }
    } finally { await reopened.close(); }
  } finally { vaultKey.fill(0); }
});
