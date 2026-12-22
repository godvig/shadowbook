import { describe, expect, it } from 'vitest';
import { championOf } from './match';
import { RESULT } from './result';

describe('the final result', () => {
  it.skipIf(!RESULT)('names the winner that its own score gives', () => {
    expect(championOf(RESULT!.score, null)).toBe(RESULT!.winner);
  });
});
