import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject } from 'rxjs';
import { GeminiService } from '../../core/gemini/gemini.service';
import { SAMPLE_FEEDBACK } from '../../core/review/testing/sample-feedback';
import { AbstractStore } from '../../core/state/abstract.store';
import { DRAFT_STORAGE } from '../../core/state/draft-storage';
import { EditorPanel } from './editor-panel';

describe('EditorPanel', () => {
  let generate: ReturnType<typeof vi.fn<(prompt: string) => Observable<string>>>;

  async function setup(storage: Storage | null = null) {
    TestBed.configureTestingModule({
      providers: [
        { provide: DRAFT_STORAGE, useValue: storage },
        { provide: GeminiService, useValue: { generate } },
      ],
    });
    const fixture = TestBed.createComponent(EditorPanel);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const textarea = el.querySelector<HTMLTextAreaElement>('textarea')!;
    const button = el.querySelector<HTMLButtonElement>('button.check')!;
    const type = async (text: string) => {
      textarea.value = text;
      textarea.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    return { fixture, el, textarea, button, type, store: TestBed.inject(AbstractStore) };
  }

  afterEach(() => window.localStorage.clear());

  beforeEach(() => {
    generate = vi.fn<(prompt: string) => Observable<string>>(() => of(SAMPLE_FEEDBACK));
  });

  it('has a labelled textarea and the Gemini info strip', async () => {
    const { el, textarea } = await setup();
    expect(el.querySelector(`label[for="${textarea.id}"]`)).not.toBeNull();
    expect(el.querySelector('.info')?.textContent).toContain(
      'Your writing is being evaluated by Google Gemini',
    );
  });

  it('updates the word counter while typing', async () => {
    const { el, type, store } = await setup();
    const counter = () =>
      el.querySelector('[data-testid="word-count"]')!.textContent!.replace(/\s+/g, ' ').trim();

    expect(counter()).toBe('0 / 250 words');
    await type('Urban green spaces improve wellbeing.');
    expect(counter()).toBe('5 / 250 words');
    expect(store.abstract()).toBe('Urban green spaces improve wellbeing.');
  });

  it.each([
    [250, 'counter'],
    [251, 'counter--warn'],
    [270, 'counter--warn'],
    [271, 'counter--over'],
  ])('styles a %i-word abstract with %s', async (words, cls) => {
    const { el, type } = await setup();
    await type(Array.from({ length: words }, () => 'w').join(' '));
    expect(el.querySelector('[data-testid="word-count"]')!.classList).toContain(cls);
  });

  it('disables the button until there is text', async () => {
    const { button, type } = await setup();
    expect(button.disabled).toBe(true);
    await type('   ');
    expect(button.disabled).toBe(true);
    await type('Some text');
    expect(button.disabled).toBe(false);
  });

  it('shows a busy (but focusable) button while reviewing and the time afterwards', async () => {
    const response = new Subject<string>();
    generate.mockReturnValue(response);
    const { el, button, type, fixture } = await setup();
    await type('Some abstract text');
    expect(el.textContent).toContain('Not checked yet');

    button.click();
    await fixture.whenStable();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent).toContain('Reviewing abstract…');

    button.click();
    expect(generate).toHaveBeenCalledTimes(1);

    response.next(SAMPLE_FEEDBACK);
    await fixture.whenStable();
    expect(button.hasAttribute('aria-disabled')).toBe(false);
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(button.textContent).toContain('Check my abstract');
    expect(el.textContent).toContain('Last checked Just now');
  });

  it('announces review progress in a single live region', async () => {
    const response = new Subject<string>();
    generate.mockReturnValue(response);
    const { el, button, type, fixture } = await setup(window.localStorage);
    const announcer = () => el.querySelector('[data-testid="announcer"]')!.textContent!.trim();
    expect(el.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(announcer()).toBe('');

    await type('Some abstract text');
    button.click();
    await fixture.whenStable();
    expect(announcer()).toBe('Reviewing abstract…');

    response.next(SAMPLE_FEEDBACK);
    await fixture.whenStable();
    expect(announcer()).toContain('Review complete');
  });

  it('updates "Last checked" as time passes', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
    try {
      const { el, button, type, fixture } = await setup();
      await type('Some abstract text');
      button.click();
      await fixture.whenStable();
      expect(el.textContent).toContain('Last checked Just now');

      vi.advanceTimersByTime(61_000);
      await fixture.whenStable();
      expect(el.textContent).toContain('Last checked 1 min ago');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['Ctrl+Enter', { ctrlKey: true }],
    ['Cmd+Enter', { metaKey: true }],
  ])('checks with %s', async (_label, modifiers) => {
    const { textarea, type } = await setup();
    await type('Some abstract text');
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...modifiers }));
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('links the word counter and info to the textarea and states the limit in text', async () => {
    const { el, textarea, type } = await setup();
    expect(textarea.getAttribute('aria-describedby')).toBe('abstract-count abstract-info');
    expect(el.querySelector('#abstract-count')).not.toBeNull();
    expect(el.querySelector('#abstract-info')).not.toBeNull();

    await type(Array.from({ length: 271 }, () => 'w').join(' '));
    expect(el.querySelector('#abstract-count')!.textContent).toContain('over the 270-word limit');
  });

  it('shows "Not saved" with its reason when storage is unavailable', async () => {
    const { el } = await setup(null);
    const title = el.querySelector('.status-title')!;
    expect(title.textContent).toContain('Not saved');
    expect(title.querySelector('.visually-hidden')?.textContent).toContain('local storage');
  });

  it('shows "Saved" when storage works', async () => {
    const { el } = await setup(window.localStorage);
    expect(el.querySelector('.status-title')?.textContent?.trim()).toBe('Saved');
  });
});
