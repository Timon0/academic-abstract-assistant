// Dev-server proxy: forwards the one Gemini call the app makes to Google and adds the API key
// from the GEMINI_API_KEY environment variable, so the key never reaches the browser or the
// repo. The nginx config of the container image (M8) mirrors these rules.

export const GEMINI_UPSTREAM = 'https://generativelanguage.googleapis.com';
export const GEMINI_MODEL = 'gemini-3.5-flash-lite'; // must match core/gemini/gemini.service.ts
/** The only request the proxy forwards (exact path, POST only). */
export const ALLOWED_PATH = `/api/gemini/v1beta/models/${GEMINI_MODEL}:generateContent`;

/** Browser headers that must not travel to Google. */
const STRIPPED_REQUEST_HEADERS = [
  'cookie',
  'authorization',
  'origin',
  'referer',
  'x-http-method-override',
  'x-goog-user-project',
  'x-goog-api-client',
];

/**
 * Decides whether a request may be proxied. Returning `false` makes the dev server answer 404.
 * Blocks other paths/methods and cross-site requests (another website calling localhost):
 * modern browsers send Sec-Fetch-Site; for older ones the Origin check plus the JSON
 * content type (which forces a CORS preflight that this proxy rejects) cover it.
 * @param {{ method?: string, url?: string, headers: Record<string, string | string[] | undefined> }} req
 */
export function isAllowedRequest(req) {
  const { headers } = req;
  const site = headers['sec-fetch-site'];
  const sameSite = site === undefined || site === 'same-origin' || site === 'none';
  const origin = headers.origin;
  const sameOrigin = origin === undefined || origin === `http://${headers.host}`;
  const json = String(headers['content-type'] ?? '').startsWith('application/json');
  return (
    req.method === 'POST' &&
    req.url === ALLOWED_PATH &&
    sameSite &&
    sameOrigin &&
    json &&
    headers.expect === undefined // http-proxy skips the proxyReq hook for "Expect" requests
  );
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {(msg: string) => void} [warn]
 */
export function createProxyConfig(env, warn = console.warn) {
  const apiKey = env.GEMINI_API_KEY?.trim() ?? '';
  if (apiKey === '') {
    warn('[proxy] GEMINI_API_KEY is not set - requests to /api/gemini will be rejected by Google.');
  }
  return {
    '/api/gemini/': {
      target: GEMINI_UPSTREAM,
      secure: true,
      changeOrigin: true,
      pathRewrite: { '^/api/gemini': '' },
      // Static headers are always applied and override any key sent by the browser.
      headers: { 'x-goog-api-key': apiKey },
      bypass: (req) => (isAllowedRequest(req) ? undefined : false),
      /** @param {import('node:events').EventEmitter} proxy */
      configure: (proxy) => {
        proxy.on('proxyReq', (proxyReq) => {
          for (const header of STRIPPED_REQUEST_HEADERS) proxyReq.removeHeader(header);
          if (apiKey === '') proxyReq.removeHeader('x-goog-api-key');
        });
        proxy.on('proxyRes', (proxyRes) => {
          // Defence in depth: Origin is stripped, so Google should not send these anyway.
          delete proxyRes.headers['access-control-allow-origin'];
          delete proxyRes.headers['access-control-allow-credentials'];
        });
      },
    },
  };
}

// `node --test` sets NODE_TEST_CONTEXT; stay quiet when the tests import this module.
export default createProxyConfig(process.env, process.env.NODE_TEST_CONTEXT ? () => {} : undefined);
