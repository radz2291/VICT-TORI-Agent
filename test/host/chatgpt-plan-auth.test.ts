import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createChatGptPlanAuth } from '../../src/host/chatgpt-plan-auth.ts';

const hostId = 'urn:uuid:d2b6f5aa-edee-4b10-bf47-1e23a76a12cb';
const redirectUri = 'http://127.0.0.1:14555/auth/callback';
const issuer = 'https://auth.openai.com';
const clientId = 'oaiapp_test-fixture';
const account = 'fixture-owner';
const scope = 'resource.invoke chatgpt.tokens.use.direct openid';
const { publicKey, privateKey } = await generateKeyPair('RS256');
const { privateKey: untrustedPrivateKey } = await generateKeyPair('RS256');
const signingJwk = { ...(await exportJWK(publicKey)), kid: 'local-fixture', alg: 'RS256' };

function fixture(config: { scope?: string; issuer?: string; audience?: string; nonce?: string; subject?: string; expired?: boolean; networkFailure?: boolean; badSignature?: boolean; futureIssued?: boolean } = {}) {
  let clock = 1_800_000_000_000;
  const calls: { url: string; init?: RequestInit }[] = [];
  let authorization: URL;
  const net: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === issuer + '/.well-known/jwks.json') return Response.json({ keys: [signingJwk] });
    assert.equal(url, issuer + '/api/accounts/oauth/token');
    if (config.networkFailure) throw new Error('raw-secret-canary');
    const issued = Math.floor(clock / 1000);
    const id_token = await new SignJWT({ nonce: config.nonce ?? authorization.searchParams.get('nonce') })
      .setProtectedHeader({ alg: 'RS256', kid: 'local-fixture' })
      .setIssuer(config.issuer ?? issuer)
      .setAudience(config.audience ?? clientId)
      .setSubject(config.subject ?? account)
      .setIssuedAt(issued + (config.futureIssued ? 30 : 0))
      .setExpirationTime(issued + (config.expired ? -60 : 60))
      .sign(config.badSignature ? untrustedPrivateKey : privateKey);
    return Response.json({ id_token, access_token: 'synthetic-access', refresh_token: 'synthetic-refresh',
      token_type: 'Bearer', expires_in: 60, scope: config.scope ?? scope });
  };
  const auth = createChatGptPlanAuth({ fetch: net, now: () => clock });
  function start(registration?: { clientId: string; subject: string }) {
    const attempt = auth.start({ hostId, redirectUri, registration });
    authorization = new URL(attempt.authorizationUrl);
    function callback(values: Record<string, string | null> = {}) {
      const url = new URL(redirectUri);
      const params = { code: 'fake-code', client_id: clientId, state: authorization.searchParams.get('state'), ...values };
      for (const [key, value] of Object.entries(params)) if (value !== null) url.searchParams.set(key, value);
      return url.href;
    }
    return { attempt, authorization, callback };
  }
  return { calls, start, auth, advance: (ms: number) => { clock += ms; } };
}

test('dynamic registration exchanges one code with exact loopback port and the PKCE verifier', async () => {
  const fx = fixture();
  const { attempt, authorization, callback } = fx.start();
  assert.equal(authorization.origin, issuer);
  assert.equal(authorization.searchParams.get('client_id'), 'dynamic_agent_client');
  assert.equal(authorization.searchParams.get('agent_name_hint'), 'Tori');
  assert.equal(authorization.searchParams.get('ext_agent_host_id'), hostId);
  assert.equal(authorization.searchParams.get('redirect_uri'), redirectUri);
  const answer = await attempt.complete(callback());
  assert.equal(answer.clientId, clientId);
  assert.equal(answer.subject, account);
  assert.equal(answer.accessToken, 'synthetic-access');
  assert.equal(answer.expiresAt, 1_800_000_060_000);
  assert.deepEqual(answer.scopes, scope.split(' '));
  const req = fx.calls[0]?.init;
  const body = req?.body as URLSearchParams;
  assert.equal(body.get('client_id'), clientId);
  assert.equal(body.get('redirect_uri'), redirectUri);
  assert.equal(body.get('resource'), 'https://api.openai.com/v1');
  assert.equal(req?.redirect, 'error');
  assert.equal(authorization.searchParams.get('code_challenge'), createHash('sha256')
    .update(body.get('code_verifier') ?? '').digest('base64url'));
  await assert.rejects(attempt.complete(callback()), { code: 'ATTEMPT_CLOSED' });
  assert.equal(fx.calls.length, 2);
});

test('wrong state, duplicate fields, foreign callback and denial cannot exchange a code', async () => {
  const fx = fixture();
  const { attempt, callback } = fx.start();
  await assert.rejects(attempt.complete(callback({ state: 'incorrect' })), { code: 'INVALID_CALLBACK' });
  await assert.rejects(attempt.complete(callback() + '&code=another'), { code: 'INVALID_CALLBACK' });
  await assert.rejects(attempt.complete(callback().replace(':14555', ':14556')), { code: 'INVALID_CALLBACK' });
  await assert.rejects(attempt.complete(callback({ error: 'access_denied', code: null })), { code: 'CONSENT_DENIED' });
  await assert.rejects(attempt.complete(callback()), { code: 'ATTEMPT_CLOSED' });
  assert.equal(fx.calls.length, 0);
});

test('issued client is required and a returning client cannot be silently replaced', async () => {
  const fx = fixture();
  const first = fx.start();
  await assert.rejects(first.attempt.complete(first.callback({ client_id: null })), { code: 'REGISTRATION_INCOMPLETE' });
  const denied = fx.start({ clientId, subject: account });
  await assert.rejects(denied.attempt.complete(denied.callback({ client_id: 'oaiapp_wrong' })), { code: 'INVALID_CALLBACK' });
  assert.equal(fx.calls.length, 0);
  const allowed = fx.start({ clientId, subject: account });
  assert.equal(allowed.authorization.searchParams.get('client_id'), clientId);
  assert.equal(allowed.authorization.searchParams.has('agent_name_hint'), false);
  assert.equal((await allowed.attempt.complete(allowed.callback({ client_id: null }))).subject, account);
});

test('valid identity alone and callback scopes do not authorize inference', async () => {
  const fx = fixture({ scope: 'openid resource.invoke' });
  const { attempt, callback } = fx.start();
  await assert.rejects(attempt.complete(callback({ scope })), { code: 'PLAN_NOT_GRANTED' });
});

test('signed JWT must match nonce, issuer, registered client and selected account', async () => {
  for (const options of [{ nonce: 'not-the-generated-nonce' }, { audience: 'oaiapp_other' },
    { issuer: 'https://example.invalid' }, { expired: true }, { subject: 'a-different-account' },
    { badSignature: true }, { futureIssued: true }]) {
    const { attempt, callback } = fixture(options).start({ clientId, subject: account });
    await assert.rejects(attempt.complete(callback()), { code: 'IDENTITY_INVALID' });
  }
});

test('times out or cancels attempts and sanitizes network errors', async () => {
  const fx = fixture({ networkFailure: true });
  const failed = fx.start();
  await assert.rejects(failed.attempt.complete(failed.callback()), { message: 'EXCHANGE_FAILED' });
  const cancelled = fx.start();
  cancelled.attempt.cancel();
  await assert.rejects(cancelled.attempt.complete(cancelled.callback()), { code: 'ATTEMPT_CLOSED' });
  const expired = fx.start();
  fx.advance(600_001);
  await assert.rejects(expired.attempt.complete(expired.callback()), { code: 'ATTEMPT_CLOSED' });
  assert.equal(fx.calls.length, 1);
  assert.throws(() => fx.auth.start({ hostId, redirectUri: 'http://localhost:14555/auth/callback' }),
    { code: 'INVALID_ATTEMPT' });
});
