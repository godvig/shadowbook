import { BOOK_PLIES, buildBook, type PlayerBook } from './book';
import { demoGames, DEMO_USERNAME } from './demo';
import { fetchChessCom, fetchLichess, gamesFromPgn, mostFrequentPlayer, type FetchOptions } from './sources';
import { loadPlayer, savePlayer } from './storage';
import type { PresetInfo } from './presets';
import type { Game, Site, TimeClass } from './types';

/** A scouted player: their games and the opening book built from them. */
export interface Opponent {
  site: Site;
  username: string;
  games: Game[];
  book: PlayerBook;
  timeClasses: TimeClass[] | null;
  fetchedAt: number;
  /** Read for a game that goes on, and too old for a report (scout below). */
  old?: boolean;
  /** Book depth in plies; BOOK_PLIES unless set (presets go deeper). */
  bookPlies?: number;
  /** Set for the built-in World Championship presets. */
  preset?: PresetInfo;
}

const FRESH_MS = 6 * 60 * 60 * 1000;

export function makeOpponent(site: Site, username: string, games: Game[], fetchedAt = Date.now(), bookPlies = BOOK_PLIES): Opponent {
  // Use the spelling the site uses, e.g. "Wille350" even if typed "wille350".
  const lower = username.toLowerCase();
  const sample = games.find((g) => g.white.toLowerCase() === lower || g.black.toLowerCase() === lower);
  const name = sample ? (sample.white.toLowerCase() === lower ? sample.white : sample.black) : username;
  return { site, username: name, games, book: buildBook(games, name, undefined, bookPlies), timeClasses: null, fetchedAt, bookPlies };
}

export function withTimeClasses(o: Opponent, timeClasses: TimeClass[] | null): Opponent {
  if (String(o.timeClasses) === String(timeClasses)) return o;
  return { ...o, timeClasses, book: buildBook(o.games, o.username, timeClasses ?? undefined, o.bookPlies) };
}

export function demoOpponent(): Opponent {
  return makeOpponent('demo', DEMO_USERNAME, demoGames());
}

/** The bot in a PGN file: the player asked for, when the file has games of theirs, else the one with the most games. */
export function opponentFromPgn(text: string, wanted = ''): Opponent | null {
  const games = gamesFromPgn(text);
  const lower = wanted.trim().toLowerCase();
  const player = games.some((g) => [g.white, g.black].some((name) => name.toLowerCase() === lower)) ? lower : mostFrequentPlayer(games);
  return player === null ? null : makeOpponent('pgn', player, games);
}

export interface ScoutOptions extends FetchOptions {
  /** Ask the site again, whatever this browser has kept. */
  refresh?: boolean;
  /** How old the games may be that this browser has kept. A game that goes on takes them at any age: they are what the bot opened from. */
  maxAge?: number;
}

export async function scout(site: 'chess.com' | 'lichess', username: string, opts: ScoutOptions = {}): Promise<Opponent> {
  const cached = await loadPlayer(site, username);
  const age = Date.now() - (cached?.fetchedAt ?? 0);
  if (cached && !opts.refresh && age < (opts.maxAge ?? FRESH_MS)) {
    return { ...makeOpponent(site, cached.username, cached.games, cached.fetchedAt), old: age >= FRESH_MS };
  }
  const games = site === 'chess.com' ? await fetchChessCom(username, opts) : await fetchLichess(username, opts);
  const opponent = makeOpponent(site, username, games);
  await savePlayer({ site, username: opponent.username, fetchedAt: opponent.fetchedAt, games });
  return opponent;
}

export function ratingFor(o: Opponent): number {
  const r = o.book.ratings;
  const pref: TimeClass[] = o.timeClasses ?? ['rapid', 'blitz', 'classical', 'bullet', 'daily'];
  for (const tc of pref) if (r[tc]) return r[tc]!;
  const any = Object.values(r)[0];
  return any ?? 1500;
}
