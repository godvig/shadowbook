import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { sansToUcis } from '../lib/chess';
import { loadTodaySummary } from '../lib/storage';
import { apply, closeForTests, loadLibrary } from './db';
import { cardId, gradeCard, Rating, withEdges } from './model/cards';
import { addPath, newDeck, START_KEY } from './model/deck';
import { V1_DECK_NAME } from './model/migrateV1';
import type { Color, Deck, LibraryData } from './model/types';
import { placeBetterMove, saveBetterMove, savedLine, whyNotSaved, type PlayedGame } from './saveMove';

const now = new Date('2026-12-22T12:00:00Z');
const u = (moves: string) => sansToUcis(moves.split(' '));
const game = (color: Color, moves: string, costly: number[] = []): PlayedGame => ({ color, ucis: u(moves), costly, name: 'Sparring vs demo' });

/** A Library with one opening per entry: its name, your colour and its lines. */
function library(...openings: { name: string; color?: Color; lines: string[]; trained?: string }[]): LibraryData {
  let lib: LibraryData = { decks: [], edges: [], cards: [] };
  for (const o of openings) {
    const deck: Deck = { ...newDeck({ name: o.name, color: o.color ?? 'w', source: { kind: 'board' } }, now), lastTrainedAt: o.trained };
    lib = withEdges(lib, deck, o.lines.reduce((edges, line) => addPath(edges, deck, u(line)), [] as LibraryData['edges']), now).next;
  }
  return lib;
}
const empty = library();
/** Where the move goes: the opening, and the moves it does not have yet. */
const added = (lib: LibraryData, g: PlayedGame, ply: number, better: string) => {
  const p = placeBetterMove(lib, g, ply, better, now);
  if (p?.kind !== 'add') return p;
  return { name: p.deck.name, isNew: p.isNew, moves: p.edges.filter((e) => !lib.edges.includes(e)).map((e) => e.san).join(' ') };
};

const italian = 'e4 e5 Nf3 Nc6 Bc4';

describe('which opening a better move goes into', () => {
  it('adds what is missing to the opening the game followed, with the better move as your main move', () => {
    const lib = library({ name: 'Italian', lines: [italian] });
    // You played 4.h3; 4.c3 was better.
    const g = game('w', `${italian} Bc5 h3 d6`);
    expect(added(lib, g, 6, 'c3')).toEqual({ name: 'Italian', isNew: false, moves: 'Bc5 c3' });
    const p = placeBetterMove(lib, g, 6, 'c3', now);
    if (p?.kind !== 'add') throw new Error('not added');
    expect(p.edges.find((e) => e.san === 'c3')).toMatchObject({ mine: true, rank: 0, deckId: lib.decks[0].id });
    expect(p.line).toEqual(u(`${italian} Bc5 c3`));
    // One new card: the better move. The move you played is nowhere in the book.
    expect(withEdges(lib, p.deck, p.edges, now).change.cards).toHaveLength(1);
    expect(p.edges.some((e) => e.san === 'h3')).toBe(false);
  });

  it('starts a new opening when you have none, with your moves that lead there', () => {
    expect(added(empty, game('w', `${italian} Bc5 h3`), 6, 'c3')).toEqual({ name: 'Sparring vs demo', isNew: true, moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3' });
    expect(added(empty, game('b', 'e4 c5 Nf3 h6'), 3, 'd6')).toEqual({ name: 'Sparring vs demo', isNew: true, moves: 'e4 c5 Nf3 d6' });
  });

  it('takes the opening that follows the game the longest', () => {
    const lib = library({ name: 'Open games', lines: ['e4 e5 Nf3'], trained: '2026-12-21' }, { name: 'Italian', lines: [`${italian} Bc5`] }, { name: 'Black', color: 'b', lines: [`${italian} Bc5 c3`] });
    expect(added(lib, game('w', `${italian} Bc5 h3`), 6, 'c3')).toEqual({ name: 'Italian', isNew: false, moves: 'c3' });
  });

  it('takes the one trained last when two go equally far', () => {
    const lib = library({ name: 'Old', lines: ['e4 e5 Nf3'], trained: '2026-12-01' }, { name: 'Current', lines: ['e4 e5 Nf3'], trained: '2026-12-20' });
    expect(added(lib, game('w', `${italian} Bc5 h3`), 6, 'c3')).toMatchObject({ name: 'Current' });
  });

  it('leaves an opening alone when you played something else than it says', () => {
    // The book has 3.Bc4 and you tried 3.Bb5: another opening, so your Italian gets no second third move.
    const lib = library({ name: 'Italian', lines: [italian] });
    expect(added(lib, game('w', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 h3'), 8, 'O-O')).toMatchObject({ name: 'Sparring vs demo', isNew: true });
  });

  it('does not put a Sicilian into the Italian because both start with your 1.e4', () => {
    const lib = library({ name: 'Italian', lines: [italian] }, { name: 'Caro-Kann', color: 'b', lines: ['e4 c6'] });
    expect(added(lib, game('w', 'e4 c5 Nf3 d6 h3'), 4, 'd4')).toMatchObject({ name: 'Sparring vs demo', isNew: true });
    expect(added(lib, game('b', 'd4 d5 c4 h6'), 3, 'e6')).toMatchObject({ name: 'Sparring vs demo', isNew: true });
    // The same 1…c6 as your book, met by another second move: that is your Caro-Kann.
    expect(added(lib, game('b', 'e4 c6 Nf3 h6'), 3, 'd5')).toEqual({ name: 'Caro-Kann', isNew: false, moves: 'Nf3 d5' });
  });

  it('puts every opening in a repertoire that is not one opening', () => {
    const sicilian = game('w', 'e4 c5 Nf3 d6 h3');
    // Earlier sparring with the same player, and the opening that has kept its default name.
    for (const name of ['Sparring vs demo', V1_DECK_NAME.w]) expect(added(library({ name, lines: [italian] }), sicilian, 4, 'd4')).toEqual({ name, isNew: false, moves: 'c5 Nf3 d6 d4' });
    // Not when it would give you two first moves.
    expect(added(library({ name: V1_DECK_NAME.w, lines: ['d4 d5'] }), sicilian, 4, 'd4')).toMatchObject({ isNew: true });
  });

  it('gives a second opening for the same player a name of its own', () => {
    // Against the same player you have tried 1.d4 before, and now 1.e4.
    const one = { name: 'Sparring vs demo', lines: ['d4 d5'] };
    expect(added(library(one), game('w', 'e4 c5 h3'), 2, 'Nf3')).toMatchObject({ name: 'Sparring vs demo (2)', isNew: true });
    expect(added(library(one, { name: 'Sparring vs demo (2)', lines: ['c4 e5'] }), game('w', 'e4 c5 h3'), 2, 'Nf3')).toMatchObject({ name: 'Sparring vs demo (3)', isNew: true });
    // The colours are listed apart, so White's name is free.
    expect(added(library({ ...one, color: 'b' }), game('w', 'e4 c5 h3'), 2, 'Nf3')).toMatchObject({ name: 'Sparring vs demo', isNew: true });
  });

  it('adds only the better move when your book reaches the position by another move order', () => {
    const lib = library({ name: 'QGD', lines: ['d4 d5 c4 e6 Nc3 Nf6'] });
    const g = game('w', 'd4 Nf6 c4 e6 Nc3 d5 h3');
    expect(added(lib, g, 6, 'Bg5')).toEqual({ name: 'QGD', isNew: false, moves: 'Bg5' });
    // The way there is the opening's own, so it can be shown in it.
    expect(placeBetterMove(lib, g, 6, 'Bg5', now)).toMatchObject({ line: u('d4 d5 c4 e6 Nc3 Nf6 Bg5') });
  });

  it('makes the move your main one also when the game came back to an earlier position', () => {
    // After 1.Nf3 Nf6 2.Ng1 Ng8 it is the start position again.
    const p = placeBetterMove(empty, game('w', 'Nf3 Nf6 Ng1 Ng8 h3'), 4, 'e4', now);
    expect(p).toMatchObject({ kind: 'add', line: ['e2e4'], edges: [{ san: 'e4', rank: 0 }] });
  });
});

describe('when a better move is not offered', () => {
  const g = game('w', `${italian} Bc5 h3`);
  it('says so when your book has it, and when your book has another move there', () => {
    expect(placeBetterMove(library({ name: 'Italian', lines: [`${italian} Bc5 c3`] }), g, 6, 'c3', now)).toEqual({ kind: 'inBook' });
    // Also as a second choice.
    expect(placeBetterMove(library({ name: 'Italian', lines: [`${italian} Bc5 O-O`, `${italian} Bc5 c3`] }), g, 6, 'c3', now)).toEqual({ kind: 'inBook' });
    expect(placeBetterMove(library({ name: 'Italian', lines: [`${italian} Bc5 O-O`] }), g, 6, 'c3', now)).toMatchObject({ kind: 'otherMove', san: 'O-O' });
    // Your own book move can be the costly one. It stays until you change it.
    expect(placeBetterMove(library({ name: 'Italian', lines: [`${italian} Bc5 h3`] }), g, 6, 'c3', now)).toMatchObject({ kind: 'otherMove', san: 'h3' });
    // A book for the other colour says nothing about yours.
    expect(placeBetterMove(library({ name: 'Black', color: 'b', lines: [`${italian} Bc5 O-O`] }), g, 6, 'c3', now)).toMatchObject({ kind: 'add' });
  });

  it('knows which opening has the other move, and the way there', () => {
    // The first one ends in this position; the second comes to it by 2.Bc4; in the third 4.O-O is only a second choice.
    const lib = library({ name: 'Short', lines: [`${italian} Bc5`] }, { name: 'Bishop', lines: ['e4 e5 Bc4 Nc6 Nf3 Bc5 O-O'] }, { name: 'Both', lines: [`${italian} Bc5 d3`, `${italian} Bc5 O-O`] });
    lib.edges.reverse();
    expect(placeBetterMove(lib, g, 6, 'c3', now)).toEqual({ kind: 'otherMove', san: 'O-O', deckId: lib.decks[1].id, line: u('e4 e5 Bc4 Nc6 Nf3 Bc5') });
  });

  it('does not bring an earlier costly move into your book', () => {
    const twice = game('w', 'e4 e5 h3 Nc6 Bc4 Bc5 a3', [2, 6]);
    expect(placeBetterMove(empty, twice, 6, 'Nf3', now)).toEqual({ kind: 'afterCostly', ply: 2 });
    expect(placeBetterMove(empty, twice, 2, 'Nf3', now)).toMatchObject({ kind: 'add' });
    // Nor when your book ends right where you played it.
    expect(placeBetterMove(library({ name: 'Short', lines: ['e4 e5'] }), twice, 6, 'Nf3', now)).toEqual({ kind: 'afterCostly', ply: 2 });
    // Unless it is there already, by your own choice.
    expect(added(library({ name: 'Mine', lines: ['e4 e5 h3'] }), twice, 6, 'Nf3')).toMatchObject({ name: 'Mine', moves: 'Nc6 Bc4 Bc5 Nf3' });
  });

  it('keeps to the opening, and to moves that differ from yours', () => {
    const long = game('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6 Nbd2 Re8 Nf1 Be6');
    expect(placeBetterMove(empty, long, 18, 'a4', now)).toMatchObject({ kind: 'add' }); // 10.Nbd2
    expect(placeBetterMove(empty, long, 20, 'a4', now)).toBeNull(); // 11.Nf1
    expect(placeBetterMove(empty, g, 6, 'h3', now)).toBeNull();
    expect(placeBetterMove(empty, g, 6, undefined, now)).toBeNull();
    expect(placeBetterMove(empty, g, 6, 'Qxh8', now)).toBeNull();
  });
});

describe('saving with one click', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });
  afterEach(() => {
    closeForTests();
    vi.unstubAllGlobals();
  });
  const day = '2026-12-22';
  const g = game('w', 'e4 e5 h3');
  const store = ({ decks, edges, cards }: LibraryData) => apply({ decks, edges: decks.map((d) => ({ deckId: d.id, edges: edges.filter((e) => e.deckId === d.id) })), cards });

  it('stores the move as a card to learn, once', async () => {
    const first = await saveBetterMove(g, 2, 'Nf3', now);
    expect(first).toMatchObject({ place: { kind: 'add', isNew: true }, learn: 2 });
    const lib = await loadLibrary(day);
    expect(lib.decks.map((d) => d.name)).toEqual(['Sparring vs demo']);
    expect(lib.cards.map((c) => c.id)).toContain(cardId('w', START_KEY, 'e2e4'));
    expect(lib.cards).toHaveLength(2);
    // What it hands back is what is stored, in the order the moves were played.
    expect(first.lib.edges.map((e) => e.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect({ ...first.lib, edges: new Set(first.lib.edges), cards: new Set(first.lib.cards) }).toEqual({ ...lib, edges: new Set(lib.edges), cards: new Set(lib.cards) });

    expect(await saveBetterMove(g, 2, 'Nf3', now)).toEqual({ lib, place: { kind: 'inBook' }, learn: 0 });
    expect(await loadLibrary(day)).toEqual(lib);
  });

  it('works from what is stored now, so a change from another tab is kept', async () => {
    await store(library({ name: 'Open games', lines: ['e4 e5 Bc4', 'e4 c5 c3'] }));
    // The other tab chose 2.Bc4 here: nothing is written over it.
    expect(await saveBetterMove(g, 2, 'Nf3', now)).toMatchObject({ place: { kind: 'otherMove', san: 'Bc4' }, learn: 0 });
    // And another position goes into the same opening, beside its other moves.
    expect(await saveBetterMove(game('w', 'e4 e5 Bc4 Nc6 h3'), 4, 'Nf3', now)).toMatchObject({ place: { kind: 'add', isNew: false }, learn: 1 });
    expect((await loadLibrary(day)).edges.map((e) => e.san).sort()).toEqual(['Bc4', 'Nc6', 'Nf3', 'c3', 'c5', 'e4', 'e5']);
  });

  it('changes nothing else in the Library', async () => {
    // A move you have learned, a second choice, a first move to train, and an opening for the other colour.
    const lib = library({ name: 'Italian', lines: [`${italian} Bc5`, 'e4 e5 Nc3'], trained: '2026-12-21' }, { name: 'Caro-Kann', color: 'b', lines: ['e4 c6 d4 d5'] });
    const learned = gradeCard(lib.cards[0], Rating.Good, { deckId: lib.decks[0].id, mode: 'lines', retention: 0.9 }, now).card;
    await store({ ...lib, decks: lib.decks.map((d) => ({ ...d, startMove: 2 })), cards: [learned, ...lib.cards.slice(1)] });
    const before = await loadLibrary(day);
    const later = new Date('2026-12-22T13:00:00Z');
    await saveBetterMove(game('w', `${italian} Bc5 h3`), 6, 'c3', later);
    const after = await loadLibrary(day);
    expect(after.decks).toEqual(before.decks.map((d) => (d.name === 'Italian' ? { ...d, updatedAt: later.toISOString() } : d)));
    expect(after.edges).toEqual(expect.arrayContaining(before.edges));
    expect(after.cards).toEqual(expect.arrayContaining(before.cards));
    expect([after.edges.length, after.cards.length]).toEqual([before.edges.length + 1, before.cards.length + 1]);
  });

  it('keeps both when two are clicked at once', async () => {
    // The game leaves the book by 2.Nf3 and is back in it at move 4, so both moves have a button.
    await store(library({ name: V1_DECK_NAME.w, lines: ['d4 d5 c4 e6 Nf3 Nf6'] }));
    const twice = game('w', 'd4 Nf6 Nf3 d5 c4 e6 h3', [2, 6]);
    const [a, b] = await Promise.all([saveBetterMove(twice, 2, 'c4', now), saveBetterMove(twice, 6, 'Bg5', now)]);
    expect([a.place?.kind, b.place?.kind]).toEqual(['add', 'add']);
    expect((await loadLibrary(day)).edges.map((e) => e.san).sort()).toEqual(['Bg5', 'Nf3', 'Nf6', 'Nf6', 'c4', 'c4', 'd4', 'd5', 'e6']);
  });

  it('goes on after a save that failed', async () => {
    const real = globalThis.indexedDB;
    globalThis.indexedDB = { open: () => { throw new Error('blocked'); } } as unknown as IDBFactory;
    await expect(saveBetterMove(g, 2, 'Nf3', now)).rejects.toThrow('blocked');
    globalThis.indexedDB = real;
    expect(await saveBetterMove(g, 2, 'Nf3', now)).toMatchObject({ place: { kind: 'add' } });
  });

  it('counts only the moves that training will ask', async () => {
    const lib = library({ name: 'Caro-Kann', color: 'b', lines: ['e4 c6 d4 d5 Nc3'] });
    await store({ ...lib, decks: lib.decks.map((d) => ({ ...d, startMove: 5 })) });
    expect(await saveBetterMove(game('b', 'e4 c6 d4 d5 Nc3 h6'), 5, 'dxe4', now)).toMatchObject({ place: { kind: 'add' }, learn: 0 });
  });

  it('tells Home how many moves wait, at the pace it knew', async () => {
    const kept = new Map([['shadowbook.today', JSON.stringify({ v: 1, due: [], fresh: 0, newPerDay: 10, newDay: day, newToday: 0, secondsPerMove: 12 })]]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
    await saveBetterMove(g, 2, 'Nf3', now);
    expect(loadTodaySummary()).toMatchObject({ fresh: 2, newDay: day, secondsPerMove: 12 });
  });
});

describe('what the debrief says about it', () => {
  it('names the opening, and how many moves there are to learn', () => {
    const deck = { name: 'Italian', startMove: 1 };
    expect(savedLine({ deck, isNew: false, learn: 1, move: '4.c3' })).toBe('Added to Italian, as a new move to learn.');
    expect(savedLine({ deck, isNew: false, learn: 3, move: '6.Re1' })).toBe('Added to Italian: 3 new moves to learn, up to 6.Re1.');
    expect(savedLine({ deck, isNew: true, learn: 4, move: '4.c3' })).toBe('Added as a new opening, Italian: 4 new moves to learn, up to 4.c3.');
    expect(savedLine({ deck, isNew: true, learn: 1, move: '1.e4' })).toBe('Added as a new opening, Italian, with one move to learn.');
    expect(savedLine({ deck: { name: 'Caro-Kann', startMove: 5 }, isNew: false, learn: 0, move: '3…dxe4' })).toBe('Added to Caro-Kann. Training starts at move 5 there, so this one is not asked until you change that.');
  });

  it('says why a save failed and what to do, never in the browser’s words', () => {
    expect(whyNotSaved(new DOMException('Encountered full disk', 'QuotaExceededError'))).toBe('This browser has no storage left for Shadowbook. Free up some space and try again.');
    const other = whyNotSaved(new DOMException('A mutation operation was attempted on a database that did not allow mutations.', 'InvalidStateError'));
    expect(other).toBe('This browser did not let Shadowbook store it. A private window or blocked site data can cause that. Allow site data for this page and try again.');
    expect(whyNotSaved(null)).toBe(other);
  });
});
