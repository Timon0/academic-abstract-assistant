import { TestBed } from '@angular/core/testing';
import { EMPTY, Observable, of, Subject, throwError } from 'rxjs';
import { GeminiError, GeminiService, UNKNOWN_ERROR_MESSAGE } from '../gemini/gemini.service';
import { SAMPLE_FEEDBACK, SAMPLE_REJECTION } from '../review/testing/sample-feedback';
import { AbstractStore, DEFAULT_TITLE } from './abstract.store';
import { DRAFT_STORAGE, DRAFT_STORAGE_KEY, loadDraft, TITLE_MAX_LENGTH } from './draft-storage';

class MemoryStorage implements Storage {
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

describe('AbstractStore', () => {
  let storage: MemoryStorage;
  let generate: ReturnType<typeof vi.fn<(prompt: string) => Observable<string>>>;

  function createStore(storageOverride: Storage | null = storage): AbstractStore {
    TestBed.configureTestingModule({
      providers: [
        { provide: DRAFT_STORAGE, useValue: storageOverride },
        { provide: GeminiService, useValue: { generate } },
      ],
    });
    return TestBed.inject(AbstractStore);
  }

  beforeEach(() => {
    storage = new MemoryStorage();
    generate = vi.fn<(prompt: string) => Observable<string>>(() => of(SAMPLE_FEEDBACK));
  });

  describe('draft', () => {
    it('starts empty with the default title', () => {
      const store = createStore();
      expect(store.title()).toBe('');
      expect(store.displayTitle()).toBe(DEFAULT_TITLE);
      expect(store.abstract()).toBe('');
      expect(store.wordCount()).toBe(0);
    });

    it('trims the title and falls back to the default for blank titles', () => {
      const store = createStore();
      store.setTitle('   ');
      expect(store.title()).toBe('');
      expect(store.displayTitle()).toBe(DEFAULT_TITLE);
    });

    it('clamps long titles, also when loaded from storage', () => {
      storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ title: 'x'.repeat(500), abstract: '' }));
      const store = createStore();
      expect(store.title()).toHaveLength(TITLE_MAX_LENGTH);
      store.setTitle('y'.repeat(200));
      expect(store.title()).toHaveLength(TITLE_MAX_LENGTH);
    });

    it('round-trips title and abstract through storage', () => {
      const first = createStore();
      first.setTitle('  My paper ');
      first.setAbstract('a b c');
      TestBed.tick();
      TestBed.resetTestingModule();

      const second = createStore();
      expect(second.title()).toBe('My paper');
      expect(second.abstract()).toBe('a b c');
      expect(second.wordCount()).toBe(3);
      expect(JSON.parse(storage.getItem(DRAFT_STORAGE_KEY)!)).toEqual({
        title: 'My paper',
        abstract: 'a b c',
      });
    });

    it('writes the loaded draft once on startup', () => {
      storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ title: 't', abstract: 'x' }));
      storage.writes = 0;
      createStore();
      TestBed.tick();
      expect(storage.writes).toBe(1);
    });

    it.each(['not json', '42', 'null', '[]', '"str"', '{"title":5,"abstract":["x"]}'])(
      'ignores corrupted storage content %j',
      (raw) => {
        storage.setItem(DRAFT_STORAGE_KEY, raw);
        const store = createStore();
        expect(store.title()).toBe('');
        expect(store.abstract()).toBe('');
      },
    );

    it('returns an empty draft when reading storage throws', () => {
      const throwing = {
        getItem: () => {
          throw new Error('denied');
        },
      } as unknown as Storage;
      expect(loadDraft(throwing)).toEqual({ title: '', abstract: '' });
    });

    it('reports a failed save when storage is full', () => {
      const store = createStore();
      TestBed.tick();
      storage.failWrites = true;
      store.setAbstract('text');
      TestBed.tick();
      expect(store.saveStatus()).toBe('failed');
    });

    it('works without storage and reports it immediately', () => {
      const store = createStore(null);
      expect(store.saveStatus()).toBe('failed');
      store.setAbstract('text');
      TestBed.tick();
      expect(store.saveStatus()).toBe('failed');
      expect(store.wordCount()).toBe(1);
    });

    it('provides null storage when localStorage access throws', () => {
      const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError');
      });
      try {
        TestBed.configureTestingModule({});
        expect(TestBed.inject(DRAFT_STORAGE)).toBeNull();
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('check', () => {
    it('does nothing for an empty abstract', () => {
      const store = createStore();
      store.setAbstract('   ');
      store.check();
      expect(generate).not.toHaveBeenCalled();
      expect(store.request().status).toBe('idle');
    });

    it('sends the filled prompt and stores the parsed review', () => {
      const store = createStore();
      store.setAbstract('We surveyed 412 residents.');
      store.check();

      const prompt = generate.mock.calls[0][0];
      expect(prompt).toContain('the abstract has 4 words');
      expect(prompt.endsWith('We surveyed 412 residents.')).toBe(true);
      expect(store.request().status).toBe('done');
      expect(store.criteria()).toHaveLength(7);
      expect(store.counts()).toEqual({ met: 2, almost: 4, not: 1 });
      expect(store.lastCheckedAt()).toBeInstanceOf(Date);
      expect(store.isOutdated()).toBe(false);
    });

    it('is loading while the request runs and ignores double submits', () => {
      const response = new Subject<string>();
      generate.mockReturnValue(response);
      const store = createStore();
      store.setAbstract('text');

      store.check();
      store.check();

      expect(generate).toHaveBeenCalledTimes(1);
      expect(store.isLoading()).toBe(true);
      expect(store.canCheck()).toBe(false);

      response.next(SAMPLE_FEEDBACK);
      response.complete();
      expect(store.isLoading()).toBe(false);
      expect(store.canCheck()).toBe(true);
    });

    it('marks feedback as outdated when the abstract is edited during or after the request', () => {
      const response = new Subject<string>();
      generate.mockReturnValue(response);
      const store = createStore();
      store.setAbstract('original text');
      store.check();

      store.setAbstract('edited text');
      response.next(SAMPLE_FEEDBACK);

      expect(store.result()?.checkedText).toBe('original text');
      expect(store.isOutdated()).toBe(true);

      store.setAbstract('  original text  ');
      expect(store.isOutdated()).toBe(false);
    });

    it('keeps the previous result while re-checking and after an error', () => {
      const store = createStore();
      store.setAbstract('text');
      store.check();
      const first = store.result();

      const response = new Subject<string>();
      generate.mockReturnValue(response);
      store.check();
      expect(store.isLoading()).toBe(true);
      expect(store.result()).toBe(first);

      response.error(new GeminiError('rate-limit', 'Slow down'));
      expect(store.request()).toEqual({
        status: 'error',
        kind: 'rate-limit',
        message: 'Slow down',
      });
      expect(store.result()).toBe(first);
      expect(store.lastCheckedAt()).toBe(first?.checkedAt);
    });

    it('stores a rejection as feedback without criteria', () => {
      generate.mockReturnValue(of(SAMPLE_REJECTION));
      const store = createStore();
      store.setAbstract('Dear Professor');
      store.check();

      expect(store.feedback()).toEqual({ kind: 'rejected', message: SAMPLE_REJECTION });
      expect(store.criteria()).toEqual([]);
      expect(store.counts()).toEqual({ met: 0, almost: 0, not: 0 });
    });

    it('maps unexpected async errors to an unknown error', () => {
      generate.mockReturnValue(throwError(() => new Error('boom')));
      const store = createStore();
      store.setAbstract('text');
      store.check();

      expect(store.request()).toEqual({
        status: 'error',
        kind: 'unknown',
        message: UNKNOWN_ERROR_MESSAGE,
      });
    });

    it('does not get stuck in loading when the request throws synchronously', () => {
      generate.mockImplementation(() => {
        throw new Error('sync failure');
      });
      const store = createStore();
      store.setAbstract('text');
      store.check();

      expect(store.request()).toMatchObject({ status: 'error', kind: 'unknown' });
      expect(store.canCheck()).toBe(true);
    });

    it('reports an empty answer when the request completes without a value', () => {
      generate.mockReturnValue(EMPTY);
      const store = createStore();
      store.setAbstract('text');
      store.check();
      expect(store.request()).toMatchObject({ status: 'error', kind: 'empty' });
    });

    it('unsubscribes a pending request when the store is destroyed', () => {
      const response = new Subject<string>();
      generate.mockReturnValue(response);
      const store = createStore();
      store.setAbstract('text');
      store.check();
      expect(response.observed).toBe(true);

      TestBed.resetTestingModule();
      expect(response.observed).toBe(false);
    });
  });

  describe('filter', () => {
    it('toggles a rating filter and narrows the visible criteria', () => {
      const store = createStore();
      store.setAbstract('text');
      store.check();

      store.toggleFilter('not');
      expect(store.visibleCriteria().map((c) => c.id)).toEqual(['precision']);

      store.toggleFilter('almost');
      expect(store.visibleCriteria()).toHaveLength(4);

      store.toggleFilter('almost');
      expect(store.filter()).toBeNull();
      expect(store.visibleCriteria()).toHaveLength(7);
    });

    it('resets the filter when a new review arrives', () => {
      const store = createStore();
      store.setAbstract('text');
      store.check();
      store.toggleFilter('met');

      store.check();
      expect(store.filter()).toBeNull();
    });
  });
});
