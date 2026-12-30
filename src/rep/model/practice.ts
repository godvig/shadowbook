// Practice decks: positions to drill, usually ones where the user went wrong in a game. Each game of a PGN file is a
// line, and only its last move is asked. That move is all the deck stores of it, with the way there in `path`: the
// moves before it are what was played, mistakes included, so they are never edges that could be read as advice.
import { syncCards } from './cards';
import { compactRanks, newPracticeDeck, practiceDecks, turnOf } from './deck';
import { parsePgn, type ParsedGame } from './pgn';
import type { Card, Color, Edge, LibraryData, PracticeDeck } from './types';

export interface PracticeImport {
  lib: LibraryData;
  /** The deck the lines went into; null when there is none and nothing to start one with. */
  deck: PracticeDeck | null;
  /** New lines, by the side that is asked. */
  added: Record<Color, number>;
  /** Lines whose position and move the deck has. */
  already: number;
  /** Those of them that got a name, note, sign or arrows they did not have. */
  filled: number;
  /** Games left out, by reason. */
  skipped: { position: number; empty: number; unreadable: number };
  /** Variations left out: only the main line is read. */
  variations: number;
  /** What to write, or null when the file changes nothing. */
  write: { decks: PracticeDeck[]; edges: { deckId: string; edges: Edge[] }[]; cards: Card[]; deleteCards: string[] } | null;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** "Blitz mistakes.pgn" → "Blitz mistakes". A Mac writes å as two characters in a file name, which are put together. */
export const nameFromFile = (file: string) => file.normalize('NFC').replace(/\.pgn$/i, '').trim();

/** The chapter's name, else the event's. PGN writes "?" for an event nobody named. */
function lineName(game: ParsedGame): string | undefined {
  const event = game.tags.Event?.trim();
  return game.name ?? (event && event !== '?' ? event : undefined);
}

/** Reads a file into the practice deck called `name`, or a new one. A line that is there already is not added again. */
export function importPractice(lib: LibraryData, text: string, name: string, now = new Date()): PracticeImport {
  const found = practiceDecks(lib.decks).find((d) => sameName(d.name, name));
  const deck = found ?? newPracticeDeck(name.trim(), now);
  const edges = lib.edges.filter((e) => e.deckId === deck.id);
  const out: PracticeImport = { lib, deck: found ?? null, added: { w: 0, b: 0 }, already: 0, filled: 0, skipped: { position: 0, empty: 0, unreadable: 0 }, variations: 0, write: null };
  for (const game of parsePgn(text)) {
    const last = game.main.at(-1);
    if (!game.fromStart) out.skipped.position++;
    else if (!game.mainWhole) out.skipped.unreadable++;
    else if (!last) out.skipped.empty++;
    else {
      out.variations += game.variations;
      const label = lineName(game);
      const at = edges.findIndex((e) => e.from === last.from && e.uci === last.uci);
      if (at < 0) {
        const rank = edges.filter((e) => e.from === last.from).length;
        edges.push({ ...last, deckId: deck.id, mine: true, rank, path: game.main.slice(0, -1).map((e) => e.uci), ...(label && { label }) });
        out.added[turnOf(last.from)]++;
        continue;
      }
      // As when a study is imported again: what is there stays, and only what is missing is filled in.
      out.already++;
      const have = edges[at];
      const fresh = { label, glyph: last.glyph, comment: last.comment, shapes: last.shapes, nags: last.nags };
      const missing = Object.entries(fresh).filter(([field, value]) => value && !have[field as keyof typeof fresh]);
      if (!missing.length) continue;
      edges[at] = { ...have, ...Object.fromEntries(missing) };
      out.filled++;
    }
  }
  if (!out.added.w && !out.added.b && !out.filled) return out;
  const saved = { ...deck, updatedAt: now.toISOString() };
  const decks = found ? lib.decks.map((d) => (d.id === deck.id ? saved : d)) : [...lib.decks, saved];
  const all = [...lib.edges.filter((e) => e.deckId !== deck.id), ...edges];
  const synced = syncCards(decks, all, lib.cards, now);
  return {
    ...out,
    deck: saved,
    lib: { decks, edges: all, cards: synced.cards },
    write: { decks: [saved], edges: [{ deckId: deck.id, edges }], cards: synced.added, deleteCards: synced.removed },
  };
}

const n = (k: number, what: string) => `${k} ${what}${k === 1 ? '' : 's'}`;

/** A short report for the person importing. */
export function practiceMessage(r: PracticeImport): string[] {
  const { w, b } = r.added;
  const sides = [w && `${w} as White`, b && `${b} as Black`].filter(Boolean).join(', ');
  const lines: string[] = [];
  if (w + b) lines.push(`Added ${n(w + b, 'line')} to “${r.deck!.name}”: ${sides}.`);
  else lines.push(r.already ? `No new lines for “${r.deck!.name}”.` : 'Nothing to import: no game with moves from the first move on.');
  if (r.already) lines.push(`${r.already} ${r.already === 1 ? 'was' : 'were'} already there${r.filled ? `, ${r.filled} of them now with a name or note from this file` : ''}.`);
  const skipped = (k: number, one: string, many: string) => k && lines.push(`${n(k, 'game')} ${k === 1 ? 'was' : 'were'} skipped: ${k === 1 ? one : many}.`);
  skipped(r.skipped.position, 'it does not start from the first move', 'they do not start from the first move');
  skipped(r.skipped.empty, 'it has no moves', 'they have no moves');
  skipped(r.skipped.unreadable, 'it has a move that cannot be read', 'they have a move that cannot be read');
  if (r.variations) lines.push(`${n(r.variations, 'variation')} left out: only the main line is read.`);
  return lines;
}

/** The lines of a practice deck by name, those without one last. */
export const practiceLines = (edges: Edge[]): Edge[] =>
  [...edges].sort((a, b) => (a.label && b.label ? a.label.localeCompare(b.label, 'en', { numeric: true }) : Number(!a.label) - Number(!b.label)) || a.path!.length - b.path!.length);

/** The deck without one of its lines. */
export const removeLine = (edges: Edge[], line: Pick<Edge, 'from' | 'uci'>): Edge[] => compactRanks(edges.filter((e) => e.from !== line.from || e.uci !== line.uci));
