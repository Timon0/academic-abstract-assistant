import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import {
  GEMINI_MODEL,
  GEMINI_TIMEOUT_MS,
  GeminiError,
  GeminiErrorKind,
  GeminiService,
} from './gemini.service';

const URL = `/api/gemini/v1beta/models/${GEMINI_MODEL}:generateContent`;

describe('GeminiService', () => {
  let service: GeminiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(GeminiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  async function expectError(promise: Promise<unknown>, kind: GeminiErrorKind) {
    const error = await promise.then(
      () => {
        throw new Error('expected an error');
      },
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GeminiError);
    expect((error as GeminiError).kind).toBe(kind);
    return error as GeminiError;
  }

  it('posts the prompt as a single user message to the same-origin proxy', async () => {
    const result = firstValueFrom(service.generate('Hello prompt'));

    const req = http.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'Hello prompt' }] }],
    });
    expect(req.request.headers.has('x-goog-api-key')).toBe(false);
    req.flush({ candidates: [{ content: { parts: [{ text: 'Answer' }] } }] });

    expect(await result).toBe('Answer');
  });

  it('joins text parts, skips thought parts and trims', async () => {
    const result = firstValueFrom(service.generate('p'));
    http.expectOne(URL).flush({
      candidates: [
        {
          content: {
            parts: [
              { text: 'thinking...', thought: true },
              { text: '  Part 1 ' },
              { text: 'Part 2  ' },
            ],
          },
        },
      ],
    });
    expect(await result).toBe('Part 1 Part 2');
  });

  it('reports a blocked prompt', async () => {
    const result = firstValueFrom(service.generate('p'));
    http.expectOne(URL).flush({ promptFeedback: { blockReason: 'SAFETY' } });
    const error = await expectError(result, 'blocked');
    expect(error.message).toContain('SAFETY');
  });

  it('returns partial text even when the candidate stopped early (parser decides)', async () => {
    const result = firstValueFrom(service.generate('p'));
    http.expectOne(URL).flush({
      candidates: [{ content: { parts: [{ text: 'Partial' }] }, finishReason: 'MAX_TOKENS' }],
    });
    expect(await result).toBe('Partial');
  });

  it('reports a candidate stopped for safety without text as blocked', async () => {
    const result = firstValueFrom(service.generate('p'));
    http.expectOne(URL).flush({ candidates: [{ finishReason: 'SAFETY' }] });
    await expectError(result, 'blocked');
  });

  it.each([
    ['no candidates', {}],
    [
      'empty text',
      { candidates: [{ content: { parts: [{ text: '   ' }] }, finishReason: 'STOP' }] },
    ],
    ['null body', null],
  ])('reports an empty answer (%s)', async (_label, body) => {
    const result = firstValueFrom(service.generate('p'));
    http.expectOne(URL).flush(body);
    await expectError(result, 'empty');
  });

  it.each<[number, object | null, GeminiErrorKind]>([
    [401, null, 'auth'],
    [403, { error: { message: 'Permission denied' } }, 'auth'],
    [400, { error: { message: 'API key not valid. Please pass a valid API key.' } }, 'auth'],
    [429, { error: { message: 'Resource exhausted' } }, 'rate-limit'],
    [500, null, 'server'],
    [503, null, 'server'],
    [404, { error: { message: 'model not found' } }, 'unknown'],
    [400, { error: { message: 'User location is not supported for the API use.' } }, 'unknown'],
  ])('maps HTTP %i to %s', async (status, body, kind) => {
    const result = firstValueFrom(service.generate('p'));
    http.expectOne(URL).flush(body, { status, statusText: 'Error' });
    await expectError(result, kind);
  });

  it('includes the Google error detail for unknown errors', async () => {
    const result = firstValueFrom(service.generate('p'));
    http
      .expectOne(URL)
      .flush({ error: { message: 'model not found' } }, { status: 404, statusText: 'Not Found' });
    const error = await expectError(result, 'unknown');
    expect(error.message).toBe('The request failed (HTTP 404: model not found).');
  });

  it('maps a network failure', async () => {
    const result = firstValueFrom(service.generate('p'));
    http.expectOne(URL).error(new ProgressEvent('error'), { status: 0 });
    await expectError(result, 'network');
  });

  it('times out after GEMINI_TIMEOUT_MS', async () => {
    vi.useFakeTimers();
    const result = firstValueFrom(service.generate('p'));
    const req = http.expectOne(URL);

    vi.advanceTimersByTime(GEMINI_TIMEOUT_MS + 1);

    await expectError(result, 'timeout');
    expect(req.cancelled).toBe(true);
  });
});
