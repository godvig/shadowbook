import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { buildBook } from './book';
import { sansToUcis } from './chess';
import { noGamesAhead, noGamesBehind, surprisePly } from './surprise';
import type { Game } from './types';

const game = (white: string, black: string, sans: string): Game => ({
  id: `${white}-${black}-${sans}`,
  white,
  black,
  result: '1-0',
  timeClass: 'rapid',
  end: 1,
  ucis: sansToUcis(sans.split(' ')),
});
const fensOf = (sans: string) => {
  const chess = new Chess();
  return [chess.fen(), ...sans.split(' ').map((san) => (chess.move(san), chess.fen()))];
};

const onlyWhite = buildBook([game('Wilma', 'x', 'd4 d5 c4 e6')], 'Wilma');
const onlyBlack = buildBook([game('x', 'Wilma', 'd4 d5 c4 e6')], 'Wilma');

describe('a player with games as the bot’s colour', () => {
  it('is surprised by a move they never faced', () => {
    expect(surprisePly(onlyBlack, 'b', fensOf('e4 e5'), ['you', 'maia'])).toBe(0);
    expect(surprisePly(onlyBlack, 'b', fensOf('d4 d5 Nf3 Nf6'), ['you', 'book', 'you', 'maia'])).toBe(2);
  });

  it('is not surprised by a move they know, or by one after the bot left its book', () => {
    expect(surprisePly(onlyBlack, 'b', fensOf('d4 d5 c4 e6'), ['you', 'book', 'you', 'book'])).toBeNull();
    expect(surprisePly(onlyWhite, 'w', fensOf('e4 e5'), ['maia', 'you'])).toBeNull();
  });

  it('gets no word about missing games', () => {
    expect(noGamesAhead(onlyBlack, 'b', 1500)).toBeNull();
    expect(noGamesBehind(onlyBlack, 'b', 1500)).toBeNull();
  });
});

describe('a player without games as the bot’s colour', () => {
  it('is never surprised', () => {
    expect(surprisePly(onlyWhite, 'b', fensOf('e4 e5'), ['you', 'maia'])).toBeNull();
    expect(surprisePly(onlyWhite, 'b', fensOf('e4'), ['you'])).toBeNull();
  });

  it('is said to have none, before the game and after it', () => {
    expect(noGamesAhead(onlyWhite, 'b', 1500)).toBe('No games of theirs as Black. The bot will play like a 1500 from move 1.');
    expect(noGamesAhead(onlyBlack, 'w', 1850)).toBe('No games of theirs as White. The bot will play like a 1850 from move 1.');
    expect(noGamesBehind(onlyWhite, 'b', 1500)).toBe('They have no games as Black here, so the bot played like a 1500 from the first move.');
    expect(noGamesBehind(onlyBlack, 'w', 1850)).toBe('They have no games as White here, so the bot played like a 1850 from the first move.');
  });

  it('counts only the time controls the bot opens from', () => {
    const games = [game('Wilma', 'x', 'd4 d5'), { ...game('x', 'Wilma', 'd4 d5'), timeClass: 'blitz' as const }];
    expect(noGamesAhead(buildBook(games, 'Wilma'), 'b', 1500)).toBeNull();
    expect(noGamesAhead(buildBook(games, 'Wilma', ['rapid']), 'b', 1500)).not.toBeNull();
  });
});
