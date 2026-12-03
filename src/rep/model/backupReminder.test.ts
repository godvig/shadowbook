import { describe, expect, it } from 'vitest';
import { lastBackupLabel, shouldRemind, snoozed } from './backupReminder';

const day = (n: number, h = 12) => new Date(2026, 11, 1 + n, h);
const reviews = (n: number, on: Date) => Array.from({ length: n }, (_, i) => new Date(on.getTime() + i * 10_000).toISOString());

describe('backup reminder', () => {
  it('reminds after 50 reviews with no backup ever', () => {
    expect(shouldRemind(reviews(49, day(0)), {}, day(1))).toBe(false);
    expect(shouldRemind(reviews(50, day(0)), {}, day(1))).toBe(true);
  });

  it('after a backup, needs both 30 days and 50 reviews since it', () => {
    const lastAt = day(0).toISOString();
    const before = reviews(200, day(-5));
    expect(shouldRemind([...before, ...reviews(60, day(2))], { lastAt }, day(29))).toBe(false);
    expect(shouldRemind([...before, ...reviews(60, day(2))], { lastAt }, day(30))).toBe(true);
    expect(shouldRemind([...before, ...reviews(49, day(2))], { lastAt }, day(40))).toBe(false);
  });

  it('"Not now" hides it for 14 days', () => {
    const state = snoozed(day(0));
    expect(shouldRemind(reviews(80, day(-1)), state, day(13))).toBe(false);
    expect(shouldRemind(reviews(80, day(-1)), state, day(14, 13))).toBe(true);
  });

  it('labels the last backup', () => {
    expect(lastBackupLabel(undefined, day(3))).toBe('Never');
    expect(lastBackupLabel(day(3, 1).toISOString(), day(3, 23))).toBe('today');
    expect(lastBackupLabel(day(2, 23).toISOString(), day(3, 1))).toBe('yesterday');
    expect(lastBackupLabel(day(0).toISOString(), day(12))).toBe('12 days ago');
  });
});
