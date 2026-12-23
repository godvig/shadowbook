// The game being played, kept in this tab after every half-move, so that a reload, Forward, or a tab the phone closed in
// the background gives the same position. It goes away with the tab.
import { Chess } from 'chess.js';
import type { FinishedGame, GameSettings } from '../views/Game';
import { playUci } from './chess';
import { withTimeClasses, type Opponent } from './opponent';
import { parsePlay, samePlayer, whoIs } from './playRoute';
import type { TimeClass } from './types';

export interface SavedGame extends Pick<FinishedGame, 'ucis' | 'sources' | 'books'> {
  v: 1;
  /** The opponent as the address names them (playRoute.ts), and their name, which the address of an uploaded file lacks. */
  who: string;
  player: string;
  /** Which of their games the bot opens from. */
  timeClasses: TimeClass[] | null;
  settings: GameSettings;
  /** The moves it started from, as in a rematch. */
  startUcis: string[];
}

/** A game that starts from the first move, or from the moves of another one. */
export const newGame = (o: Opponent, settings: GameSettings, startUcis: string[] = []): SavedGame => ({
  v: 1,
  who: whoIs(o),
  player: o.username,
  timeClasses: o.timeClasses,
  settings,
  startUcis,
  ucis: startUcis,
  sources: startUcis.map(() => 'start'),
  books: startUcis.map(() => null),
});

export type FinishedEntry = SavedGame & Pick<FinishedGame, 'result' | 'reason'>;

const KEY = 'shadowbook.game';
/** The same, for a browser that blocks storage: then the game lasts as long as the page. */
let kept: string | null = null;

export function keepGame(g: SavedGame): void {
  kept = JSON.stringify(g);
  try {
    sessionStorage.setItem(KEY, kept);
  } catch {
    // Blocked or full: Back and Forward still find it above.
  }
}

export function dropGame(): void {
  kept = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept there either.
  }
}

/** The position after the game's moves. Throws when one of them cannot be played. */
function positionOf(g: SavedGame): Chess {
  const chess = new Chess();
  for (const uci of g.ucis) playUci(chess, uci);
  return chess;
}

/** What was kept may come from an older version of the site: only a game that can be played on from is one. */
function asGame(value: unknown): SavedGame | null {
  const g = value as SavedGame;
  try {
    const lists = [g.ucis, g.sources, g.books, g.startUcis, g.timeClasses ?? []].every(Array.isArray);
    const whole = g.v === 1 && lists && (g.settings.you === 'w' || g.settings.you === 'b');
    if (!whole || g.sources.length !== g.ucis.length || g.books.length !== g.ucis.length || g.startUcis.some((uci, i) => uci !== g.ucis[i])) return null;
    positionOf(g);
    return g;
  } catch {
    return null;
  }
}

/** The kept game, when an address names its opponent. */
export function keptGame(who: string): SavedGame | null {
  try {
    const g = asGame(JSON.parse(kept ?? sessionStorage.getItem(KEY) ?? 'null'));
    return g && samePlayer(g.who, who) ? g : null;
  } catch {
    return null;
  }
}

/** Is this the opponent of a game, or the one an address names? Players of uploaded files differ only in their names. */
export const isAgainst = (g: { who: string; player?: string }, o: Opponent) =>
  samePlayer(g.who, whoIs(o)) && (g.who !== 'pgn' || g.player === undefined || g.player === o.username);

/** The game you left against this opponent. */
export function gameAgainst(o: Opponent): SavedGame | null {
  const g = keptGame(whoIs(o));
  return g && isAgainst(g, o) ? g : null;
}

/** The move you are at in a game worth going back to, or null. */
export function moveToContinue(g: SavedGame | null): number | null {
  if (!g?.ucis.length) return null;
  const chess = positionOf(g);
  return chess.isGameOver() ? null : chess.moveNumber();
}

export type PlayView = { name: 'report'; who: string; player?: string } | { name: 'game'; game: SavedGame } | { name: 'debrief'; game: FinishedEntry };

/** Whom a view is about: the opponent in its address and, for an uploaded file, the player. */
export function about(view: PlayView): { who: string; player?: string } {
  const { who, player } = view.name === 'report' ? view : view.game;
  return { who, player };
}

/** The opponent a view is about, among those this tab has met. A game goes on with the games it was started with, but a report is never days old. */
export function opponentOf(view: PlayView, met: Opponent[]): Opponent | null {
  const o = met.find((o) => isAgainst(about(view), o) && !(view.name === 'report' && o.old));
  return o ? (view.name === 'report' ? o : withTimeClasses(o, view.game.timeClasses)) : null;
}

/**
 * What an address for sparring shows: a game or a debrief as long as it is known, else the report. The page's own history
 * entry (`state`) has what the address does not say, for Back, Forward and a reload: the finished game of a debrief, and
 * the player in an uploaded file.
 */
export function playView(hash: string, state: unknown): PlayView | null {
  const route = parsePlay(hash);
  if (!route) return null;
  const { who, page } = route;
  const { finished, player } = (state ?? {}) as { finished?: unknown; player?: string };
  const game = page === 'game' && keptGame(who);
  if (game && (who !== 'pgn' || player === undefined || player === game.player)) return { name: 'game', game };
  const debrief = page === 'debrief' && (asGame(finished) as FinishedEntry | null);
  if (debrief && debrief.result && samePlayer(debrief.who, who)) return { name: 'debrief', game: debrief };
  return { name: 'report', who, player };
}
