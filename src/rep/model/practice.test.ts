import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Game } from '../../lib/types';
import { sansToUcis } from '../../lib/chess';
import { placeBetterMove } from '../saveMove';
import { backupJson, parseBackup } from './backup';
import { cardId, deckDrills, gradeCard, Rating, resetDeck, syncCards, todaySummary, trainAllOrder, withEdges } from './cards';
import { addPath, countDecks, isBook, newDeck, ownMoveIndex, START_KEY, turnOf } from './deck';
import { planBuild } from './fromGames';
import { importMessage, importText } from './importer';
import { analyse } from './insights';
import { serializePractice } from './pgn';
import { importPractice, nameFromFile, practiceLines, practiceMessage, removeLine } from './practice';
import { positionsFor, startSession, step, type Event, type Session } from './session';
import { DEFAULT_SETTINGS, type LibraryData } from './types';

const file = readFileSync(new URL('./__fixtures__/practice.pgn', import.meta.url), 'utf8');
const now = new Date('2026-12-30T12:00:00Z');
const later = new Date('2026-12-31T12:00:00Z');
const empty: LibraryData = { decks: [], edges: [], cards: [] };
const u = (moves: string) => sansToUcis(moves.split(' '));
const first = () => importPractice(empty, file, 'Blitz mistakes', now);
const game = (moves: string, tags = '') => `[Event "?"]\n${tags}\n\n${moves} *\n`;
const drillsOf = (lib: LibraryData) => deckDrills(lib.decks[0], lib.edges, new Map(lib.cards.map((c) => [c.id, c])));

describe('importing a practice deck', () => {
  it('takes the last move of each game, by the side that plays it, and leaves out what it cannot use', () => {
    const r = first();
    expect(r.added).toEqual({ w: 3, b: 3 });
    expect(r.deck).toMatchObject({ kind: 'practice', name: 'Blitz mistakes' });
    expect('color' in r.deck!).toBe(false);
    expect(practiceMessage(r)).toEqual([
      'Added 6 lines to “Blitz mistakes”: 3 as White, 3 as Black.',
      '1 game was skipped: it does not start from the first move.',
      '1 game was skipped: it has no moves.',
      '1 game was skipped: it has a move that cannot be read.',
      '2 variations left out: only the main line is read.',
    ]);
  });

  it('stores only the moves to find, with the way there as it was played, and what the file says about them', () => {
    const { lib } = first();
    expect(lib.edges.map((e) => e.san).sort()).toEqual(['Bc5', 'Nf3', 'Nf6', 'Nxd4', 'Qf3', 'dxe5']);
    const e = lib.edges.find((x) => x.san === 'Nxd4')!;
    expect(e).toMatchObject({ label: 'Take the knight', glyph: '!', comment: 'The pawn on e5 is bait: 4.Nxe5 runs into Qg5.', path: u('e4 e5 Nf3 Nc6 Bc4 Nd4') });
    expect(e.shapes).toEqual([{ orig: 'e5', brush: 'green' }, { orig: 'f3', dest: 'd4', brush: 'green' }]);
    // Without a chapter name, the event names the line.
    expect(lib.edges.find((x) => x.san === 'Nf3')!.label).toBe('Attack the pawn');
  });

  it('has one card per position with a move to find, and accepts both moves where there are two', () => {
    const { lib } = first();
    expect(lib.cards).toHaveLength(5);
    expect(lib.cards.map((c) => c.color).sort()).toEqual(['b', 'b', 'w', 'w', 'w']);
    expect(lib.cards.every((c) => c.fen.startsWith(c.id.split('|')[1]))).toBe(true);
    expect(drillsOf(lib).find((d) => d.moves.length === 2)!.moves).toEqual(u('e4 e5 Nf3 Nc6 Bc4 Nf6').slice(-1).concat(u('e4 e5 Nf3 Nc6 Bc4 Bc5').slice(-1)));
  });

  it('changes nothing when the same file comes again, whatever case the name has', () => {
    const { lib } = first();
    const again = importPractice(lib, file, ' blitz MISTAKES ', later);
    expect(again.write).toBeNull();
    expect(again.lib).toBe(lib);
    expect(practiceMessage(again).slice(0, 2)).toEqual(['No new lines for “Blitz mistakes”.', '6 were already there.']);
  });

  it('adds new lines to the deck of that name, keeps progress, and fills in what a line did not have', () => {
    const a = importPractice(empty, game('1. e4 e5'), 'Mine', now);
    const card = gradeCard(a.lib.cards[0], Rating.Good, { deckId: a.deck!.id, mode: 'positions', retention: 0.9 }, now).card;
    const b = importPractice({ ...a.lib, cards: [card] }, `${game('1. e4 e5 { Fight for the centre. }', '[ChapterName "Meet it"]')}\n${game('1. e4 c5')}\n${game('1. d4')}`, 'Mine', later);
    expect(b.lib.decks).toHaveLength(1);
    expect(practiceMessage(b).slice(0, 2)).toEqual(['Added 2 lines to “Mine”: 1 as White, 1 as Black.', '1 was already there, 1 of them now with a name or note from this file.']);
    expect(b.lib.edges.find((e) => e.san === 'e5')).toMatchObject({ label: 'Meet it', comment: 'Fight for the centre.', rank: 0 });
    // 1…c5 is asked in the same position: the card stays, and so does what was learned.
    expect(b.lib.cards).toContain(card);
  });

  it('keeps the way each game went, also through a repeated position or another move order', () => {
    const back = importPractice(empty, game('1. Nf3 Nf6 2. Ng1 Ng8 3. d4 d5 4. c4'), 'A', now);
    expect(back.lib.edges[0].path).toEqual(u('Nf3 Nf6 Ng1 Ng8 d4 d5'));
    const two = importPractice(empty, `${game('1. e4 e5 2. Nf3 Nc6 3. Bc4')}\n${game('1. Nf3 Nc6 2. e4 e5 3. Bb5')}`, 'B', now);
    expect(two.lib.edges.map((e) => e.path)).toEqual([u('e4 e5 Nf3 Nc6'), u('Nf3 Nc6 e4 e5')]);
    expect(two.lib.cards).toHaveLength(1);
  });

  it('leaves out a game whose main line may have ended somewhere else', () => {
    for (const moves of ['1. e4 e5 2. -- Nc6', '1. e4 e5 (1... c5 2. Nf3', '1. e4 e5) 2. Nf3', '1. e4 Zf6']) {
      expect(importPractice(empty, game(moves), 'X', now), moves).toMatchObject({ deck: null, write: null, skipped: { unreadable: 1 } });
    }
    // A bad move in a variation says nothing about the main line.
    expect(importPractice(empty, game('1. e4 e5 (1... Qh1) 2. Nf3'), 'X', now).added).toEqual({ w: 1, b: 0 });
    expect(practiceMessage(importPractice(empty, 'no chess here', 'X', now))[0]).toBe('Nothing to import: no game with moves from the first move on.');
  });

  it('is named after the file, with letters put together as they are typed', () => {
    expect(nameFromFile('Blitz misstag.pgn')).toBe('Blitz misstag');
    expect(nameFromFile('Sma\u030A fel.PGN')).toBe('Små fel');
  });
});

describe('training a practice deck', () => {
  const start = (lib: LibraryData, pause = false) => startSession('positions', positionsFor(drillsOf(lib), { [lib.decks[0].id]: lib.edges }), { [lib.decks[0].id]: lib.edges }, { now, cards: lib.cards, newLeft: 20, pause });
  const run = (s: Session, ...events: Event[]) => events.reduce((r, e) => { const x = step(r.session, e); return { session: x.session, effects: [...r.effects, ...x.effects] }; }, { session: s, effects: [] as ReturnType<typeof step>['effects'] });

  it('asks one move per card, from the side to move, with the way there on the board', () => {
    const { lib } = first();
    const items = positionsFor(drillsOf(lib), { [lib.decks[0].id]: lib.edges });
    expect(items).toHaveLength(5);
    for (const it of items) {
      const last = it.steps.at(-1)!;
      expect(it.asked).toEqual([it.steps.length - 1]);
      expect(it.instant).toBe(it.steps.length - 1);
      expect(it.color).toBe(turnOf(last.from));
      expect(it.steps.slice(0, -1).map((x) => x.uci)).toEqual(lib.edges.find((e) => e.from === last.from)!.path);
    }
    expect(new Set(items.map((it) => it.color))).toEqual(new Set(['w', 'b']));
  });

  it('asks a new card at once instead of showing the move, and grades the answer', () => {
    const { lib } = first();
    const s = start(lib);
    expect(s.phase).toBe('ask');
    expect(s.newLeft).toBe(19);
    const right = run(s, { type: 'move', uci: s.items[0].steps.at(-1)!.uci });
    expect(right.effects).toMatchObject([{ type: 'grade', rating: Rating.Good, mode: 'positions' }]);
    // The name and the note are read before the next position comes, also without Pause after each move.
    expect(right.session).toMatchObject({ phase: 'feedback', feedback: { edge: { label: s.items[0].steps.at(-1)!.edge!.label } } });
    expect(run(right.session, { type: 'continue' }, { type: 'tick' }).session).toMatchObject({ index: 1, phase: 'ask' });
  });

  it('grades a miss as Again, and can show the move after a wrong one', () => {
    const s = start(first().lib);
    const wrong = run(s, { type: 'move', uci: 'a2a4' });
    expect(wrong.session.phase).toBe('offbook');
    const shown = run(wrong.session, { type: 'show' });
    expect(shown.session).toMatchObject({ phase: 'ask', shown: true });
    expect(run(shown.session, { type: 'move', uci: s.items[0].steps.at(-1)!.uci }).effects).toMatchObject([{ rating: Rating.Again }]);
  });

  it('never adds a move to the deck', () => {
    const s = start(first().lib);
    const wrong = run(s, { type: 'move', uci: 'a2a4' }).session;
    for (const type of ['addAlternative', 'makeMain'] as const) expect(step(wrong, { type })).toEqual({ session: wrong, effects: [] });
    expect(step(s, { type: 'addHere' })).toEqual({ session: s, effects: [] });
  });

  it('keeps to today’s budget for new moves', () => {
    const { lib } = first();
    const s = startSession('positions', positionsFor(drillsOf(lib), {}), {}, { now, cards: lib.cards, newLeft: 1, pause: false });
    expect(run(s, { type: 'move', uci: s.items[0].steps.at(-1)!.uci }, { type: 'tick' }).session.phase).toBe('done');
  });

  it('counts in Today, and comes after the openings in Train all', () => {
    const { lib } = first();
    expect(todaySummary({ ...lib, settings: DEFAULT_SETTINGS, newToday: 0 }, '2026-12-30', 20).fresh).toBe(5);
    const [practice] = lib.decks;
    const italian = newDeck({ name: 'Italian', color: 'w', source: { kind: 'board' } }, now);
    const quiet = newDeck({ name: 'Quiet', color: 'b', source: { kind: 'board' } }, now);
    const due = new Map([[practice.id, 9], [italian.id, 1], [quiet.id, 0]]);
    expect(trainAllOrder([practice, quiet, italian], (d) => due.get(d.id)!).map((d) => d.name)).toEqual(['Italian', 'Blitz mistakes']);
  });

  it('shares a card with an opening that has the same position and main move', () => {
    const { lib } = first();
    const deck = newDeck({ name: 'Italian', color: 'w', source: { kind: 'board' } }, now);
    const { next, change } = withEdges(lib, deck, addPath([], deck, u('e4 e5 Nf3')), now);
    // 1.e4 is new; 2.Nf3 is the card "Attack the pawn" has.
    expect(change.cards.map((c) => c.id)).toEqual([cardId('w', START_KEY, 'e2e4')]);
    expect(resetDeck(next.decks[0], next.decks, next.edges, next.cards, now).shared.map((d) => d.name)).toEqual(['Italian']);
  });
});

describe('a practice deck is never the book', () => {
  const { lib } = first();
  const nf3 = lib.edges.find((e) => e.san === 'Nf3')!;

  it('is not in the index of your moves', () => {
    expect(lib.decks.some(isBook)).toBe(false);
    const own = ownMoveIndex(lib.decks, lib.edges);
    expect([own.size('w'), own.size('b')]).toEqual([0, 0]);
    expect(own.ownMoves('w', nf3.from)).toEqual([]);
    expect(own.has('w', nf3.from) || own.goesOn('w', nf3.from)).toBe(false);
  });

  it('is not seen by Insights', () => {
    const played: Game[] = Array.from({ length: 4 }, () => ({ white: 'me', black: 'them', ucis: u('e4 e5 Bc4 Nc6'), result: '0-1' }) as unknown as Game);
    const r = analyse(played, 'me', lib.decks, lib.edges);
    expect(r.games).toBe(4);
    expect([r.forgot, r.noAnswer]).toEqual([[], []]);
    expect(r.repeated.every((h) => !h.book.length)).toBe(true);
  });

  it('is never where "Add to my book" puts a move, and does not take a name from an opening', () => {
    const g = { color: 'w' as const, ucis: u('e4 e5 Bc4 Nc6'), costly: [2], name: 'Blitz mistakes' };
    const place = placeBetterMove(lib, g, 2, 'Nf3', now);
    expect(place).toMatchObject({ kind: 'add', isNew: true, deck: { name: 'Blitz mistakes', color: 'w' } });
    if (place?.kind !== 'add') throw new Error('not added');
    expect(place.edges.map((e) => e.san)).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('is not updated by openings built from games', () => {
    const plan = planBuild(lib, [{ name: 'Open games', color: 'w', opening: 'Open games', games: 3, points: 1, edges: [] } as never], { site: 'lichess', username: 'me' }, now);
    expect(plan.map((p) => p.isNew)).toEqual([true]);
  });
});

describe('a practice deck in a file', () => {
  const plain = (lib: LibraryData) => lib.edges.map((e) => ({ ...e, deckId: '', toFen: '' })).sort((a, b) => `${a.from}${a.uci}`.localeCompare(`${b.from}${b.uci}`));

  it('is exported as one game per line and imported as the same deck', () => {
    const { lib } = first();
    const pgn = serializePractice(practiceLines(lib.edges));
    expect(pgn.match(/\[Event /g)).toHaveLength(6);
    expect(pgn).toContain('[ChapterName "Take the piece back"]\n[Orientation "black"]');
    const back = importPractice(empty, pgn, 'Blitz mistakes', now).lib;
    expect(plain(back)).toEqual(plain(lib));
    expect(back.cards.map((c) => c.id).sort()).toEqual(lib.cards.map((c) => c.id).sort());
    expect(importPractice(lib, pgn, 'Blitz mistakes', later).write).toBeNull();
  });

  it('keeps a line without a name, and the order of two moves in one position', () => {
    const { lib } = importPractice(empty, `${game('1. e4 e5', '[ChapterName "Z"]')}\n${game('1. e4 c5', '[ChapterName "A"]')}\n${game('1. d4')}`, 'X', now);
    expect(practiceLines(lib.edges).map((e) => e.label)).toEqual(['A', 'Z', undefined]);
    expect(plain(importPractice(empty, serializePractice(practiceLines(lib.edges)), 'X', now).lib)).toEqual(plain(lib));
  });

  it('is refused where a file becomes openings, even when only one game has the mark', () => {
    const pgn = serializePractice(first().lib.edges);
    for (const text of [pgn, `${game('1. d4 d5')}\n${pgn}`]) {
      const r = importText(empty, text, { color: 'w', source: () => ({ kind: 'pgn' }), openings: {}, now });
      expect(r.decks).toEqual([]);
      expect(r.lib).toEqual(empty);
      expect(importMessage(r)).toEqual(['This file is a practice deck. Import it under Import a practice deck, or its moves become openings in your book.']);
    }
    expect(importText(empty, file, { color: 'w', source: () => ({ kind: 'pgn' }), openings: {}, now }).decks.length).toBeGreaterThan(0);
  });
});

describe('a practice deck in the library', () => {
  it('loses a line with its card, and keeps the other move of the same position', () => {
    const { lib } = first();
    const nf6 = lib.edges.find((e) => e.san === 'Nf6')!;
    const edges = removeLine(lib.edges, nf6);
    expect(edges.find((e) => e.san === 'Bc5')!.rank).toBe(0);
    const synced = syncCards(lib.decks, edges, lib.cards, now);
    expect(synced.removed).toEqual([cardId('b', nf6.from, nf6.uci)]);
    expect(synced.cards).toHaveLength(5);
    expect(syncCards(lib.decks, removeLine(lib.edges, lib.edges.find((e) => e.san === 'Qf3')!), lib.cards, now).cards).toHaveLength(4);
  });

  it('is counted beside the openings', () => {
    const { decks } = first().lib;
    const opening = newDeck({ name: 'Italian', color: 'w', source: { kind: 'board' } }, now);
    expect([countDecks([]), countDecks([opening]), countDecks(decks), countDecks([opening, opening, ...decks])]).toEqual(['0 openings', '1 opening', '1 practice deck', '2 openings and 1 practice deck']);
  });

  it('survives a backup, and a damaged one is refused', () => {
    const { lib } = first();
    const text = backupJson({ ...lib, reviews: [] });
    expect(parseBackup(text, now)).toMatchObject({ decks: lib.decks, edges: lib.edges, cards: lib.cards });
    const [deck] = lib.decks;
    const [edge, ...rest] = lib.edges;
    const damaged = [
      { decks: [{ ...deck, color: 'w' }] },
      { decks: [{ ...deck, kind: 'other' }] },
      { edges: [{ ...edge, path: undefined }, ...rest] },
      { edges: [{ ...edge, path: ['e2e4'] }, ...rest] },
      { edges: [{ ...edge, path: ['e2e5'] }, ...rest] },
      { edges: [{ ...edge, label: 7 }, ...rest] },
    ];
    for (const part of damaged) expect(() => parseBackup(JSON.stringify({ ...JSON.parse(text), ...part }), now)).toThrow('damaged');
  });
});
