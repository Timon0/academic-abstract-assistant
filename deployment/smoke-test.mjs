// Smoke test for a running deployment: checks that Caddy -> nginx serves the app and that the
// Gemini proxy only forwards what the app needs.
//   node smoke-test.mjs [base-url]          (default http://localhost:8080)
// Uses up to ~10 Gemini calls of the rate-limit budget; run it at most once a minute.

const base = (process.argv[2] ?? 'http://localhost:8080').replace(/\/$/, '');
const endpoint = `${base}/api/gemini/v1beta/models/gemini-3.5-flash-lite:generateContent`;
const body = JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'ping' }] }] });
const sameOrigin = {
  'content-type': 'application/json',
  origin: new URL(base).origin,
  'sec-fetch-site': 'same-origin',
};

let failures = 0;
async function check(name, request, expected) {
  const res = await fetch(request.url, request);
  const ok = typeof expected === 'function' ? expected(res) : res.status === expected;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} -> ${res.status}`);
  if (!ok) failures++;
  return res;
}
const post = (headers, url = endpoint) => ({ url, method: 'POST', headers, body });

await check('app is served', { url: `${base}/` }, (r) => r.status === 200);
await check('SPA deep link falls back to index.html', { url: `${base}/some/route` }, 200);
await check('health endpoint', { url: `${base}/healthz` }, 204);
const index = await (await fetch(`${base}/`)).text();
await check(
  'no inline scripts (CSP script-src self)',
  { url: `${base}/` },
  () => !/<script>/.test(index),
);
await check('CSP header present', { url: `${base}/` }, (r) =>
  (r.headers.get('content-security-policy') ?? '').includes("script-src 'self'"),
);
await check('Server header hidden', { url: `${base}/` }, (r) => !r.headers.has('server'));

// Allowed request reaches Google: anything except our own 404/403 rejections.
await check('same-origin JSON POST is forwarded', post(sameOrigin), (r) => ![403, 404].includes(r.status));
await check('GET is rejected', { url: endpoint }, 404);
await check('query string is rejected', post(sameOrigin, `${endpoint}?key=x`), 404);
await check('foreign Origin is rejected', post({ ...sameOrigin, origin: 'https://evil.example' }), 404);
await check('cross-site fetch is rejected', post({ ...sameOrigin, 'sec-fetch-site': 'cross-site' }), 404);
await check('text/plain is rejected', post({ ...sameOrigin, 'content-type': 'text/plain' }), 404);
await check('other Gemini endpoints are rejected', { url: `${base}/api/gemini/v1beta/files` }, 404);

let limited = false;
for (let i = 0; i < 10 && !limited; i++) {
  limited = (await fetch(endpoint, post(sameOrigin))).status === 429;
}
console.log(`${limited ? 'ok  ' : 'FAIL'} rate limit kicks in`);
if (!limited) failures++;

console.log(failures === 0 ? '\nAll smoke checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
