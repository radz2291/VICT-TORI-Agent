import assert from 'node:assert/strict';
import test from 'node:test';
import { createHttpWorkspacePort, WorkspaceDisconnected } from '../../src/browser/http-port.ts';
import type { NativeConversationRequest } from '../../src/browser/port.ts';

const release = {
  applicationVersion: 'installed-release',
  selectionOccurrence: 'current-occurrence',
  conversationSourceDigest: 'source-digest',
};
const binding = { release, sessionId: 'thread-id', projectionRevision: 42 };
const send: NativeConversationRequest = {
  actionId: 'tori.conversation.send', text: 'Ask Tori', requestId: 'same-attempt', ...binding,
};
const stop: NativeConversationRequest = {
  actionId: 'tori.conversation.stop', runId: 'displayed-run', ...binding,
};

test('native Conversation uses the authenticated workspace transport without a legacy fallback', async t => {
  const posts: unknown[] = [];
  let nextStatus = 200;
  let responseBody:object = { revision:43 };
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/workspace');
    assert.equal(init.method, 'POST');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'same-origin');
    posts.push(JSON.parse(String(init.body)));
    return Response.json(responseBody, { status: nextStatus });
  });

  const dispatch = createHttpWorkspacePort().dispatchNativeConversation!;
  assert.deepEqual(await dispatch(send), { ok: true });
  nextStatus = 409;
  await assert.rejects(dispatch(stop), /Workspace request rejected/);
  const oneSend={...send,modelChoice:{id:'once.'+'b'.repeat(64),settingsRevision:22}};
  responseBody={error:'MODEL_CHOICE_UNAVAILABLE'};
  assert.deepEqual(await dispatch(oneSend),{ok:false,code:'MODEL_CHOICE_UNAVAILABLE'});
  nextStatus = 413;
  assert.deepEqual(await dispatch(send),{ok:false,code:'BODY_TOO_LARGE'});
  nextStatus = 401;
  await assert.rejects(dispatch(send), WorkspaceDisconnected);
  assert.deepEqual(posts, [
    { action: 'native-conversation', ...send },
    { action: 'native-conversation', ...stop },
    { action: 'native-conversation', ...oneSend },
    { action: 'native-conversation', ...send },
    { action: 'native-conversation', ...send },
  ]);
});