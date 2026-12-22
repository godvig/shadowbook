import { describe, expect, it } from 'vitest';
import { costlyMoves, type MoveReview } from './review';

/** One of your moves, and how many points of win chance it took. */
const m = (ply: number, points: number, san = `m${ply}`): MoveReview => ({ ply, san, before: 0.6, after: 0.6 - points / 100, loss: points / 100 });
/** What a strong human would play, by ply; "x" where the test does not care. */
const strong = (moves: Record<number, string> = {}) => {
  const asked: number[] = [];
  return { asked, suggest: async (ply: number) => (asked.push(ply), moves[ply] ?? 'x') };
};
const plies = (r: MoveReview[]) => r.map((x) => x.ply);

describe('which moves the debrief lists', () => {
  it('lists the three that cost you most, each with what a strong human would play', async () => {
    const s = strong({ 40: 'Rd1' });
    const { listed } = await costlyMoves([m(30, 9), m(32, 20), m(34, 7), m(36, 12), m(40, 31)], s.suggest);
    expect(listed.map((x) => [x.ply, x.better])).toEqual([[40, 'Rd1'], [32, 'x'], [36, 'x']]);
    expect(s.asked).toHaveLength(3);
  });

  it('adds the first one of the opening when later ones cost more', async () => {
    const s = strong();
    const { listed } = await costlyMoves([m(8, 9), m(12, 10), m(40, 31), m(42, 25), m(44, 22)], s.suggest);
    expect(plies(listed)).toEqual([40, 42, 44, 8]);
    // Already among the three: nothing is added, and nothing is asked twice.
    const t = strong();
    expect(plies((await costlyMoves([m(8, 40), m(12, 10), m(40, 31), m(42, 25)], t.suggest)).listed)).toEqual([8, 40, 42]);
    expect(t.asked.sort((a, b) => a - b)).toEqual([8, 40, 42]);
    // Move 11 is no longer the opening.
    expect(plies((await costlyMoves([m(20, 9), m(40, 31), m(42, 25), m(44, 22)], s.suggest)).listed)).toEqual([40, 42, 44]);
  });

  it('passes over an opening move that a strong human would have played too', async () => {
    // A gambit can cost you at your level and still be the move.
    const { listed, costly } = await costlyMoves([m(6, 9, 'b4'), m(10, 8), m(40, 31), m(42, 25), m(44, 22)], strong({ 6: 'b4' }).suggest);
    expect(plies(listed)).toEqual([40, 42, 44, 10]);
    expect(costly).toEqual([10, 40, 42, 44]);
  });

  it('calls a move costly from eight points', async () => {
    expect(await costlyMoves([m(4, 7.9), m(6, 0)], strong().suggest)).toEqual({ listed: [], costly: [] });
    expect((await costlyMoves([m(4, 8)], strong().suggest)).costly).toEqual([4]);
  });
});
