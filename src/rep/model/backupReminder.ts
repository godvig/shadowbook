// When to remind about a backup. Everything lives in this browser, so clearing site data loses it without warning.
// Never a modal and never during training: the Library's start page shows one quiet line, and "Not now" hides it.

export const REVIEWS = 50;
export const DAYS = 30;
export const SNOOZE_DAYS = 14;
const DAY = 86_400_000;

export interface BackupState {
  /** When a backup was last downloaded. */
  lastAt?: string;
  /** "Not now" hides the reminder until then. */
  snoozeUntil?: string;
}

/**
 * Remind after 50 reviews with no backup ever, or once the last backup is 30 days old and 50 reviews have been done
 * since it. `now` is passed in so the rule can be tested without waiting.
 */
export function shouldRemind(reviewTimes: string[], state: BackupState, now: Date): boolean {
  const t = now.getTime();
  if (state.snoozeUntil && t < Date.parse(state.snoozeUntil)) return false;
  if (!state.lastAt) return reviewTimes.length >= REVIEWS;
  const last = Date.parse(state.lastAt);
  if (t - last < DAYS * DAY) return false;
  return reviewTimes.filter((at) => Date.parse(at) > last).length >= REVIEWS;
}

export const snoozed = (now: Date): BackupState => ({ snoozeUntil: new Date(now.getTime() + SNOOZE_DAYS * DAY).toISOString() });

/** "Never", "today", "yesterday" or "12 days ago", by calendar days in this browser's time zone. */
export function lastBackupLabel(lastAt: string | undefined, now: Date): string {
  if (!lastAt) return 'Never';
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(new Date(lastAt))) / DAY);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}
