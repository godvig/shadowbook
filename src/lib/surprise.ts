import { bookMoves, type PlayerBook } from './book';
import type { PlySource } from '../views/Game';
import type { Color } from './types';

const NAMES: Record<Color, string> = { w: 'White', b: 'Black' };

/** Has the player a game with this colour, among those the bot opens from? Without one there is no book to leave. */
const hasGamesAs = (book: PlayerBook, color: Color) => book.gamesAs[color] > 0;

/** For the report: what to expect of a bot that has no games to open from. Null when it has some. */
export const noGamesAhead = (book: PlayerBook, bot: Color, elo: number): string | null =>
  hasGamesAs(book, bot) ? null : `No games of theirs as ${NAMES[bot]}. The bot will play like a ${elo} from move 1.`;

/** The same for the debrief, once the game is over. */
export const noGamesBehind = (book: PlayerBook, bot: Color, elo: number): string | null =>
  hasGamesAs(book, bot) ? null : `They have no games as ${NAMES[bot]} here, so the bot played like a ${elo} from the first move.`;

/**
 * The move of yours that took them out of their games: the position after it never occurred in them. Null when there is
 * none, when the bot left its book first, and when they have no games with the bot's colour, since any move is new then.
 * `fens` has the position before each move, and the last one.
 */
export function surprisePly(book: PlayerBook, bot: Color, fens: string[], sources: PlySource[]): number | null {
  if (!hasGamesAs(book, bot)) return null;
  const exit = sources.indexOf('maia');
  const ply = sources.findIndex((s, i) => s === 'you' && (exit < 0 || i < exit) && i + 1 < fens.length && bookMoves(book, bot, fens[i + 1]).length === 0);
  return ply < 0 ? null : ply;
}
