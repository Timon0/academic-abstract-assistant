import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GeminiService } from '../../core/gemini/gemini.service';
import { AbstractStore, DEFAULT_TITLE } from '../../core/state/abstract.store';
import { DRAFT_STORAGE } from '../../core/state/draft-storage';
import { AppHeader, DISCIPLINES } from './app-header';

describe('AppHeader', () => {
  async function setup() {
    TestBed.configureTestingModule({
      providers: [
        { provide: DRAFT_STORAGE, useValue: null },
        { provide: GeminiService, useValue: { generate: () => of('') } },
      ],
    });
    const fixture = TestBed.createComponent(AppHeader);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, store: TestBed.inject(AbstractStore) };
  }

  it('shows the brand', async () => {
    const { el } = await setup();
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('ThesisCheck');
  });

  it('offers only HCI as an enabled discipline, selected by default', async () => {
    const { el } = await setup();
    const select = el.querySelector<HTMLSelectElement>('select#discipline')!;
    const options = Array.from(select.options);

    expect(options).toHaveLength(DISCIPLINES.length);
    expect(select.value).toBe('hci-cs');
    expect(options.filter((o) => !o.disabled).map((o) => o.textContent?.trim())).toEqual([
      'HCI - Computer Science',
    ]);
    expect(
      options.filter((o) => o.disabled).every((o) => o.textContent?.includes('(In progress)')),
    ).toBe(true);
    expect(el.querySelector('label[for="discipline"]')).not.toBeNull();
  });

  describe('title editor', () => {
    async function startEditing() {
      const ctx = await setup();
      ctx.el.querySelector<HTMLButtonElement>('.title-button')!.click();
      await ctx.fixture.whenStable();
      const input = ctx.el.querySelector<HTMLInputElement>('.title-input')!;
      return { ...ctx, input };
    }

    it('shows the default title with an edit button', async () => {
      const { el } = await setup();
      const button = el.querySelector('.title-button')!;
      expect(button.textContent).toContain(DEFAULT_TITLE);
      expect(button.getAttribute('aria-label')).toBe(`Edit title: ${DEFAULT_TITLE}`);
    });

    it('switches to a focused input when clicked', async () => {
      const { input } = await startEditing();
      expect(input).not.toBeNull();
      expect(document.activeElement).toBe(input);
      expect(input.maxLength).toBe(120);
    });

    it('commits on Enter', async () => {
      const { input, store, fixture, el } = await startEditing();
      input.value = '  Green spaces study ';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await fixture.whenStable();

      expect(store.title()).toBe('Green spaces study');
      expect(el.querySelector('.title-input')).toBeNull();
      expect(el.querySelector('.title-button')?.textContent).toContain('Green spaces study');
    });

    it('commits on blur', async () => {
      const { input, store, fixture, el } = await startEditing();
      input.value = 'Blurred title';
      input.dispatchEvent(new Event('blur'));
      await fixture.whenStable();
      expect(store.title()).toBe('Blurred title');
      expect(el.querySelector('.title-input')).toBeNull();
    });

    it('cancels on Escape without committing (also not on the following blur)', async () => {
      const { input, store, fixture, el } = await startEditing();
      input.value = 'Discarded';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      input.dispatchEvent(new Event('blur'));
      await fixture.whenStable();

      expect(store.title()).toBe('');
      expect(el.querySelector('.title-input')).toBeNull();
    });

    it.each(['Enter', 'Escape'])('returns focus to the title button after %s', async (key) => {
      const { input, fixture, el } = await startEditing();
      input.dispatchEvent(new KeyboardEvent('keydown', { key }));
      await fixture.whenStable();
      expect(document.activeElement).toBe(el.querySelector('.title-button'));
    });

    it('falls back to the default title when committing a blank title', async () => {
      const { input, store, fixture, el } = await startEditing();
      input.value = '   ';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await fixture.whenStable();
      expect(store.title()).toBe('');
      expect(el.querySelector('.title-button')?.textContent).toContain(DEFAULT_TITLE);
    });

    it('ignores Enter while an IME composition is in progress', async () => {
      const { input, store, el } = await startEditing();
      input.value = 'half-typed';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      expect(store.title()).toBe('');
      expect(el.querySelector('.title-input')).not.toBeNull();
    });
  });
});
