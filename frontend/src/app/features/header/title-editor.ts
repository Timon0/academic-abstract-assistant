import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { AbstractStore } from '../../core/state/abstract.store';
import { TITLE_MAX_LENGTH } from '../../core/state/draft-storage';
import { Icon } from '../../shared/icon';

/** Inline-editable abstract title: Enter/blur commits, Escape cancels. */
@Component({
  selector: 'app-title-editor',
  imports: [Icon],
  template: `
    @if (editing()) {
      <input
        #input
        class="title-input"
        type="text"
        aria-label="Abstract title"
        [attr.maxlength]="maxLength"
        [value]="store.title()"
        [placeholder]="store.displayTitle()"
        (keydown.enter)="onEnter($event, input.value)"
        (keydown.escape)="cancel()"
        (blur)="commit(input.value)"
      />
    } @else {
      <button
        #button
        type="button"
        class="title-button"
        [attr.aria-label]="'Edit title: ' + store.displayTitle()"
        (click)="editing.set(true)"
      >
        <span class="dot" aria-hidden="true"></span>
        <span class="text">{{ store.displayTitle() }}</span>
        <app-icon name="pencil" [size]="14" />
      </button>
    }
  `,
  styleUrl: './title-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TitleEditor {
  protected readonly store = inject(AbstractStore);
  protected readonly editing = signal(false);
  protected readonly maxLength = TITLE_MAX_LENGTH;
  private readonly injector = inject(Injector);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('input');
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');

  constructor() {
    afterRenderEffect(() => {
      const el = this.input()?.nativeElement;
      if (el) {
        el.focus();
        el.select();
      }
    });
  }

  protected onEnter(event: Event, value: string): void {
    if ((event as KeyboardEvent).isComposing) return; // IME still composing (e.g. CJK input)
    this.commit(value);
    this.restoreFocus();
  }

  protected commit(value: string): void {
    if (!this.editing()) return; // blur fires after Enter/Escape removed the input
    this.editing.set(false);
    this.store.setTitle(value);
  }

  protected cancel(): void {
    this.editing.set(false);
    this.restoreFocus();
  }

  /** Keyboard users keep their place: focus returns to the title button. */
  private restoreFocus(): void {
    afterNextRender(() => this.button()?.nativeElement.focus(), { injector: this.injector });
  }
}
