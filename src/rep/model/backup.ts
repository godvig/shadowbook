// JSON backups of the Library. Version 2 holds decks, edges, cards, reviews and settings; version 1 backups
// (one card per position) are migrated on restore.
import type { Card as FsrsCard } from 'ts-fsrs';
import { fenKey, playUci } from '../../lib/chess';
import { Chess } from 'chess.js';
import { syncCards } from './cards';
import { fenAfter, practiceDecks } from './deck';
import { migrateV1, revive, type RepEntry } from './migrateV1';
import type { Card, Deck, Edge, LibraryData, Review, Settings } from './types';

export interface Backup extends LibraryData {
  reviews: Review[];
  settings?: Settings;
}

export function backupJson(b: Backup): string {
  return JSON.stringify({ app: 'shadowbook', kind: 'library', version: 2, ...b }, null, 1);
}

const reviveCard = (c: Card): Card => {
  const f = c.fsrs as FsrsCard & Record<string, unknown>;
  return { ...c, fsrs: { ...f, due: new Date(f.due), last_review: f.last_review ? new Date(f.last_review as unknown as string) : undefined } as FsrsCard };
};

const texts = (...values: unknown[]) => values.every((v) => typeof v === 'string');

/** An opening has a colour; a practice deck has none. */
const known = (d: Deck) => (d.kind === undefined ? d.color === 'w' || d.color === 'b' : d.kind === 'practice' && d.color === undefined);

/** Training plays a practice line from its `path`, so the path has to lead to the position. Throws when it does not play. */
const plays = (e: Edge) => {
  if (!Array.isArray(e.path) || !['string', 'undefined'].includes(typeof e.label)) return false;
  const chess = new Chess(fenAfter(e.path));
  return fenKey(chess.fen()) === e.from && playUci(chess, e.uci).san === e.san;
};

/**
 * Can it be stored and read back? Restoring empties the Library first, so what the database would refuse, or what would
 * keep the Library from opening, has to be found before that.
 */
const whole = (b: Backup): boolean => {
  const practice = new Set(practiceDecks(b.decks).map((d) => d.id));
  return (
    b.decks.every((d) => texts(d.id, d.name, d.createdAt, d.updatedAt, d.source.kind) && known(d)) &&
    b.edges.every((e) => texts(e.deckId, e.from, e.uci, e.san, e.to, e.toFen) && (!practice.has(e.deckId) || plays(e))) &&
    b.cards.every((c) => texts(c.id, c.fen) && !Number.isNaN(c.fsrs.due.getTime()))
  );
};

/** Reads a v2 backup, or a v1 one (migrated). Throws with a readable message on anything else. */
export function parseBackup(text: string, now = new Date()): Backup {
  let data: Saved | null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Shadowbook backup.');
  }
  let backup: Backup | null;
  try {
    backup = read(data, now);
    if (backup && !whole(backup)) throw new Error();
  } catch {
    throw new Error('That backup is damaged, so nothing was restored.');
  }
  if (!backup) throw new Error('That file is not a Shadowbook backup.');
  return backup;
}

/** What a backup file says it holds; `whole` checks it. */
type Saved = Partial<Backup> & { kind?: string; version?: number; entries?: RepEntry[] };

function read(data: Saved | null, now: Date): Backup | null {
  if (data?.kind === 'repertoire' && Array.isArray(data.entries)) {
    const v1 = migrateV1(data.entries.map(revive), now);
    return { decks: v1.decks, edges: v1.edges, cards: syncCards(v1.decks, v1.edges, v1.cards, now).cards, reviews: [] };
  }
  if (data?.kind === 'library' && data.version === 2 && Array.isArray(data.decks) && Array.isArray(data.edges) && Array.isArray(data.cards)) {
    return { decks: data.decks, edges: data.edges, cards: data.cards.map(reviveCard), reviews: Array.isArray(data.reviews) ? data.reviews : [], settings: data.settings };
  }
  return null;
}
