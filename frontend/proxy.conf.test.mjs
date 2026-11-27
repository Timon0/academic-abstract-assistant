import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  ALLOWED_PATH,
  createProxyConfig,
  GEMINI_MODEL,
  GEMINI_UPSTREAM,
  isAllowedRequest,
} from './proxy.conf.mjs';

const entryFor = (env) => createProxyConfig(env, () => {})['/api/gemini/'];

/**
 * Simulates http-proxy: outgoing headers = incoming headers merged with the static `headers`
 * option, then the proxyReq hook runs. Returns outgoing request and processed response headers.
 */
function runProxy(entry, incomingHeaders, responseHeaders = {}) {
  const proxy = new EventEmitter();
  entry.configure(proxy);
  const outgoing = new Map(Object.entries({ ...incomingHeaders, ...entry.headers }));
  proxy.emit('proxyReq', {
    removeHeader: (name) => outgoing.delete(name),
    setHeader: (name, value) => outgoing.set(name, value),
  });
  const res = { headers: { ...responseHeaders } };
  proxy.emit('proxyRes', res);
  return { outgoing: Object.fromEntries(outgoing), response: res.headers };
}

const allowedRequest = {
  method: 'POST',
  url: ALLOWED_PATH,
  headers: {
    host: 'localhost:4200',
    origin: 'http://localhost:4200',
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
  },
};

test('targets Google over TLS and rewrites the prefix', () => {
  const entry = entryFor({ GEMINI_API_KEY: 'k' });
  assert.equal(entry.target, GEMINI_UPSTREAM);
  assert.equal(entry.secure, true);
  assert.equal(entry.changeOrigin, true);
  const [[pattern, replacement]] = Object.entries(entry.pathRewrite);
  assert.equal(
    ALLOWED_PATH.replace(new RegExp(pattern), replacement),
    `/v1beta/models/${GEMINI_MODEL}:generateContent`,
  );
});

test('sets the API key from the environment and strips browser headers', () => {
  const { outgoing } = runProxy(entryFor({ GEMINI_API_KEY: ' secret ' }), {
    cookie: 'session=1',
    authorization: 'Bearer x',
    origin: 'http://localhost:4200',
    referer: 'http://localhost:4200/',
    'x-http-method-override': 'GET',
    'x-goog-user-project': 'other',
    'x-goog-api-key': 'from-browser',
    'content-type': 'application/json',
  });
  assert.deepEqual(outgoing, { 'content-type': 'application/json', 'x-goog-api-key': 'secret' });
});

test('without a key, warns once and forwards no key at all', () => {
  const warnings = [];
  const entry = createProxyConfig({}, (m) => warnings.push(m))['/api/gemini/'];
  const { outgoing } = runProxy(entry, { 'x-goog-api-key': 'from-browser' });
  assert.deepEqual(outgoing, {});
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /GEMINI_API_KEY/);
});

test('removes CORS allow headers from responses', () => {
  const { response } = runProxy(
    entryFor({ GEMINI_API_KEY: 'k' }),
    {},
    {
      'access-control-allow-origin': 'https://evil.example',
      'access-control-allow-credentials': 'true',
      'content-type': 'application/json',
    },
  );
  assert.deepEqual(response, { 'content-type': 'application/json' });
});

test('allows same-origin JSON POSTs to the generateContent endpoint', () => {
  assert.equal(isAllowedRequest(allowedRequest), true);
  // e.g. curl or an older browser: no Origin / Sec-Fetch-Site headers
  assert.equal(
    isAllowedRequest({ ...allowedRequest, headers: { 'content-type': 'application/json' } }),
    true,
  );
  assert.equal(entryFor({}).bypass(allowedRequest), undefined);
});

test('rejects other methods, paths and cross-site requests', () => {
  const withHeaders = (extra) => ({
    ...allowedRequest,
    headers: { ...allowedRequest.headers, ...extra },
  });
  const rejected = [
    { ...allowedRequest, method: 'GET' },
    { ...allowedRequest, method: 'DELETE' },
    { ...allowedRequest, url: '/api/gemini/v1beta/files' },
    { ...allowedRequest, url: `${ALLOWED_PATH}?key=abc` },
    { ...allowedRequest, url: '/api/gemini/v1beta/models/gemini-pro:generateContent' },
    withHeaders({ 'sec-fetch-site': 'cross-site' }),
    withHeaders({ 'sec-fetch-site': 'same-site' }),
    withHeaders({ origin: 'https://evil.example', 'sec-fetch-site': undefined }),
    withHeaders({ 'content-type': 'text/plain' }),
    withHeaders({ 'content-type': undefined }),
    withHeaders({ expect: '100-continue' }),
  ];
  for (const req of rejected) {
    assert.equal(isAllowedRequest(req), false, JSON.stringify(req));
    assert.equal(entryFor({}).bypass(req), false);
  }
});

test('uses the same model as the Angular service', () => {
  const service = readFileSync(
    new URL('./src/app/core/gemini/gemini.service.ts', import.meta.url),
    'utf8',
  );
  assert.match(service, new RegExp(`GEMINI_MODEL = '${GEMINI_MODEL}'`));
});
