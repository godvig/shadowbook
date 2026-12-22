// "Where you left your book": one sparring game walked against your Library for the colour you played.
// Positions are compared by key, so a move order that transposes into a position of your book counts as in book.
// Unlike meet.ts ("Your book vs theirs"), which explores everything an opponent is likely to play before a game,
// this follows the single game that was played, after it.
import { Chess } from 'chess.js';
import { fenKey, OPENING_PLIES, playUci } from '../lib/chess';
import type { Color } from '../lib/types';
import type { OwnMoveIndex } from './model/deck';

export type BookExit =
  /** No opening of this colour in the Library. */
  | { kind: 'empty' }
  /** At `ply` you played `played`; your book has `book` there (main move first). */
  | { kind: 'left'; ply: number; played: string; book: string[] }
  /** At `ply` your book has nothing more: no move of yours, or no reply of theirs after your last move. */
  | { kind: 'ended'; ply: number }
  /** At `ply` the opponent played `played`, a move your book does not have; you were in book until then. */
  | { kind: 'theyLeft'; ply: number; played: string }
  /** The game ended with both sides still in your book. */
  | { kind: 'stayed' };

export function bookExit(own: Pick<OwnMoveIndex, 'size' | 'ownMoves' | 'has' | 'goesOn'>, color: Color, ucis: string[]): BookExit {
  if (!own.size(color)) return { kind: 'empty' };
  const chess = new Chess();
  for (let ply = 0; ply < ucis.length; ply++) {
    const key = fenKey(chess.fen());
    const uci = ucis[ply];
    if (chess.turn() === color) {
      const book = own.ownMoves(color, key);
      if (!book.length) return { kind: 'ended', ply };
      if (!book.includes(uci)) return { kind: 'left', ply, played: uci, book };
      playUci(chess, uci);
    } else {
      playUci(chess, uci);
      if (own.has(color, fenKey(chess.fen()))) continue;
      // Not in your book: either your book had nothing more here, or it did and they chose something else.
      return own.goesOn(color, key) ? { kind: 'theyLeft', ply, played: uci } : { kind: 'ended', ply };
    }
  }
  return { kind: 'stayed' };
}

/** The game's moves up to and including your move at or after `ply`, for adding to your book. */
export function lineThroughYourMove(ucis: string[], ply: number, color: Color): string[] {
  let n = ply;
  // Ply n (0-based) is White's when n is even.
  while (n < ucis.length && (n % 2 === 0 ? 'w' : 'b') !== color) n++;
  return ucis.slice(0, Math.min(n + 1, ucis.length));
}

/** The opening of a game for saving it: at most `max` plies, ending on your move. */
export function openingOf(ucis: string[], color: Color, max = OPENING_PLIES): string[] {
  let n = Math.min(max, ucis.length);
  // A line of n plies ends on White's move when n is odd.
  while (n > 0 && (n % 2 === 1 ? 'w' : 'b') !== color) n--;
  return ucis.slice(0, n);
}
