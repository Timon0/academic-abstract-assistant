import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  ALLOWED_PATH,
  GEMINI_MODEL,
  handleGeminiRequest,
  isAllowedRequest,
  MAX_BODY_BYTES,
  UPSTREAM_URL,
} from './gemini-proxy.mjs';

const SITE = 'https://thesischeck.netlify.app';
const BODY = JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }] });

function appRequest({ path = ALLOWED_PATH, method = 'POST', headers = {}, body = BODY } = {}) {
  return new Request(`${SITE}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: SITE,
      'sec-fetch-site': 'same-origin',
      cookie: 'session=1',
      referer: `${SITE}/`,
      ...headers,
    },
    body: method === 'GET' || method === 'HEAD' ? undefined : body,
  });
}

/** fetch fake that records the call and answers like Gemini. */
function fakeFetch(
  response = new Response('{"candidates":[]}', {
    status: 200,
    headers: { 'content-type': 'application/json; charset=UTF-8' },
  }),
) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return response;
  };
  return { impl, calls };
}

test('forwards an allowed request with the key and nothing from the browser', async () => {
  const { impl, calls } = fakeFetch();
  const res = await handleGeminiRequest(appRequest(), { apiKey: ' secret ', fetchImpl: impl });

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/json; charset=UTF-8');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(await res.text(), '{"candidates":[]}');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, UPSTREAM_URL);
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(calls[0].init.headers, {
    'content-type': 'application/json',
    'x-goog-api-key': 'secret',
  });
  assert.equal(new TextDecoder().decode(calls[0].init.body), BODY);
  assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('passes Google error statuses through so the app can map them', async () => {
  const { impl } = fakeFetch(new Response('{"error":{"message":"quota"}}', { status: 429 }));
  const res = await handleGeminiRequest(appRequest(), { apiKey: 'k', fetchImpl: impl });
  assert.equal(res.status, 429);
  assert.match(await res.text(), /quota/);
});

test('allows requests without Origin / Sec-Fetch-Site (non-browser or older browsers)', () => {
  const req = new Request(`${SITE}${ALLOWED_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: BODY,
  });
  assert.equal(isAllowedRequest(req), true);
});

const rejected = [
  ['GET', { method: 'GET' }],
  ['DELETE', { method: 'DELETE' }],
  ['other endpoint', { path: '/api/gemini/v1beta/files' }],
  ['other model', { path: '/api/gemini/v1beta/models/gemini-pro:generateContent' }],
  ['query string', { path: `${ALLOWED_PATH}?key=abc` }],
  ['encoded colon', { path: ALLOWED_PATH.replace(':', '%3A') }],
  ['cross-site', { headers: { 'sec-fetch-site': 'cross-site' } }],
  ['same-site', { headers: { 'sec-fetch-site': 'same-site' } }],
  ['foreign Origin', { headers: { origin: 'https://evil.example', 'sec-fetch-site': '' } }],
  ['http Origin on https site', { headers: { origin: 'http://thesischeck.netlify.app' } }],
  ['text/plain', { headers: { 'content-type': 'text/plain' } }],
];
for (const [name, options] of rejected) {
  test(`rejects ${name} with 404 and never calls Google`, async () => {
    const req = appRequest(options);
    if (options.headers?.['sec-fetch-site'] === '') req.headers.delete('sec-fetch-site');
    const { impl, calls } = fakeFetch();
    const res = await handleGeminiRequest(req, { apiKey: 'k', fetchImpl: impl });
    assert.equal(res.status, 404);
    assert.equal(calls.length, 0);
  });
}

test('answers 500 and logs when the key is not configured', async () => {
  const logs = [];
  const { impl, calls } = fakeFetch();
  for (const apiKey of [undefined, '', '   ']) {
    const res = await handleGeminiRequest(appRequest(), {
      apiKey,
      fetchImpl: impl,
      log: (m) => logs.push(m),
    });
    assert.equal(res.status, 500);
  }
  assert.equal(calls.length, 0);
  assert.match(logs[0], /GEMINI_API_KEY/);
});

test('rejects oversized bodies', async () => {
  const { impl, calls } = fakeFetch();
  const res = await handleGeminiRequest(appRequest({ body: 'x'.repeat(MAX_BODY_BYTES + 1) }), {
    apiKey: 'k',
    fetchImpl: impl,
  });
  assert.equal(res.status, 413);
  assert.equal(calls.length, 0);
});

test('answers 502 when Google cannot be reached', async () => {
  const logs = [];
  const res = await handleGeminiRequest(appRequest(), {
    apiKey: 'k',
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
    log: (m) => logs.push(m),
  });
  assert.equal(res.status, 502);
  assert.match(logs[0], /fetch failed/);
});

test('rejects a too large Content-Length before reading the body', async () => {
  const { impl, calls } = fakeFetch();
  const req = appRequest({ headers: { 'content-length': String(MAX_BODY_BYTES + 1) } });
  const res = await handleGeminiRequest(req, { apiKey: 'k', fetchImpl: impl });
  assert.equal(res.status, 413);
  assert.equal(calls.length, 0);
});

test('forwards multibyte text byte-for-byte', async () => {
  const body = JSON.stringify({ contents: [{ parts: [{ text: 'Zürich — 日本 ✓' }] }] });
  const { impl, calls } = fakeFetch();
  await handleGeminiRequest(appRequest({ body }), { apiKey: 'k', fetchImpl: impl });
  assert.deepEqual(new Uint8Array(calls[0].init.body), new TextEncoder().encode(body));
});

test('answers 504 when Gemini does not answer in time', async () => {
  const res = await handleGeminiRequest(appRequest(), {
    apiKey: 'k',
    timeoutMs: 20,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) =>
        init.signal.addEventListener('abort', () => reject(init.signal.reason)),
      ),
  });
  assert.equal(res.status, 504);
  assert.match(await res.text(), /took too long/);
});

test('does not pass CORS or other upstream headers to the browser', async () => {
  const upstream = new Response('{}', {
    status: 200,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'set-cookie': 'x=1',
    },
  });
  const res = await handleGeminiRequest(appRequest(), {
    apiKey: 'k',
    fetchImpl: fakeFetch(upstream).impl,
  });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal(res.headers.get('set-cookie'), null);
});

test('edge function is routed to /api/gemini/* with a rate limit', async () => {
  const source = readFileSync(
    new URL('../edge-functions/gemini-proxy.js', import.meta.url),
    'utf8',
  );
  assert.match(source, /path: '\/api\/gemini\/\*'/);
  assert.match(source, /rateLimit: \{ windowLimit: 10, windowSize: 60/);
  assert.match(source, /Netlify\.env\.get\('GEMINI_API_KEY'\)/);
});

test('uses the same model as the Angular service', () => {
  const service = readFileSync(
    new URL('../../src/app/core/gemini/gemini.service.ts', import.meta.url),
    'utf8',
  );
  assert.match(service, new RegExp(`GEMINI_MODEL = '${GEMINI_MODEL}'`));
});
