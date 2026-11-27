import { TestBed } from '@angular/core/testing';
import { ScoreRing } from './score-ring';

describe('ScoreRing', () => {
  async function render(score: number) {
    const fixture = TestBed.createComponent(ScoreRing);
    fixture.componentRef.setInput('score', score);
    fixture.componentRef.setInput('met', 2);
    fixture.componentRef.setInput('total', 7);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const circumference = Number(el.querySelector('.value')!.getAttribute('stroke-dasharray'));
    const offset = Number(el.querySelector('.value')!.getAttribute('stroke-dashoffset'));
    return { el, label: el.querySelector('.label')!.textContent!.trim(), circumference, offset };
  }

  it('shows the score and an accessible description', async () => {
    const { el, label, circumference, offset } = await render(29);
    expect(label).toBe('29');
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Score 29 of 100: 2 of 7 criteria met');
    expect(offset).toBeCloseTo(circumference * 0.71);
  });

  it.each([
    [-5, '0', 1],
    [130, '100', 0],
  ])('clamps %i', async (score, expectedLabel, remaining) => {
    const { label, circumference, offset } = await render(score);
    expect(label).toBe(expectedLabel);
    expect(offset).toBeCloseTo(circumference * remaining);
  });
});
