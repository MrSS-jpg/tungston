import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOriginAllowed,
  validatePublishableHtml,
  sanitizeHeaderToken,
  isValidByokKeyFormat,
  timingSafeStringEqual,
  verifyTurnstileToken,
} from '../api/_lib/pool.mjs';

function fakeReq(url, headers = {}) {
  return {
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
