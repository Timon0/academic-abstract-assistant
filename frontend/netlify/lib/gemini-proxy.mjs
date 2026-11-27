// Gemini proxy used by the Netlify edge function (netlify/edge-functions/gemini-proxy.js).
// Same rules as the dev proxy (proxy.conf.mjs) and nginx: only same-origin JSON POSTs to the
// exact generateContent path are forwarded, with the API key added on the server. Written
// against web-standard Request/Response/fetch so it runs in Deno (Netlify) and Node (tests).

export const GEMINI_MODEL = 'gemini-3.5-flash-lite'; // must match core/gemini/gemini.service.ts
export const ALLOWED_PATH = `/api/gemini/v1beta/models/${GEMINI_MODEL}:generateContent`;
export const UPSTREAM_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
export const MAX_BODY_BYTES = 64 * 1024;
/** Netlify drops edge responses without headers after 40 s; answer with our own error first. */
export const UPSTREAM_TIMEOUT_MS = 35_000;

const jsonError = (status, message) =>
  new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

/**
 * Same-origin JSON POST to exactly ALLOWED_PATH (no query string, no encoded variants).
 * Cross-site requests are rejected via Sec-Fetch-Site (modern browsers) and Origin (older
 * browsers; the JSON content type also forces a CORS preflight, which is rejected).
 * @param {Request} request
 */
export function isAllowedRequest(request) {
  const url = new URL(request.url);
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  return (
    request.method === 'POST' &&
    url.pathname === ALLOWED_PATH &&
    url.search === '' &&
    (site === null || site === 'same-origin' || site === 'none') &&
    (origin === null || origin === url.origin) &&
    contentType.startsWith('application/json')
  );
}

/**
 * @param {Request} request
 * @param {{ apiKey: string | undefined, fetchImpl?: typeof fetch, log?: (msg: string) => void,
 *           timeoutMs?: number }} options
 * @returns {Promise<Response>} always a response, so Netlify never falls through to redirects
 */
export async function handleGeminiRequest(
  request,
  { apiKey, fetchImpl = fetch, log = console.error, timeoutMs = UPSTREAM_TIMEOUT_MS },
) {
  if (!isAllowedRequest(request)) return new Response('Not found', { status: 404 });

  const key = apiKey?.trim();
  if (!key) {
    log('[gemini-proxy] GEMINI_API_KEY is not set (Netlify env var with the Functions scope).');
    return jsonError(500, 'The server is not configured.');
  }

  // Reject large bodies before reading them; then forward the exact bytes received.
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return jsonError(413, 'Request too large.');
  }
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BODY_BYTES) return jsonError(413, 'Request too large.');

  let upstream;
  try {
    // A fresh request: no browser headers (cookies, origin, referer, ...) reach Google.
    upstream = await fetchImpl(UPSTREAM_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      return jsonError(504, 'Gemini took too long to answer.');
    }
    log(`[gemini-proxy] upstream request failed: ${err instanceof Error ? err.message : err}`);
    return jsonError(502, 'Gemini could not be reached.');
  }

  // Only the content type is passed on (no CORS or encoding headers from Google).
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-store',
    },
  });
}
