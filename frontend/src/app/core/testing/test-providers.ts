import { Provider } from '@angular/core';
import { Observable, of } from 'rxjs';
import type { Mock } from 'vitest';
import { GeminiService } from '../gemini/gemini.service';
import { SAMPLE_FEEDBACK } from '../review/testing/sample-feedback';
import { DRAFT_STORAGE } from '../state/draft-storage';

/** Shared helpers for unit/component tests (excluded from the app build). */

export type GenerateFn = (prompt: string) => Observable<string>;
export type GenerateMock = Mock<GenerateFn>;

/** Fake for GeminiService.generate that answers with the given model text. */
export function createGenerateMock(answer: string = SAMPLE_FEEDBACK): GenerateMock {
  return vi.fn<GenerateFn>(() => of(answer));
}

/** Providers for anything built on AbstractStore: fake Gemini and the given draft storage. */
export function provideTestStore(generate: GenerateFn, storage: Storage | null = null): Provider[] {
  return [
    { provide: DRAFT_STORAGE, useValue: storage },
    { provide: GeminiService, useValue: { generate } },
  ];
}

/** In-memory Web Storage; can simulate a full storage and counts writes. */
export class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  failWrites = false;
  writes = 0;
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new DOMException('full', 'QuotaExceededError');
    this.writes++;
    this.data.set(key, value);
  }
}
