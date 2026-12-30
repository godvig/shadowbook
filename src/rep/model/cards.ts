// Cards: one per (colour, position, main move). Decks that agree share a card; decks that disagree get one each.
import { createEmptyCard, fsrs, Rating, State, type Grade } from 'ts-fsrs';
import { bookDecks, childrenOf, positionFens, practiceDecks, turnOf } from './deck';
import { enumerateLines, ownPositions, practicePositions } from './lines';
import type { TodaySummary } from './today';
import type { Card, Color, Deck, Edge, LibraryData, Review, Settings } from './types';

export const cardId = (color: Color, key: string, uci: string) => `${color}|${key}|${uci}`;

/** The card id for every position where the user moves (in a practice deck: every position), keyed by position. */
export function deckCardIds(deck: Pick<Deck, 'kind' | 'color'>, edges: Iterable<Edge>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, list] of childrenOf(edges)) {
    const main = list.find((e) => e.mine);
    const side = turnOf(key);
    if (main && (deck.kind === 'practice' || side === deck.color)) out.set(key, cardId(side, key, main.uci));
  }
  return out;
}

/**
 * Brings the cards in line with the decks: a card is created (New) for every main move that has none, and a card
 * that no deck refers to any more is removed. Run after every edge change.
 */
export function syncCards(decks: Deck[], edges: Edge[], cards: Card[], now = new Date()): { cards: Card[]; added: Card[]; removed: string[] } {
  const byDeck = new Map<string, Edge[]>();
  for (const e of edges) {
    const list = byDeck.get(e.deckId);
    if (list) list.push(e);
    else byDeck.set(e.deckId, [e]);
  }
  const needed = new Map<string, { color: Color; fen: string }>();
  for (const d of decks) {
    const list = byDeck.get(d.id) ?? [];
    const fens = positionFens(list);
    for (const [key, id] of deckCardIds(d, list)) if (!needed.has(id)) needed.set(id, { color: turnOf(key), fen: fens.get(key)! });
  }
  const have = new Map(cards.map((c) => [c.id, c]));
  const added: Card[] = [];
  for (const [id, { color, fen }] of needed) {
    if (!have.has(id)) added.push({ id, color, fen, fsrs: createEmptyCard(now), addedAt: now.toISOString() });
  }
  const removed = cards.filter((c) => !needed.has(c.id)).map((c) => c.id);
  const gone = new Set(removed);
  return { cards: [...cards.filter((c) => !gone.has(c.id)), ...added], added, removed };
}

/** Replaces one deck's moves, or adds the deck, and brings the cards in line: the library after it, and what to write. */
export function withEdges<T extends LibraryData>(base: T, deck: Deck, edges: Edge[], now = new Date()) {
  const d = { ...deck, updatedAt: now.toISOString() };
  const decks = base.decks.some((x) => x.id === d.id) ? base.decks.map((x) => (x.id === d.id ? d : x)) : [...base.decks, d];
  const all = [...base.edges.filter((e) => e.deckId !== d.id), ...edges];
  const synced = syncCards(decks, all, base.cards, now);
  return {
    next: { ...base, decks, edges: all, cards: synced.cards } as T,
    change: { decks: [d], edges: [{ deckId: d.id, edges }], cards: synced.added, deleteCards: synced.removed },
  };
}

/** What training needs for one card of one deck: the moves accepted there and a path to show as context. */
export interface Drill {
  card: Card;
  deckId: string;
  key: string;
  /** Full-move number on the first line that reaches the position. */
  move: number;
  /** UCI from the start position to here. */
  path: string[];
  /** Accepted moves in this deck, main first. */
  moves: string[];
  /** The deck is a practice deck. */
  fromPractice?: true;
}

export function deckDrills(deck: Deck, edges: Edge[], cards: Map<string, Card>): Drill[] {
  const depth = deck.kind === 'practice' ? practicePositions(edges) : ownPositions(enumerateLines(edges), deck.color);
  const kids = childrenOf(edges);
  const out: Drill[] = [];
  for (const [key, id] of deckCardIds(deck, edges)) {
    const card = cards.get(id);
    const at = depth.get(key);
    if (!card || !at) continue;
    out.push({ card, deckId: deck.id, key, move: at.move, path: at.path, moves: kids.get(key)!.filter((e) => e.mine).map((e) => e.uci), ...(deck.kind === 'practice' && { fromPractice: true }) });
  }
  return out;
}

export const isNew = (c: Card) => c.fsrs.state === State.New;
export const isDue = (c: Card, now: Date) => !isNew(c) && c.fsrs.due.getTime() <= now.getTime();

/**
 * Deck counts at or after `startMove`, the same wherever an opening is shown. `review`: learned moves that are due.
 * `learn`: moves never trained. `due`: what a session holds now, the reviews plus the new moves today's budget
 * (`newLeft`) still lets in.
 */
export function deckCounts(drills: Drill[], now: Date, newLeft: number, startMove = 1) {
  const inRange = drills.filter((d) => d.move >= startMove);
  const learn = inRange.filter((d) => isNew(d.card)).length;
  const review = inRange.filter((d) => isDue(d.card, now)).length;
  return {
    total: inRange.length,
    learned: inRange.length - learn,
    review,
    learn,
    due: review + Math.min(learn, Math.max(0, newLeft)),
  };
}

/** "Train all": the decks with something to train, most due first. Openings come before practice decks. */
export function trainAllOrder(decks: Deck[], dueOf: (d: Deck) => number): Deck[] {
  const byDue = <T extends Deck>(list: T[]) => list.filter((d) => dueOf(d) > 0).sort((a, b) => dueOf(b) - dueOf(a));
  return [...byDue(bookDecks(decks)), ...byDue(practiceDecks(decks))];
}

/** "Today" for the whole Library, counted once per move across decks, as Train all asks it. `day` is the budget's day. */
export function todaySummary(lib: LibraryData & { settings: Settings; newToday: number }, day: string, secondsPerMove: number): TodaySummary {
  const cards = new Map(lib.cards.map((c) => [c.id, c]));
  const edgesOf = new Map<string, Edge[]>(lib.decks.map((d) => [d.id, []]));
  for (const e of lib.edges) edgesOf.get(e.deckId)?.push(e);
  const learned = new Map<string, number>();
  const fresh = new Set<string>();
  for (const d of lib.decks)
    for (const x of deckDrills(d, edgesOf.get(d.id)!, cards)) {
      if (x.move < d.startMove) continue;
      if (isNew(x.card)) fresh.add(x.card.id);
      else learned.set(x.card.id, Math.floor(x.card.fsrs.due.getTime() / 60000));
    }
  return { v: 1, due: [...learned.values()].sort((a, b) => a - b), fresh: fresh.size, newPerDay: lib.settings.newPerDay, newDay: day, newToday: lib.newToday, secondsPerMove };
}

/** Cards due now, most overdue first, then up to `newLeft` new cards, shallowest first. */
export function drillQueue(drills: Drill[], now: Date, newLeft: number, startMove = 1): Drill[] {
  const inRange = drills.filter((d) => d.move >= startMove);
  const due = inRange.filter((d) => isDue(d.card, now)).sort((a, b) => a.card.fsrs.due.getTime() - b.card.fsrs.due.getTime());
  const fresh = inRange
    .filter((d) => isNew(d.card))
    .sort((a, b) => a.move - b.move || a.card.addedAt.localeCompare(b.card.addedAt))
    .slice(0, Math.max(0, newLeft));
  return [...due, ...fresh];
}

/**
 * "Reset progress" for one deck: its cards start over as new. A card is shared by every deck with the same position
 * and main move, so it starts over there too; those decks are returned so the confirm can name them. The review
 * log is left alone.
 */
export function resetDeck(deck: Deck, decks: Deck[], edges: Edge[], cards: Card[], now = new Date()): { cards: Card[]; reset: Card[]; shared: Deck[] } {
  const of = (d: Deck) => new Set(deckCardIds(d, edges.filter((e) => e.deckId === d.id)).values());
  const ids = of(deck);
  const reset = cards.filter((c) => ids.has(c.id)).map((c) => ({ ...c, fsrs: createEmptyCard(now) }));
  const byId = new Map(reset.map((c) => [c.id, c]));
  const shared = decks.filter((d) => d.id !== deck.id && [...of(d)].some((id) => ids.has(id)));
  return { cards: cards.map((c) => byId.get(c.id) ?? c), reset, shared };
}

const schedulers = new Map<number, ReturnType<typeof fsrs>>();
const schedulerFor = (retention: number) => {
  let s = schedulers.get(retention);
  if (!s) schedulers.set(retention, (s = fsrs({ enable_fuzz: true, request_retention: retention })));
  return s;
};

/** Grades a card and returns the updated card with its review log row. */
export function gradeCard(card: Card, rating: Grade, ctx: { deckId: string; mode: Review['mode']; retention: number }, now = new Date()): { card: Card; review: Review } {
  const { card: next, log } = schedulerFor(ctx.retention).next(card.fsrs, now, rating);
  return {
    card: { ...card, fsrs: next },
    review: {
      cardId: card.id,
      deckId: ctx.deckId,
      at: now.toISOString(),
      rating: rating as Review['rating'],
      mode: ctx.mode,
      wasDue: isDue(card, now),
      elapsedDays: log.elapsed_days,
      stateBefore: log.state,
    },
  };
}

export { Rating };
