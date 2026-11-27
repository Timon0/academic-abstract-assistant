import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import {
  CRITERIA,
  CriterionFeedback,
  CriterionId,
  Rating,
  RATING_LABELS,
} from '../../core/review/review.models';
import { AbstractStore } from '../../core/state/abstract.store';
import { Icon } from '../../shared/icon';
import { CriterionItem } from './criterion-item';
import { ScoreRing } from './score-ring';

const TILE_ORDER: readonly Rating[] = ['met', 'almost', 'not'];

/** Opens the first criterion that needs the most work, like the design's default view. */
function defaultExpanded(criteria: readonly CriterionFeedback[]): ReadonlySet<CriterionId> {
  const first =
    criteria.find((c) => c.rating === 'not') ?? criteria.find((c) => c.rating === 'almost');
  return new Set(first ? [first.id] : []);
}

@Component({
  selector: 'app-feedback-panel',
  imports: [CriterionItem, Icon, ScoreRing],
  templateUrl: './feedback-panel.html',
  styleUrl: './feedback-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeedbackPanel {
  protected readonly store = inject(AbstractStore);
  protected readonly total = CRITERIA.length;
  protected readonly tiles = TILE_ORDER.map((rating) => ({ rating, label: RATING_LABELS[rating] }));

  protected readonly feedback = this.store.feedback;
  protected readonly score = computed(() => {
    const feedback = this.feedback();
    return feedback?.kind === 'review' ? feedback.score : 0;
  });

  /** Expanded rows; reset to the default whenever a new review arrives. */
  protected readonly expanded = linkedSignal(() => defaultExpanded(this.store.criteria()));

  protected toggle(id: CriterionId): void {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
