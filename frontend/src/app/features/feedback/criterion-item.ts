import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CriterionFeedback, RATING_LABELS } from '../../core/review/review.models';
import { Icon } from '../../shared/icon';

/** One accordion row: number, criterion name, rating badge and expandable details. */
@Component({
  selector: 'app-criterion-item',
  imports: [Icon],
  templateUrl: './criterion-item.html',
  styleUrl: './criterion-item.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.open]': 'expanded()' },
})
export class CriterionItem {
  readonly criterion = input.required<CriterionFeedback>();
  /** 1-based position in the visible list. */
  readonly position = input.required<number>();
  readonly expanded = input(false);
  readonly toggled = output<void>();

  protected readonly number = computed(() => String(this.position()).padStart(2, '0'));
  protected readonly ratingLabel = computed(() => RATING_LABELS[this.criterion().rating]);
  protected readonly panelId = computed(() => `feedback-criterion-${this.criterion().id}-details`);
  protected readonly buttonId = computed(() => `feedback-criterion-${this.criterion().id}`);
  protected readonly hasDetails = computed(() => {
    const c = this.criterion();
    return Boolean(c.comment || c.expected || c.current || c.nextStep);
  });
}
