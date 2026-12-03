import { describe, expect, it } from 'vitest';
import { DEFAULT_SECONDS_PER_MOVE, secondsPerMove, utcDay, today, todayLine, type TodaySummary } from './today';

const now = new Date(2026, 11, 3, 18, 0);
const min = (d: Date) => Math.floor(d.getTime() / 60000);
const at = (days: number, hours = 0) => min(new Date(2026, 11, 3 + days, 18 + hours, 0));
const summary = (p: Partial<TodaySummary>): TodaySummary => ({ v: 1, due: [], fresh: 0, newPerDay: 20, newDay: utcDay(now), newToday: 0, secondsPerMove: DEFAULT_SECONDS_PER_MOVE, ...p });

describe('today', () => {
  it('counts learned moves that are due, and estimates with the fixed pace', () => {
    const t = today(summary({ due: [...Array(12).fill(at(-1)), at(1)] }), now);
    expect(t).toMatchObject({ review: 12, learn: 0, minutes: 4 });
    expect(todayLine(t)).toBe('12 moves to review, about 4 minutes.');
  });

  it('keeps never-trained moves apart, inside what is left of the daily budget', () => {
    const t = today(summary({ due: [at(0, -1)], fresh: 30, newToday: 15 }), now);
    expect(t).toMatchObject({ review: 1, learn: 5, minutes: 2 });
    // The opening's card says 30 to learn; Today says the same number, and how many of them fit in today.
    expect(todayLine(t)).toBe('1 move to review and 30 to learn (5 today), about 2 minutes.');
    expect(todayLine(today(summary({ due: [at(0, -1)], fresh: 4 }), now))).toBe('1 move to review and 4 to learn, about 2 minutes.');
    // A new day resets the budget.
    expect(today(summary({ fresh: 30, newToday: 15, newDay: '2026-11-30' }), now).learn).toBe(20);
  });

  it('says when the next moves come back when nothing waits', () => {
    expect(todayLine(today(summary({ due: [at(1), at(1, 2), at(3)] }), now))).toBe('Nothing to review today. Next: 2 moves tomorrow.');
    expect(today(summary({ due: [at(0, 3)] }), now).next).toEqual({ count: 1, when: 'later today' });
    expect(today(summary({ due: [at(2)] }), now).next?.when).toBe('on Saturday');
    expect(today(summary({ due: [at(20)] }), now).next?.when).toBe('on 23 December');
    expect(todayLine(today(summary({}), now))).toBe('Nothing to review today.');
  });
});

describe('secondsPerMove', () => {
  const times = (gaps: number[]) => {
    let t = Date.UTC(2026, 10, 1);
    return [new Date(t).toISOString(), ...gaps.map((g) => new Date((t += g * 1000)).toISOString())];
  };
  it('uses the fixed pace below 20 reviews', () => {
    expect(secondsPerMove(times(Array(18).fill(8)))).toBe(DEFAULT_SECONDS_PER_MOVE);
  });
  it('uses the median gap within sessions once there are 20', () => {
    // 20 quick moves, then a day's break that is not counted.
    expect(secondsPerMove(times([...Array(10).fill(8), 86_400, ...Array(10).fill(14)]))).toBe(14);
  });
});
