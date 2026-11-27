import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('renders the application shell with brand name', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.brand')?.textContent).toContain('ThesisCheck');
    expect(el.querySelector('[aria-label="Your work"]')).not.toBeNull();
    expect(el.querySelector('[aria-label="AI review"]')).not.toBeNull();
  });
});
