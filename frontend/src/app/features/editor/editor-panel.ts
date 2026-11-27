import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { WORD_LIMIT, WORD_LIMIT_HARD } from '../../core/review/prompt';
import { AbstractStore } from '../../core/state/abstract.store';
import { Icon } from '../../shared/icon';
import { formatRelativeTime } from '../../shared/relative-time';

const CLOCK_INTERVAL_MS = 30_000;

@Component({
  selector: 'app-editor-panel',
  imports: [Icon],
  templateUrl: './editor-panel.html',
  styleUrl: './editor-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorPanel {
  protected readonly store = inject(AbstractStore);
  protected readonly wordLimit = WORD_LIMIT;
  protected readonly wordLimitHard = WORD_LIMIT_HARD;
  protected readonly notSavedReason = 'your browser blocks local storage or it is full';

  /** Ticks so that "Last checked …" stays current. */
  private readonly now = signal(new Date());

  protected readonly lengthState = computed(() => {
    const count = this.store.wordCount();
    if (count > WORD_LIMIT_HARD) return 'over';
    if (count > WORD_LIMIT) return 'warn';
    return 'ok';
  });

  protected readonly lastChecked = computed(() => {
    const checkedAt = this.store.lastCheckedAt();
    return checkedAt
      ? `Last checked ${formatRelativeTime(checkedAt, this.now())}`
      : 'Not checked yet';
  });

  /** Screen-reader message; changes only on events, never with the clock or each keystroke. */
  protected readonly announcement = computed(() => {
    const request = this.store.request();
    switch (request.status) {
      case 'loading':
        return 'Reviewing abstract…';
      case 'done':
        return 'Review complete. The feedback is shown in the AI review panel.';
      case 'error':
        return `Review failed: ${request.message}`;
      default:
        return this.store.saveStatus() === 'failed' ? 'Your draft cannot be saved.' : '';
    }
  });

  constructor() {
    const timer = setInterval(() => this.now.set(new Date()), CLOCK_INTERVAL_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected onInput(event: Event): void {
    this.store.setAbstract((event.target as HTMLTextAreaElement).value);
  }

  protected check(): void {
    this.now.set(new Date());
    this.store.check();
  }
}
