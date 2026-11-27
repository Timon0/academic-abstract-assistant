import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { GeminiError, GeminiService } from '../../core/gemini/gemini.service';
import { SAMPLE_FEEDBACK, SAMPLE_REJECTION } from '../../core/review/testing/sample-feedback';
import { AbstractStore } from '../../core/state/abstract.store';
import { DRAFT_STORAGE } from '../../core/state/draft-storage';
import { FeedbackPanel } from './feedback-panel';

describe('FeedbackPanel', () => {
  let generate: ReturnType<typeof vi.fn<(prompt: string) => Observable<string>>>;
  let fixture: ComponentFixture<FeedbackPanel>;
  let store: AbstractStore;
  let el: HTMLElement;

  beforeEach(async () => {
    generate = vi.fn<(prompt: string) => Observable<string>>(() => of(SAMPLE_FEEDBACK));
    TestBed.configureTestingModule({
      providers: [
        { provide: DRAFT_STORAGE, useValue: null },
        { provide: GeminiService, useValue: { generate } },
      ],
    });
    fixture = TestBed.createComponent(FeedbackPanel);
    store = TestBed.inject(AbstractStore);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  async function review(answer: Observable<string> = of(SAMPLE_FEEDBACK)) {
    generate.mockReturnValue(answer);
    store.setAbstract('Some abstract text');
    store.check();
    await fixture.whenStable();
  }

  const q = (selector: string) => el.querySelector(selector);
  const rows = () => Array.from(el.querySelectorAll('app-criterion-item'));
  const rowText = (row: Element) =>
    ['.number', '.name', '.badge'].map((s) => row.querySelector(s)!.textContent!.trim()).join(' ');
  const tile = (label: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.tile')).find((t) =>
      t.textContent!.includes(label),
    )!;

  it('shows the empty state before the first check', () => {
    expect(q('[data-testid="empty"]')?.textContent).toContain('Check my abstract');
    expect(q('app-score-ring')).toBeNull();
    expect(rows()).toHaveLength(0);
  });

  it('shows a loading notice while the first review runs', async () => {
    await review(new Subject<string>());
    expect(q('[data-testid="loading"]')).not.toBeNull();
    expect(q('[data-testid="empty"]')).toBeNull();
  });

  it('renders score, tile counts and all seven criteria in prompt order', async () => {
    await review();

    expect(q('app-score-ring')?.getAttribute('aria-label')).toBe(
      'Score 29 of 100: 2 of 7 criteria met',
    );
    expect(tile('Met').textContent).toContain('2');
    expect(tile('Almost there').textContent).toContain('4');
    expect(tile('Needs work').textContent).toContain('1');
    expect(rows().map(rowText)).toEqual([
      '01 Length Met',
      '02 Problem and goal Almost there',
      '03 Approach Met',
      '04 Results Almost there',
      '05 Contribution Almost there',
      '06 Focus Almost there',
      '07 Self-contained and precise Needs work',
    ]);
  });

  it('expands the first "Needs work" criterion by default with its next step', async () => {
    await review();
    const open = rows().filter((r) => r.querySelector('.details'));
    expect(open).toHaveLength(1);
    expect(rowText(open[0])).toContain('Self-contained and precise');
    expect(open[0].querySelector('.next-step')?.textContent).toContain(
      'Describe the finding as an association',
    );
    expect(open[0].querySelector('.toggle')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('toggles a criterion open and closed', async () => {
    await review();
    const length = rows()[0];
    const toggle = length.querySelector<HTMLButtonElement>('.toggle')!;

    toggle.click();
    await fixture.whenStable();
    expect(length.querySelector('.details')?.textContent).toContain('At 44 words');
    expect(length.querySelector('.next-step')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe('feedback-criterion-length-details');
    expect(length.querySelector('.details')?.getAttribute('aria-labelledby')).toBe(toggle.id);

    toggle.click();
    await fixture.whenStable();
    expect(length.querySelector('.details')).toBeNull();
    expect(toggle.hasAttribute('aria-controls')).toBe(false);
  });

  it('filters by rating via the tiles and renumbers the list', async () => {
    await review();
    const needsWork = tile('Needs work');

    needsWork.click();
    await fixture.whenStable();
    expect(needsWork.getAttribute('aria-pressed')).toBe('true');
    expect(rows().map(rowText)).toEqual(['01 Self-contained and precise Needs work']);

    tile('Almost there').click();
    await fixture.whenStable();
    expect(rows().map(rowText)[0]).toBe('01 Problem and goal Almost there');
    expect(rows()).toHaveLength(4);

    tile('Almost there').click();
    await fixture.whenStable();
    expect(rows()).toHaveLength(7);
  });

  it('shows the refusal message for non-abstracts', async () => {
    await review(of(SAMPLE_REJECTION));
    expect(q('[data-testid="rejected"]')?.textContent).toContain(SAMPLE_REJECTION);
    expect(q('.tiles')).toBeNull();
  });

  it('shows the raw answer when it cannot be structured', async () => {
    await review(of('Criteria met: Length\n\nLength: Met\nFine.'));
    expect(q('[data-testid="unparsed"]')?.textContent).toContain('Length: Met');
  });

  it('shows an error with a retry button', async () => {
    await review(throwError(() => new GeminiError('rate-limit', 'Limit reached.')));
    const alert = q('[data-testid="error"]')!;
    expect(alert.hasAttribute('role')).toBe(false); // the editor's live region announces it
    expect(alert.textContent).toContain('Limit reached.');

    generate.mockReturnValue(of(SAMPLE_FEEDBACK));
    alert.querySelector<HTMLButtonElement>('.retry')!.click();
    await fixture.whenStable();
    expect(q('[data-testid="error"]')).toBeNull();
    expect(rows()).toHaveLength(7);
  });

  it('keeps the previous feedback visible during a re-check and hints when outdated', async () => {
    await review();
    store.setAbstract('Edited abstract text');
    await fixture.whenStable();
    expect(q('[data-testid="outdated"]')).not.toBeNull();

    generate.mockReturnValue(new Subject<string>());
    store.check();
    await fixture.whenStable();
    expect(q('[data-testid="loading"]')).not.toBeNull();
    expect(q('[data-testid="outdated"]')).toBeNull();
    expect(rows()).toHaveLength(7);
  });

  it('shows a placeholder for criteria without details', async () => {
    await review(
      of(
        [
          'Criteria met: Length, Problem and goal, Approach, Results, Contribution, Focus',
          'Criteria almost met: none',
          'Criteria not met: Self-contained and precise',
        ].join('\n'),
      ),
    );
    const open = rows().find((r) => r.querySelector('.details'))!;
    expect(open.querySelector('.details')?.textContent).toContain('No details were given');
  });

  it('resets expansion to the default when a new review arrives', async () => {
    await review();
    rows()[0].querySelector<HTMLButtonElement>('.toggle')!.click();
    await fixture.whenStable();
    expect(rows().filter((r) => r.querySelector('.details'))).toHaveLength(2);

    await review();
    const open = rows().filter((r) => r.querySelector('.details'));
    expect(open.map(rowText)).toEqual(['07 Self-contained and precise Needs work']);
  });

  it('keeps a row expanded while it is filtered out and back in', async () => {
    await review();
    rows()[0].querySelector<HTMLButtonElement>('.toggle')!.click();
    tile('Needs work').click();
    await fixture.whenStable();
    tile('Needs work').click();
    await fixture.whenStable();
    expect(rows()[0].querySelector('.details')).not.toBeNull();
  });

  it('shows a hint when a tile with count 0 is selected', async () => {
    await review(
      of(
        [
          'Criteria met: Length, Problem and goal, Approach, Results, Contribution, Focus',
          'Criteria almost met: none',
          'Criteria not met: Self-contained and precise',
        ].join(`
`),
      ),
    );
    tile('Almost there').click();
    await fixture.whenStable();
    expect(rows()).toHaveLength(0);
    expect(q('.none')?.textContent).toContain('No criteria with this rating.');
  });

  it('keeps the previous criteria and ring visible after a failed re-check', async () => {
    await review();
    await review(throwError(() => new GeminiError('server', 'Unavailable.')));
    expect(q('[data-testid="error"]')?.textContent).toContain('Unavailable.');
    expect(rows()).toHaveLength(7);
    expect(q('app-score-ring')).not.toBeNull();
  });

  it('marks only the active tile as pressed', async () => {
    await review();
    const pressed = () =>
      Array.from(el.querySelectorAll('.tile')).map((t) => t.getAttribute('aria-pressed'));
    expect(pressed()).toEqual(['false', 'false', 'false']);
    tile('Met').click();
    await fixture.whenStable();
    expect(pressed()).toEqual(['true', 'false', 'false']);
    tile('Met').click();
    await fixture.whenStable();
    expect(pressed()).toEqual(['false', 'false', 'false']);
  });

  it.each([
    ['rejected', SAMPLE_REJECTION],
    [
      'unparsed',
      `Criteria met: Length

Length: Met
Fine.`,
    ],
  ])('shows neither ring nor tiles for %s answers', async (_kind, answer) => {
    await review(of(answer));
    expect(q('app-score-ring')).toBeNull();
    expect(q('.tiles')).toBeNull();
  });

  it('hides the empty state when the first check fails', async () => {
    await review(throwError(() => new GeminiError('network', 'Offline.')));
    expect(q('[data-testid="empty"]')).toBeNull();
    expect(q('[data-testid="error"]')).not.toBeNull();
  });
});
