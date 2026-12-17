import test from 'node:test';
import assert from 'node:assert/strict';
import {
  setRuntimeEnv,
  isOriginAllowed,
  validatePublishableHtml,
  sanitizeHeaderToken,
  isValidByokKeyFormat,
  timingSafeStringEqual,
  verifyTurnstileToken,
  checkDurableRateLimit,
  checkProviderDailyBudget,
  signAppViewerToken,
  verifyAppViewerToken,
  verifySupabaseUser,
  encryptSecretAtRest,
  decryptSecretAtRest,
} from '../api/_lib/pool.mjs';

function fakeReq(url, headers = {}, method = undefined) {
  return {
    method,
    url,
    headers: { get: (key) => headers[key.toLowerCase()] ?? null },
  };
}

test('isOriginAllowed: rejects a disallowed cross-site origin', () => {
  const req = fakeReq('https://tungston.pages.dev/api/chat', {
    origin: 'https://evil.example',
  });
  assert.equal(isOriginAllowed(req), false);
});

test('isOriginAllowed: allows same-origin requests', () => {
  const req = fakeReq('https://tungston.pages.dev/api/chat', {
    origin: 'https://tungston.pages.dev',
  });
  assert.equal(isOriginAllowed(req), true);
});

test('isOriginAllowed: rejects cross-site browser requests with no Origin', () => {
  const req = fakeReq('https://tungston.pages.dev/api/chat', {
    'sec-fetch-site': 'cross-site',
  });
  assert.equal(isOriginAllowed(req), false);
});

test('validatePublishableHtml: rejects meta refresh redirects', () => {
  assert.ok(validatePublishableHtml('<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=https://evil"></head></html>'));
});

test('validatePublishableHtml: rejects cross-origin form actions', () => {
  assert.ok(validatePublishableHtml('<!DOCTYPE html><html><body><form action="https://evil.example/steal"></form></body></html>'));
});

test('validatePublishableHtml: accepts a clean document', () => {
  assert.equal(validatePublishableHtml('<!DOCTYPE html><html><body><h1>Hi</h1></body></html>'), null);
});

test('sanitizeHeaderToken: strips CRLF header injection', () => {
  assert.equal(sanitizeHeaderToken('abc\r\nInjected: 1'), undefined);
  assert.equal(sanitizeHeaderToken('  gsk_validtoken  '), 'gsk_validtoken');
});

test('isValidByokKeyFormat: enforces provider key shapes', () => {
  assert.equal(isValidByokKeyFormat('gsk_' + 'a'.repeat(40), 'groq'), true);
  assert.equal(isValidByokKeyFormat('AIza' + 'a'.repeat(35), 'gemini'), true);
  assert.equal(isValidByokKeyFormat('short', 'groq'), false);
});

test('timingSafeStringEqual: compares without early exit', () => {
  assert.equal(timingSafeStringEqual('abcdef', 'abcdef'), true);
  assert.equal(timingSafeStringEqual('abcdef', 'abcdeg'), false);
  assert.equal(timingSafeStringEqual('abc', 'abcd'), false);
});

test('verifyTurnstileToken: fails closed when site key set but secret missing', async () => {
  const res = await verifyTurnstileToken('some-token', '1.2.3.4', { TURNSTILE_SITE_KEY: 'site-key' });
  assert.equal(res.ok, false);
});

test('verifyTurnstileToken: allows dev/CI when neither key is configured', async () => {
  const res = await verifyTurnstileToken('some-token', '1.2.3.4', {});
  assert.equal(res.ok, true);
});

test('isOriginAllowed: blocks mutating POST without Origin or same-origin Sec-Fetch-Site', () => {
  assert.equal(isOriginAllowed(fakeReq('https://tungston.pages.dev/api/chat', {}, 'POST')), false);
  assert.equal(
    isOriginAllowed(fakeReq('https://tungston.pages.dev/api/chat', { 'sec-fetch-site': 'same-origin' }, 'POST')),
    true
  );
  assert.equal(isOriginAllowed(fakeReq('https://tungston.pages.dev/api/config', {}, 'GET')), true);
});

function createMockD1() {
  const rateLimits = new Map();
  return {
    prepare(sql) {
      let args = [];
      return {
        bind(...b) {
          args = b;
          return this;
        },
        async run() {
          return { success: true };
        },
        async first() {
          if (/INSERT INTO rate_limits/i.test(sql)) {
            const [bucket, now, windowMs] = args;
            const prev = rateLimits.get(bucket);
            if (!prev || now - prev.window_start >= windowMs) {
              const next = { window_start: now, count: 1 };
              rateLimits.set(bucket, next);
              return next;
            }
            prev.count += 1;
            return { window_start: prev.window_start, count: prev.count };
          }
          return null;
        },
      };
    },
  };
}

test('checkDurableRateLimit & checkProviderDailyBudget: enforce D1 quotas and budgets', async () => {
  const mockDb = createMockD1();
  setRuntimeEnv({ DB: mockDb, DAILY_BUDGET_GROQ: '2' });
  try {
    const r1 = await checkDurableRateLimit('unit:bucket', 'guest', { limitMax: 2, windowMs: 60_000, minIntervalMs: 0 });
    const r2 = await checkDurableRateLimit('unit:bucket', 'guest', { limitMax: 2, windowMs: 60_000, minIntervalMs: 0 });
    const r3 = await checkDurableRateLimit('unit:bucket', 'guest', { limitMax: 2, windowMs: 60_000, minIntervalMs: 0 });
    assert.equal(r1.allowed, true);
    assert.equal(r2.allowed, true);
    assert.equal(r3.allowed, false);

    const b1 = await checkProviderDailyBudget('groq');
    const b2 = await checkProviderDailyBudget('groq');
    const b3 = await checkProviderDailyBudget('groq');
    assert.equal(b1.allowed, true);
    assert.equal(b2.allowed, true);
    assert.equal(b3.allowed, false);
  } finally {
    setRuntimeEnv({ DB: createMockD1() }, null);
  }
});

test('signAppViewerToken: scoped to appId and rejected as user auth token', async () => {
  const mockDb = createMockD1();
  setRuntimeEnv({ DB: mockDb, AUTH_JWT_SECRET: 'unit-test-secret-key-at-least-32-chars' });
  try {
    const tok = await signAppViewerToken('app1234');
    assert.ok(tok);
    assert.equal(await verifyAppViewerToken(tok, 'app1234'), true);
    assert.equal(await verifyAppViewerToken(tok, 'other99'), false);
    assert.equal(await verifySupabaseUser(`Bearer ${tok}`, null), null);
  } finally {
    setRuntimeEnv({ AUTH_JWT_SECRET: '' }, null);
  }
});

test('encryptSecretAtRest & decryptSecretAtRest: round-trips and keeps plaintext compatibility', async () => {
  setRuntimeEnv({ AUTH_JWT_SECRET: 'unit-test-secret-key-at-least-32-chars' });
  try {
    const enc = await encryptSecretAtRest('vercel_tok_secret_123');
    assert.ok(enc.startsWith('enc:v1:'));
    assert.notEqual(enc, 'vercel_tok_secret_123');
    assert.equal(await decryptSecretAtRest(enc), 'vercel_tok_secret_123');
    assert.equal(await decryptSecretAtRest('legacy_plain_token'), 'legacy_plain_token');
  } finally {
    setRuntimeEnv({ AUTH_JWT_SECRET: '' }, null);
  }
});

test('connectors handler: requires auth and valid origin on mutations', async () => {
  const { default: connectorsHandler } = await import('../api/connectors.mjs');
  const mockDb = createMockD1();
  setRuntimeEnv({ DB: mockDb });
  try {
    const unauth = await connectorsHandler(new Request('https://tungston.pages.dev/api/connectors', { method: 'GET' }));
    assert.equal(unauth.status, 401);

    const noOrigin = await connectorsHandler(
      new Request('https://tungston.pages.dev/api/connectors/disconnect', { method: 'POST', body: '{"provider":"github"}' })
    );
    assert.equal(noOrigin.status, 403);
  } finally {
    setRuntimeEnv({ DB: null }, null);
  }
});

test('auth handler: password reset returns 503 when RESEND_API_KEY unset and validates token on update-password', async () => {
  const { default: authHandler } = await import('../api/auth.mjs');
  const mockDb = createMockD1();
  setRuntimeEnv({ DB: mockDb, RESEND_API_KEY: '' });
  try {
    const resetRes = await authHandler(
      new Request('https://tungston.pages.dev/api/auth/reset', {
        method: 'POST',
        headers: { origin: 'https://tungston.pages.dev', 'cf-connecting-ip': '10.9.0.1', 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'user@example.com' }),
      })
    );
    assert.equal(resetRes.status, 503);

    const badUpd = await authHandler(
      new Request('https://tungston.pages.dev/api/auth/update-password', {
        method: 'POST',
        headers: { origin: 'https://tungston.pages.dev', 'cf-connecting-ip': '10.9.0.2', 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'invalid-tok', password: 'newpassword123' }),
      })
    );
    assert.equal(badUpd.status, 400);
  } finally {
    setRuntimeEnv({ DB: null, RESEND_API_KEY: '' }, null);
  }
});

test('image handler: uses Cloudflare AI flux-1-schnell binding when available', async () => {
  const { default: imageHandler } = await import('../api/image.mjs');
  const mockDb = createMockD1();
  let usedModel = '';
  setRuntimeEnv({
    DB: mockDb,
    AI: {
      async run(model) {
        usedModel = model;
        return { image: 'ZmFrZV9mbHV4X2ltYWdl' };
      },
    },
  });
  try {
    const res = await imageHandler(
      new Request('https://tungston.pages.dev/api/image', {
        method: 'POST',
        headers: { origin: 'https://tungston.pages.dev', 'cf-connecting-ip': '10.9.0.5', 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'futuristic tungsten lamp' }),
      })
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(usedModel, '@cf/black-forest-labs/flux-1-schnell');
    assert.equal(data.engine, 'cloudflare-flux');
    assert.equal(data.images[0], 'data:image/jpeg;base64,ZmFrZV9mbHV4X2ltYWdl');
  } finally {
    setRuntimeEnv({ DB: null, AI: null }, null);
  }
});

test('image handler: rejects invalid x-tavily-key header format', async () => {
  const { default: imageHandler } = await import('../api/image.mjs');
  const mockDb = createMockD1();
  setRuntimeEnv({ DB: mockDb });
  try {
    const res = await imageHandler(
      new Request('https://tungston.pages.dev/api/image', {
        method: 'POST',
        headers: {
          origin: 'https://tungston.pages.dev',
          'cf-connecting-ip': '10.9.0.6',
          'x-tavily-key': 'bad_key',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ prompt: 'latest rocket launch' }),
      })
    );
    assert.equal(res.status, 400);
  } finally {
    setRuntimeEnv({ DB: null }, null);
  }
});
