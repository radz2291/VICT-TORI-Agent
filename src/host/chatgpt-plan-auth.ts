import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';

const issuer = 'https://auth.openai.com';
const authorizationEndpoint = issuer + '/api/accounts/authorize';
const tokenEndpoint = issuer + '/api/accounts/oauth/token';
const jwksEndpoint = issuer + '/.well-known/jwks.json';
const resource = 'https://api.openai.com/v1';
const planScope = 'chatgpt.tokens.use.direct';
const invokeScope = 'resource.invoke';
const initialClient = 'dynamic_agent_client';
const authorizationLifetimeMs = 10 * 60 * 1000;
const accountId = /^oaiapp_[a-zA-Z0-9_-]{1,240}$/;
const hostUrn = /^urn:uuid:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

type Failure = 'INVALID_ATTEMPT' | 'INVALID_CALLBACK' | 'ATTEMPT_CLOSED' | 'CONSENT_DENIED' |
  'REGISTRATION_INCOMPLETE' | 'EXCHANGE_FAILED' | 'IDENTITY_INVALID' | 'PLAN_NOT_GRANTED';

export class ChatGptPlanAuthError extends Error {
  readonly code: Failure;
  constructor(code: Failure) {
    super(code);
    this.code = code;
    this.name = 'ChatGptPlanAuthError';
  }
}

export interface PlanRegistration {
  readonly clientId: string;
  readonly subject: string;
}

export interface PlanCredentials extends PlanRegistration {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly expiresAt: number;
  readonly scopes: readonly string[];
}

export interface ChatGptPlanAttempt {
  /** Navigate only the owner to this URL. Never include it in logs or receipts. */
  readonly authorizationUrl: string;
  /** Only the same local host that initiated the attempt may complete it. */
  complete(callbackUrl: string): Promise<PlanCredentials>;
  cancel(): void;
}

const fail = (code: Failure): never => { throw new ChatGptPlanAuthError(code); };
const secret = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 16384 && /^[!-~]+$/.test(value);
const randomPart = () => randomBytes(32).toString('base64url');
const equal = (expected: string, supplied: string | null) => {
  if (supplied === null || supplied.length !== expected.length || !/^[A-Za-z0-9_-]+$/.test(supplied)) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(supplied));
};

function callbackUri(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { return fail('INVALID_ATTEMPT'); }
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/auth\/callback$/.test(value) || url.href !== value)
    return fail('INVALID_ATTEMPT');
  return url;
}

/**
 * Local app authorization only. The trusted host owns the stable host UUID,
 * loopback listener and protected persistence; the browser never sees tokens.
 * No provider account is authorized merely by loading this module.
 */
export function createChatGptPlanAuth(options: { fetch?: typeof fetch; now?: () => number } = {}) {
  const send = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const keys = createRemoteJWKSet(new URL(jwksEndpoint), {
    timeoutDuration: 8000,
    [customFetch]: (url, init) => send(url, { ...init, redirect: 'error' }),
  });
  return {
    start(input: { hostId: string; redirectUri: string; registration?: PlanRegistration }): ChatGptPlanAttempt {
      const { hostId, redirectUri } = input;
      const returning = input.registration && { ...input.registration };
      if (!hostUrn.test(hostId) || (returning && (!accountId.test(returning.clientId) || !returning.subject)))
        return fail('INVALID_ATTEMPT');
      const redirect = callbackUri(redirectUri);
      const state = randomPart();
      const nonce = randomPart();
      let verifier = randomPart();
      const deadline = now() + authorizationLifetimeMs;
      let closed = false;
      let cancelled = false;
      const active = new AbortController();
      const authorizationUrl = new URL(authorizationEndpoint);
      authorizationUrl.search = new URLSearchParams({
        client_id: returning?.clientId ?? initialClient,
        ...(!returning ? { agent_name_hint: 'Tori' } : {}),
        ext_agent_host_id: hostId,
        response_type: 'code',
        redirect_uri: redirect.href,
        scope: 'openid profile email offline_access ' + invokeScope + ' ' + planScope,
        resource,
        state,
        nonce,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      }).toString();

      return Object.freeze({
        authorizationUrl: authorizationUrl.href,
        cancel() {
          closed = true;
          cancelled = true;
          verifier = '';
          active.abort();
        },
        async complete(value: string): Promise<PlanCredentials> {
          if (closed || now() >= deadline) {
            closed = true;
            verifier = '';
            return fail('ATTEMPT_CLOSED');
          }
          let callback: URL;
          if (value.length > 32768) return fail('INVALID_CALLBACK');
          try { callback = new URL(value); } catch { return fail('INVALID_CALLBACK'); }
          const params = callback.searchParams;
          if (callback.origin !== redirect.origin || callback.pathname !== redirect.pathname ||
              callback.username || callback.password || callback.hash ||
              ['state', 'error', 'code', 'client_id'].some((key) => params.getAll(key).length > 1) ||
              !equal(state, params.get('state'))) return fail('INVALID_CALLBACK');

          // Valid state burns the attempt before any asynchronous exchange.
          closed = true;
          const oneUseVerifier = verifier;
          verifier = '';
          if (params.has('error')) return fail('CONSENT_DENIED');
          const code = params.get('code');
          if (!secret(code)) return fail('INVALID_CALLBACK');
          const clientFromCallback = params.get('client_id');
          if (returning && clientFromCallback !== null && clientFromCallback !== returning.clientId)
            return fail('INVALID_CALLBACK');
          const clientId = returning?.clientId ?? clientFromCallback;
          if (clientId === null || !accountId.test(clientId)) return fail('REGISTRATION_INCOMPLETE');

          let data: Record<string, unknown>;
          try {
            const response = await send(tokenEndpoint, {
              method: 'POST',
              redirect: 'error',
              cache: 'no-store',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
              body: new URLSearchParams({
                grant_type: 'authorization_code', client_id: clientId, code,
                code_verifier: oneUseVerifier, redirect_uri: redirect.href, resource,
              }),
              signal: AbortSignal.any([active.signal, AbortSignal.timeout(8000)]),
            });
            if (!response.ok) throw new Error();
            const body: unknown = await response.json();
            if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
            data = body as Record<string, unknown>;
          } catch { return fail(cancelled ? 'ATTEMPT_CLOSED' : 'EXCHANGE_FAILED'); }
          const { id_token, access_token, refresh_token, expires_in, scope, token_type } = data;
          if (!secret(id_token) || !secret(access_token) ||
              (refresh_token !== undefined && !secret(refresh_token)) ||
              typeof token_type !== 'string' || token_type.toLowerCase() !== 'bearer' ||
              typeof expires_in !== 'number' || !Number.isSafeInteger(expires_in) || expires_in < 1 ||
              expires_in > 24 * 60 * 60 || typeof scope !== 'string' || scope.length > 4096)
            return fail('EXCHANGE_FAILED');
          const expiresAt = now() + expires_in * 1000;

          let subject: string;
          try {
            const { payload } = await jwtVerify(id_token, keys, {
              issuer, audience: clientId, algorithms: ['RS256'],
              requiredClaims: ['exp', 'iat', 'sub', 'nonce'],
              currentDate: new Date(now()),
              clockTolerance: 5,
            });
            if (typeof payload.iat !== 'number' || payload.iat > Math.floor(now() / 1000) + 5 ||
                typeof payload.sub !== 'string' || !payload.sub ||
                typeof payload.nonce !== 'string' || !equal(nonce, payload.nonce) ||
                (typeof payload.azp !== 'undefined' && payload.azp !== clientId) ||
                (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId) ||
                (returning && returning.subject !== payload.sub)) throw new Error();
            subject = payload.sub;
          } catch { return fail(cancelled ? 'ATTEMPT_CLOSED' : 'IDENTITY_INVALID'); }

          if (cancelled || now() >= deadline || now() >= expiresAt) return fail('ATTEMPT_CLOSED');
          const scopes = [...new Set(scope.trim().split(/\s+/).filter(Boolean))];
          if (!scopes.includes(planScope) || !scopes.includes(invokeScope)) return fail('PLAN_NOT_GRANTED');
          return Object.freeze({
            clientId, subject, accessToken: access_token,
            ...(typeof refresh_token === 'string' ? { refreshToken: refresh_token } : {}),
            expiresAt, scopes: Object.freeze(scopes),
          });
        },
      });
    },
  };
}
