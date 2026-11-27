import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { createGenerateMock, provideTestStore } from './core/testing/test-providers';

describe('App', () => {
  it('renders header, editor and feedback regions', async () => {
    TestBed.configureTestingModule({
      providers: [...provideTestStore(createGenerateMock(''), null)],
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('h1')?.textContent).toContain('ThesisCheck');
    expect(el.querySelector('[aria-label="Your work"] textarea')).not.toBeNull();
    expect(el.querySelector('[aria-label="AI review"]')).not.toBeNull();
  });
});
