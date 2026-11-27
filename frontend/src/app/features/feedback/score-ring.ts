import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const RADIUS = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Circular progress showing the share of criteria rated Met (0–100). */
@Component({
  selector: 'app-score-ring',
  template: `
    <svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">
      <circle class="track" cx="24" cy="24" [attr.r]="radius" />
      <circle
        class="value"
        cx="24"
        cy="24"
        [attr.r]="radius"
        [attr.stroke-dasharray]="circumference"
        [attr.stroke-dashoffset]="offset()"
      />
    </svg>
    <span class="label" aria-hidden="true">{{ clamped() }}</span>
  `,
  styles: `
    :host {
      position: relative;
      display: inline-grid;
      place-items: center;
    }
    svg {
      transform: rotate(-90deg);
    }
    circle {
      fill: none;
      stroke-width: 6;
    }
    .track {
      stroke: var(--color-primary-soft);
    }
    .value {
      stroke: var(--color-primary);
      stroke-linecap: round;
      transition: stroke-dashoffset 0.6s ease;
    }
    .label {
      position: absolute;
      font-size: 0.875rem;
      font-weight: 600;
    }
  `,
  host: {
    role: 'img',
    '[attr.aria-label]': 'ariaLabel()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScoreRing {
  readonly score = input.required<number>();
  readonly met = input.required<number>();
  readonly total = input.required<number>();

  protected readonly radius = RADIUS;
  protected readonly circumference = CIRCUMFERENCE;
  protected readonly clamped = computed(() => Math.min(100, Math.max(0, Math.round(this.score()))));
  protected readonly offset = computed(() => CIRCUMFERENCE * (1 - this.clamped() / 100));
  protected readonly ariaLabel = computed(
    () => `Score ${this.clamped()} of 100: ${this.met()} of ${this.total()} criteria met`,
  );
}
