import { formatRelativeTime } from './relative-time';

describe('formatRelativeTime', () => {
  const now = new Date(2026, 10, 27, 14, 30, 0);
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it.each([
    [0, 'Just now'],
    [59_000, 'Just now'],
    [60_000, '1 min ago'],
    [59 * 60_000, '59 min ago'],
  ])('formats %i ms ago as %s', (ms, expected) => {
    expect(formatRelativeTime(ago(ms), now)).toBe(expected);
  });

  it('treats a clock slightly behind the date as just now', () => {
    expect(formatRelativeTime(new Date(now.getTime() + 5_000), now)).toBe('Just now');
  });

  it('falls back to the clock time after an hour', () => {
    const label = formatRelativeTime(ago(2 * 60 * 60_000), now);
    expect(label).toMatch(/12.?30/);
  });
});
