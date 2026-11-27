// Netlify edge function: forwards the app's Gemini call and adds the API key from the
// GEMINI_API_KEY environment variable (set in the Netlify UI with the "Functions" scope).
// All rules live in ../lib/gemini-proxy.mjs, which is unit-tested with Node.
import { handleGeminiRequest } from '../lib/gemini-proxy.mjs';

/** @param {Request} request */
export default (request) =>
  // `Netlify` is a global of the edge runtime.
  handleGeminiRequest(request, { apiKey: Netlify.env.get('GEMINI_API_KEY') });

export const config = {
  path: '/api/gemini/*',
  // Limits use of the key by others; same budget as the nginx deployment (10/min per IP).
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
