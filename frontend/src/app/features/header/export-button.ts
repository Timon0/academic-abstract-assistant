import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { buildMarkdownReport, exportFileName } from '../../core/export/export-markdown';
import { FileDownloadService } from '../../core/export/file-download.service';
import { AbstractStore } from '../../core/state/abstract.store';
import { Icon } from '../../shared/icon';

let nextId = 0;

const UNAVAILABLE_HINT = 'Check your abstract first to export the feedback.';

/**
 * Downloads the latest review as a Markdown report. Until there is one the button stays
 * focusable (aria-disabled) so keyboard and screen-reader users get the explanation.
 */
@Component({
  selector: 'app-export-button',
  imports: [Icon],
  template: `
    <button
      type="button"
      class="export"
      [attr.aria-disabled]="unavailable() || null"
      [attr.aria-describedby]="unavailable() ? hintId : null"
      [attr.title]="unavailable() ? hint : null"
      (click)="export()"
    >
      <app-icon name="download" />
      Export
    </button>
    <span [id]="hintId" class="visually-hidden">{{ hint }}</span>
  `,
  styles: `
    .export {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-2) var(--space-4);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      font-size: 0.875rem;
      font-weight: 600;
      cursor: pointer;

      &:hover:not([aria-disabled='true']) {
        border-color: var(--color-primary);
        color: var(--color-primary);
      }

      &[aria-disabled='true'] {
        opacity: 0.55;
        cursor: not-allowed;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportButton {
  /** Label of the selected discipline, written into the report. */
  readonly discipline = input.required<string>();

  protected readonly store = inject(AbstractStore);
  private readonly downloads = inject(FileDownloadService);
  protected readonly hint = UNAVAILABLE_HINT;
  protected readonly hintId = `export-hint-${nextId++}`;
  protected readonly unavailable = computed(() => this.store.result() === null);

  protected export(): void {
    const result = this.store.result();
    if (!result) return;
    const title = this.store.displayTitle();
    const report = buildMarkdownReport({
      title,
      discipline: this.discipline(),
      abstract: result.checkedText,
      feedback: result.feedback,
      checkedAt: result.checkedAt,
    });
    this.downloads.downloadText(exportFileName(title), report);
  }
}
