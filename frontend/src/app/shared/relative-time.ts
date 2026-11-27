const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Short "time ago" label for the editor footer ("Just now", "5 min ago", "14:05"). */
export function formatRelativeTime(date: Date, now: Date): string {
  const diff = now.getTime() - date.getTime();
  if (diff < MINUTE) return 'Just now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
