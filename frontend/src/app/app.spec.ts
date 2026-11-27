import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { App } from './app';
import { GeminiService } from './core/gemini/gemini.service';
import { DRAFT_STORAGE } from './core/state/draft-storage';

describe('App', () => {
  it('renders header, editor and feedback regions', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: DRAFT_STORAGE, useValue: null },
        { provide: GeminiService, useValue: { generate: () => of('') } },
      ],
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('h1')?.textContent).toContain('ThesisCheck');
    expect(el.querySelector('[aria-label="Your work"] textarea')).not.toBeNull();
    expect(el.querySelector('[aria-label="AI review"]')).not.toBeNull();
  });
});
