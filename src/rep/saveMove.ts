// The debrief's better move, saved to your book with one click: whether it can go in, into which opening, and what is
// written. Nothing is saved without the click, because the better move is Maia's suggestion and not an answer key.
import { Chess } from 'chess.js';
import { fenKey, OPENING_PLIES, playUci, uciOf } from '../lib/chess';
import { loadTodaySummary, saveTodaySummary } from '../lib/storage';
import { apply, loadLibrary, type Stored } from './db';
import { deckDrills, todaySummary, withEdges } from './model/cards';
import { addEdge, bookDecks, newDeck, ownMoveIndex } from './model/deck';
import { enumerateLines, ownPositions } from './model/lines';
import { V1_DECK_NAME } from './model/migrateV1';
import { DEFAULT_SECONDS_PER_MOVE, utcDay } from './model/today';
import type { BookDeck, Color, Deck, Edge, LibraryData } from './model/types';

export interface PlayedGame {
  /** The side you played. */
  color: Color;
  ucis: string[];
  /** Plies of the moves of yours that cost you. */
  costly: number[];
  /** Name of the new opening, when none of yours fits. */
  name: string;
}

export type Place =
  /** It can go into `deck`, whose moves then are `edges`. `line` goes from the start position through the move. */
  | { kind: 'add'; deck: BookDeck; isNew: boolean; edges: Edge[]; line: string[] }
  | { kind: 'inBook' }
  /** Your book has another move there, in this opening, after `line`. It stays until you change it. */
  | { kind: 'otherMove'; san: string; deckId: string; line: string[] }
  /** The position came from another costly move of yours, which would have to go into your book too. */
  | { kind: 'afterCostly'; ply: number };

/** What can be done with `better` (SAN) instead of your move at `ply`. Null when there is nothing to say about it. */
export function placeBetterMove(lib: LibraryData, game: PlayedGame, ply: number, better: string | undefined, now = new Date()): Place | null {
  if (!better || ply >= OPENING_PLIES) return null;
  const chess = new Chess();
  const fens = [chess.fen()];
  for (const uci of game.ucis.slice(0, ply)) {
    playUci(chess, uci);
    fens.push(chess.fen());
  }
  const keys = fens.map(fenKey);
  let move: string;
  try {
    move = uciOf(chess.move(better));
  } catch {
    return null;
  }
  if (move === game.ucis[ply]) return null;
  // When the game came back to an earlier position, the line goes there without the detour.
  const end = keys.indexOf(keys[ply]);
  // The way there in an opening of yours, which can be by another move order than the game's.
  const wayIn = (edges: Edge[]) => ownPositions(enumerateLines(edges), game.color).get(keys[end])?.path ?? game.ucis.slice(0, end);
  const book = ownMoveIndex(lib.decks, lib.edges).ownMoves(game.color, keys[end]);
  if (book.includes(move)) return { kind: 'inBook' };
  if (book.length) {
    const colorOf = new Map(bookDecks(lib.decks).map((d) => [d.id, d.color]));
    const [{ deckId, san }] = lib.edges.filter((e) => e.from === keys[end] && e.uci === book[0] && colorOf.get(e.deckId) === game.color).sort((a, b) => a.rank - b.rank);
    return { kind: 'otherMove', san, deckId, line: wayIn(lib.edges.filter((e) => e.deckId === deckId)) };
  }

  const found = openingFor(lib, game, keys.slice(0, end + 1));
  const { deck, at } = found ?? { deck: newDeck({ name: freeName(lib, game), color: game.color, source: { kind: 'pgn' } }, now), at: 0 };
  const costly = game.costly.filter((p) => p >= at && p < end);
  if (costly.length) return { kind: 'afterCostly', ply: Math.min(...costly) };
  let edges = lib.edges.filter((e) => e.deckId === deck.id);
  for (let i = at; i < end; i++) edges = addEdge(edges, deck, fens[i], game.ucis[i]);
  edges = addEdge(edges, deck, fens[end], move);
  return { kind: 'add', deck, isNew: !found, edges, line: [...wayIn(edges), move] };
}

/** The name for a new opening: "Sparring vs X", or "Sparring vs X (2)" when your other one for X starts differently. */
function freeName(lib: LibraryData, { name, color }: PlayedGame): string {
  const taken = new Set(bookDecks(lib.decks).filter((d) => d.color === color).map((d) => d.name));
  let out = name;
  for (let n = 2; taken.has(out); n++) out = `${name} (${n})`;
  return out;
}

/** The opening of yours that the game followed the longest, and how far: the index of the last position it has. */
function openingFor(lib: LibraryData, game: PlayedGame, keys: string[]): { deck: BookDeck; at: number } | null {
  const lastUsed = (d: Deck) => d.lastTrainedAt ?? d.updatedAt;
  // The other side's first move is what tells your openings apart: a Sicilian does not belong in your Italian because
  // both start with 1.e4. A repertoire for one player, or one that never got a name of its own, takes them all.
  const firstReply = game.color === 'w' ? 2 : 1;
  const takesAll = (d: Deck) => d.name === game.name || d.name === V1_DECK_NAME[game.color];
  let best: { deck: BookDeck; at: number } | null = null;
  for (const deck of bookDecks(lib.decks)) {
    if (deck.color !== game.color) continue;
    const edges = lib.edges.filter((e) => e.deckId === deck.id);
    const has = new Set(edges.flatMap((e) => [e.from, e.to]));
    let at = keys.length - 1;
    while (at > 0 && !has.has(keys[at])) at--;
    // Where you left it by a move of your own, the game is another opening.
    if (at < keys.length - 1 && edges.some((e) => e.mine && e.from === keys[at])) continue;
    if (at < firstReply && !takesAll(deck)) continue;
    if (!best || at > best.at || (at === best.at && lastUsed(deck) > lastUsed(best.deck))) best = { deck, at };
  }
  return best;
}

let lastSave: Promise<unknown> = Promise.resolve();

/**
 * Saves `better` instead of your move at `ply`, starting from what is stored now: another tab may have changed the
 * Library since the debrief read it, and a click before this one may still be on its way. If it cannot go in any more
 * nothing is written, and `place` says why. `learn` counts the new moves that training will ask.
 */
export function saveBetterMove(game: PlayedGame, ply: number, better: string, now = new Date()): Promise<{ lib: Stored; place: Place | null; learn: number }> {
  const save = lastSave.then(async () => {
    const day = utcDay(now);
    const lib = await loadLibrary(day);
    const place = placeBetterMove(lib, game, ply, better, now);
    if (place?.kind !== 'add') return { lib, place, learn: 0 };
    const { next, change } = withEdges(lib, place.deck, place.edges, now);
    await apply(change);
    saveTodaySummary(todaySummary(next, day, loadTodaySummary()?.secondsPerMove ?? DEFAULT_SECONDS_PER_MOVE));
    const added = new Map(change.cards.map((c) => [c.id, c]));
    return { lib: next, place, learn: deckDrills(place.deck, place.edges, added).filter((d) => d.move >= place.deck.startMove).length };
  });
  lastSave = save.catch(() => undefined);
  return save;
}

export function savedLine({ deck, isNew, learn, move }: { deck: Pick<Deck, 'name' | 'startMove'>; isNew: boolean; learn: number; move: string }): string {
  if (!learn) return `Added to ${deck.name}. Training starts at move ${deck.startMove} there, so this one is not asked until you change that.`;
  if (learn > 1) return `Added ${isNew ? 'as a new opening, ' : 'to '}${deck.name}: ${learn} new moves to learn, up to ${move}.`;
  return isNew ? `Added as a new opening, ${deck.name}, with one move to learn.` : `Added to ${deck.name}, as a new move to learn.`;
}

/** Why the Library could not be read or written, and what to do. The browser's own words are not for reading. */
export function whyNotSaved(error: unknown): string {
  if ((error as { name?: string } | null)?.name === 'QuotaExceededError') return 'This browser has no storage left for Shadowbook. Free up some space and try again.';
  return 'This browser did not let Shadowbook store it. A private window or blocked site data can cause that. Allow site data for this page and try again.';
}
