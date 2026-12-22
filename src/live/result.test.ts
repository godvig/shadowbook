import { describe, expect, it } from 'vitest';
import { RESULT } from './result';

describe('the final result', () => {
  it('names the winner that its own score gives', () => {
    expect(RESULT.score[RESULT.winner]).toBe(7.5);
    expect(RESULT.score.gukesh + RESULT.score.sindarov).toBe(13);
  });
});
