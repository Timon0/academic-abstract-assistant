import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { map, Subscription } from 'rxjs';
import {
  GeminiError,
  GeminiErrorKind,
  GeminiService,
  UNKNOWN_ERROR_MESSAGE,
} from '../gemini/gemini.service';
import { parseFeedback } from '../review/feedback-parser';
import { buildPrompt } from '../review/prompt';
import { CriterionFeedback, ParsedFeedback, Rating } from '../review/review.models';
import { countWords } from '../review/word-count';
import { DRAFT_STORAGE, loadDraft, normalizeTitle, saveDraft } from './draft-storage';

export const DEFAULT_TITLE = 'Untitled abstract';

/** State of the current/most recent request. */
export type RequestState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'done' }
  | { readonly status: 'error'; readonly kind: GeminiErrorKind; readonly message: string };

/** The most recent successful review; kept while a new request runs or fails. */
export interface ReviewResult {
  readonly feedback: ParsedFeedback;
  readonly checkedAt: Date;
  /** The exact abstract text that was reviewed. */
  readonly checkedText: string;
}

export type SaveStatus = 'saved' | 'failed';

/** Application state: the draft (persisted), the review request and the feedback filter. */
@Injectable({ providedIn: 'root' })
export class AbstractStore {
  private readonly gemini = inject(GeminiService);
  private readonly storage = inject(DRAFT_STORAGE);
  private pending?: Subscription;
  private requestId = 0;

  private readonly initial = loadDraft(this.storage);
  private readonly _title = signal(this.initial.title);
  private readonly _abstract = signal(this.initial.abstract);
  private readonly _request = signal<RequestState>({ status: 'idle' });
  private readonly _result = signal<ReviewResult | null>(null);
  private readonly _filter = signal<Rating | null>(null);
  private readonly _saveStatus = signal<SaveStatus>(this.storage ? 'saved' : 'failed');

  readonly title = this._title.asReadonly();
  readonly abstract = this._abstract.asReadonly();
  readonly request = this._request.asReadonly();
  readonly result = this._result.asReadonly();
  /** Rating the feedback list is filtered by; `null` shows all criteria. */
  readonly filter = this._filter.asReadonly();
  readonly saveStatus = this._saveStatus.asReadonly();

  readonly displayTitle = computed(() => this._title().trim() || DEFAULT_TITLE);
  readonly wordCount = computed(() => countWords(this._abstract()));
  readonly isLoading = computed(() => this._request().status === 'loading');
  readonly canCheck = computed(() => this.wordCount() > 0 && !this.isLoading());

  readonly feedback = computed(() => this._result()?.feedback ?? null);
  readonly lastCheckedAt = computed(() => this._result()?.checkedAt ?? null);
  /** True when the abstract was edited after the shown feedback was produced. */
  readonly isOutdated = computed(() => {
    const result = this._result();
    return result !== null && result.checkedText !== this._abstract().trim();
  });

  /** All criteria of the latest structured review (empty otherwise). */
  readonly criteria = computed<readonly CriterionFeedback[]>(() => {
    const feedback = this.feedback();
    return feedback?.kind === 'review' ? feedback.criteria : [];
  });

  readonly counts = computed<Record<Rating, number>>(() => {
    const counts: Record<Rating, number> = { met: 0, almost: 0, not: 0 };
    for (const c of this.criteria()) counts[c.rating]++;
    return counts;
  });

  readonly visibleCriteria = computed(() => {
    const filter = this._filter();
    return filter ? this.criteria().filter((c) => c.rating === filter) : this.criteria();
  });

  constructor() {
    // Persists on every change; the first run re-writes the loaded draft, which also keeps
    // saveStatus accurate from the start. One small setItem per change is cheap.
    effect(() => {
      const ok = saveDraft(this.storage, { title: this._title(), abstract: this._abstract() });
      this._saveStatus.set(ok ? 'saved' : 'failed');
    });
    inject(DestroyRef).onDestroy(() => this.pending?.unsubscribe());
  }

  setTitle(title: string): void {
    this._title.set(normalizeTitle(title));
  }

  setAbstract(text: string): void {
    this._abstract.set(text);
  }

  toggleFilter(rating: Rating): void {
    this._filter.update((current) => (current === rating ? null : rating));
  }

  /** Sends the abstract for review. Ignored while a request is running or the text is empty. */
  check(): void {
    if (!this.canCheck()) return;
    const text = this._abstract().trim();
    const id = ++this.requestId;
    this.pending?.unsubscribe();
    this._request.set({ status: 'loading' });

    try {
      this.pending = this.gemini
        .generate(buildPrompt(text))
        .pipe(map(parseFeedback))
        .subscribe({
          next: (feedback) => {
            if (id !== this.requestId) return;
            this._filter.set(null);
            this._result.set({ feedback, checkedAt: new Date(), checkedText: text });
            this._request.set({ status: 'done' });
          },
          error: (err: unknown) => {
            if (id === this.requestId) this.fail(err);
          },
          complete: () => {
            // Completed without a value: never leave the UI stuck in "loading".
            if (id === this.requestId && this._request().status === 'loading') {
              this.fail(
                new GeminiError('empty', 'Gemini returned an empty answer. Please try again.'),
              );
            }
          },
        });
    } catch (err) {
      this.fail(err);
    }
  }

  private fail(err: unknown): void {
    const error =
      err instanceof GeminiError ? err : new GeminiError('unknown', UNKNOWN_ERROR_MESSAGE);
    this._request.set({ status: 'error', kind: error.kind, message: error.message });
  }
}
