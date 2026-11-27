import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError, timeout, TimeoutError } from 'rxjs';

/** Model from the prompt test script (requirements/prompt_call.py); default temperature. */
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

/** Same-origin path; the dev proxy / nginx forwards it to Google and adds the API key. */
export const GEMINI_API_BASE = '/api/gemini';

export const GEMINI_TIMEOUT_MS = 60_000;

export const UNKNOWN_ERROR_MESSAGE = 'Something went wrong while requesting feedback.';

export type GeminiErrorKind =
  'auth' | 'rate-limit' | 'network' | 'timeout' | 'server' | 'blocked' | 'empty' | 'unknown';

export class GeminiError extends Error {
  constructor(
    readonly kind: GeminiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'GeminiError';
  }
}

/** Subset of the generateContent response we rely on. */
interface GenerateContentResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
}

const BLOCKING_FINISH_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
]);

@Injectable({ providedIn: 'root' })
export class GeminiService {
  private readonly http = inject(HttpClient);

  /** Sends one independent request (no chat history) and emits the answer text. */
  generate(prompt: string): Observable<string> {
    const url = `${GEMINI_API_BASE}/v1beta/models/${GEMINI_MODEL}:generateContent`;
    const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };

    return this.http.post<GenerateContentResponse>(url, body).pipe(
      timeout(GEMINI_TIMEOUT_MS),
      map(extractText),
      catchError((err: unknown) => throwError(() => toGeminiError(err))),
    );
  }
}

function extractText(response: GenerateContentResponse | null): string {
  const blockReason = response?.promptFeedback?.blockReason;
  if (blockReason) {
    throw new GeminiError('blocked', `The request was blocked by Gemini (${blockReason}).`);
  }
  const candidate = response?.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('')
    .trim();
  if (text !== '') return text;

  if (candidate?.finishReason && BLOCKING_FINISH_REASONS.has(candidate.finishReason)) {
    throw new GeminiError('blocked', `Gemini did not return feedback (${candidate.finishReason}).`);
  }
  throw new GeminiError('empty', 'Gemini returned an empty answer. Please try again.');
}

function toGeminiError(err: unknown): GeminiError {
  if (err instanceof GeminiError) return err;
  if (err instanceof TimeoutError) {
    return new GeminiError('timeout', 'Gemini took too long to answer. Please try again.');
  }
  if (err instanceof HttpErrorResponse) {
    const detail = googleErrorMessage(err);
    if (err.status === 0) {
      return new GeminiError('network', 'Could not reach the server. Check your connection.');
    }
    if (
      err.status === 401 ||
      err.status === 403 ||
      (err.status === 400 && /api[ _]?key/i.test(detail))
    ) {
      return new GeminiError(
        'auth',
        'The server could not authenticate with Gemini (API key missing or invalid). Please contact the administrator.',
      );
    }
    if (err.status === 429) {
      return new GeminiError(
        'rate-limit',
        'The Gemini request limit was reached. Please wait a minute and try again.',
      );
    }
    if (err.status >= 500) {
      return new GeminiError(
        'server',
        'The Gemini service is currently unavailable. Please try again later.',
      );
    }
    return new GeminiError(
      'unknown',
      `The request failed (HTTP ${err.status}${detail ? `: ${detail}` : ''}).`,
    );
  }
  return new GeminiError('unknown', UNKNOWN_ERROR_MESSAGE);
}

function googleErrorMessage(err: HttpErrorResponse): string {
  const body: unknown = err.error;
  if (body && typeof body === 'object' && 'error' in body) {
    const inner = (body as { error?: { message?: unknown } }).error;
    if (typeof inner?.message === 'string') return inner.message.slice(0, 200);
  }
  return '';
}
