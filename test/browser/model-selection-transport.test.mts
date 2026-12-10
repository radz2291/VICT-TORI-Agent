import assert from 'node:assert/strict';
import test from 'node:test';
import { createHttpWorkspacePort } from '../../src/browser/http-port.ts';

test('model choice carries exact settings revision and does not block a scoped Stop', async t => {
  const requests: unknown[] = [];
  let releaseModelResponse!: (result: Response) => void;
  const heldResponse = new Promise<Response>(resolve => { releaseModelResponse = resolve; });
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/workspace');
    assert.equal(init.credentials, 'same-origin');
    const body = JSON.parse(String(init.body));
    requests.push(body);
    if (body.action === 'select-model') return heldResponse;
    return Response.json({ revision: 9 });
  });

  const port = createHttpWorkspacePort();
  const selecting = port.selectModel!('eligible-model', 6);
  await port.dispatchNativeConversation!({
    actionId: 'tori.conversation.stop',
    release: { applicationVersion: 'release', selectionOccurrence: 'current', conversationSourceDigest: 'digest' },
    sessionId: 'session', projectionRevision: 8, runId: 'displayed-run',
  });
  releaseModelResponse(Response.json({ error: 'conflict' }, { status: 409 }));
  await assert.rejects(selecting, /Workspace request rejected/);
  assert.deepEqual(requests[0], { action: 'select-model', modelId: 'eligible-model', settingsRevision: 6 });
  assert.equal((requests[1] as { runId: string }).runId, 'displayed-run');
});