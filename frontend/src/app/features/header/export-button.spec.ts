import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject } from 'rxjs';
import { FileDownloadService } from '../../core/export/file-download.service';
import { GeminiService } from '../../core/gemini/gemini.service';
import { SAMPLE_FEEDBACK, SAMPLE_REJECTION } from '../../core/review/testing/sample-feedback';
import { AbstractStore } from '../../core/state/abstract.store';
import { DRAFT_STORAGE } from '../../core/state/draft-storage';
import { ExportButton } from './export-button';

describe('ExportButton', () => {
  const downloadText = vi.fn();
  let generate: ReturnType<typeof vi.fn<(prompt: string) => Observable<string>>>;

  async function setup() {
    downloadText.mockReset();
    generate = vi.fn<(prompt: string) => Observable<string>>(() => of(SAMPLE_FEEDBACK));
    TestBed.configureTestingModule({
      providers: [
        { provide: DRAFT_STORAGE, useValue: null },
        { provide: GeminiService, useValue: { generate } },
        { provide: FileDownloadService, useValue: { downloadText } },
      ],
    });
    const fixture = TestBed.createComponent(ExportButton);
    fixture.componentRef.setInput('discipline', 'HCI - Computer Science');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector('button')!;
    return { fixture, el, button, store: TestBed.inject(AbstractStore) };
  }

  it('is unavailable but focusable and explained until a review exists', async () => {
    const { el, button } = await setup();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    const hintId = button.getAttribute('aria-describedby')!;
    expect(el.querySelector(`#${hintId}`)?.textContent).toContain('Check your abstract first');

    button.click();
    expect(downloadText).not.toHaveBeenCalled();
  });

  it('downloads a Markdown report of the reviewed text, not later edits', async () => {
    const { button, store, fixture } = await setup();
    store.setTitle('Green Spaces');
    store.setAbstract('Reviewed text');
    store.check();
    store.setAbstract('Edited afterwards');
    await fixture.whenStable();

    expect(button.hasAttribute('aria-disabled')).toBe(false);
    expect(button.hasAttribute('aria-describedby')).toBe(false);
    button.click();

    expect(downloadText).toHaveBeenCalledTimes(1);
    const [fileName, content] = downloadText.mock.calls[0] as [string, string];
    expect(fileName).toBe('green-spaces-feedback.md');
    expect(content).toContain('# Green Spaces');
    expect(content).toContain('HCI - Computer Science');
    expect(content).toContain('## Abstract\n\n> Reviewed text\n');
    expect(content).not.toContain('Edited afterwards');
  });

  it('exports a refusal too', async () => {
    const { button, store, fixture } = await setup();
    generate.mockReturnValue(of(SAMPLE_REJECTION));
    store.setAbstract('Dear Professor');
    store.check();
    await fixture.whenStable();

    button.click();
    const content = downloadText.mock.calls[0][1] as string;
    expect(content).toContain('I can only give feedback');
  });

  it('stays available with the previous result while a re-check runs', async () => {
    const { button, store, fixture } = await setup();
    store.setAbstract('text');
    store.check();
    generate.mockReturnValueOnce(new Subject<string>());
    store.check();
    await fixture.whenStable();
    expect(store.isLoading()).toBe(true);
    expect(button.hasAttribute('aria-disabled')).toBe(false);
  });
});
