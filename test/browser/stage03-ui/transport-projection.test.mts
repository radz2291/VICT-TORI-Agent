import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSceneReviewBundle } from '../../../extensions/scene-review/browser/scene-review-http-port.ts';

function bundle() {
  const release = { applicationVersion: 'review-test', selectionOccurrence: 'selection-test', uiSourceDigest: 'digest-test' };
  return {
    release,
    document: {
      release: { ...release },
      plan: {
        schema: 'vict.ui-render-plan@1', documentId: 'tori.scene-review.run', revision: '2',
        sourceDigest: release.uiSourceDigest, structure: [], diagnostics: [], extensions: [],
      },
      localState: {},
    },
    projection: {
      sessionId: 'session-a', canStart: false, canStop: false,
      run: { id: 'run-a', state: 'waiting' },
      question: {
        id: 'question-a', revision: 1, title: 'Review the existing shot?',
        expiresAt: '2026-12-10T12:00:00.000Z',
        options: [{ id: 'keep', label: 'Keep' }, { id: 'change', label: 'Change' }],
      },
    },
  };
}

test('read projection remains bound to selected release and active session', () => {
  const candidate = bundle();
  assert.equal(parseSceneReviewBundle(candidate, 'session-a'), candidate);
  assert.equal(parseSceneReviewBundle(candidate, 'session-b'), undefined);
  candidate.document.release.selectionOccurrence = 'obsolete';
  assert.equal(parseSceneReviewBundle(candidate, 'session-a'), undefined);
});

test('malformed and mismatched questions are not rendered', () => {
  const wrongRun = bundle();
  wrongRun.projection.run.state = 'completed';
  assert.equal(parseSceneReviewBundle(wrongRun, 'session-a'), undefined);
  const duplicate = bundle();
  duplicate.projection.question.options[1].id = duplicate.projection.question.options[0].id;
  assert.equal(parseSceneReviewBundle(duplicate, 'session-a'), undefined);
  const badRevision = bundle();
  badRevision.projection.question.revision = 0;
  assert.equal(parseSceneReviewBundle(badRevision, 'session-a'), undefined);
});

test('completed and expired snapshots need no stale question', () => {
  for (const state of ['completed', 'expired', 'unavailable'] as const) {
    const candidate = bundle();
    const { question: _discard, ...projection } = candidate.projection;
    const selected = { ...candidate, projection: { ...projection, run: { id: 'run-a', state } } };
    assert.equal(parseSceneReviewBundle(selected, 'session-a'), selected);
  }
});

test('Stop affordance requires the exact live draft, never a pending question', () => {
  const candidate = bundle();
  const running = { originRunId: 'run-a', status: 'running', turnId: 'turn-a', canStart: false, canStop: true };
  assert.equal(parseSceneReviewBundle({ ...candidate, projection: { ...candidate.projection, draft: running } }, 'session-a'), undefined);
  const { question: _discard, ...projection } = candidate.projection;
  const eligible = { ...candidate, projection: { ...projection, run: { id: 'run-a', state: 'completed' }, draft: running } };
  assert.equal(parseSceneReviewBundle(eligible, 'session-a'), eligible);
  assert.equal(parseSceneReviewBundle({ ...eligible, projection: { ...eligible.projection, draft: { ...running, turnId: undefined } } }, 'session-a'), undefined);
});
