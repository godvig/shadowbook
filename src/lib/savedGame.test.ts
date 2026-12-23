import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlySource } from '../views/Game';
import { sansToUcis } from './chess';
import { demoGames } from './demo';
import { demoOpponent, makeOpponent, withTimeClasses } from './opponent';
import { dropGame, gameAgainst, isAgainst, keepGame, keptGame, moveToContinue, newGame, opponentOf, playView, type SavedGame } from './savedGame';

const book = (uci: string) => ({ uci, source: 'book' as const, n: 17, total: 17 });
const game = (sans: string, over: Partial<SavedGame> = {}): SavedGame => {
  const ucis = sansToUcis(sans.split(' ').filter(Boolean));
  return {
    v: 1,
    who: 'lichess/pawnstorm_ida',
    player: 'pawnstorm_ida',
    timeClasses: ['blitz'],
    settings: { you: 'w', elo: 1550, yourElo: 1400, useBook: true },
    startUcis: [],
    ucis,
    sources: ucis.map((_, i): PlySource => (i % 2 ? 'book' : 'you')),
    books: ucis.map((u, i) => (i % 2 ? book(u) : null)),
    ...over,
  };
};

const items = new Map<string, string>();
const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) };

describe('the game being played', () => {
  beforeEach(() => {
    items.clear();
    vi.stubGlobal('sessionStorage', storage);
    dropGame();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is there again as it was, for the same opponent only', () => {
    keepGame(game('e4 c5 Nf3'));
    expect(keptGame('lichess/PawnStorm_Ida')).toEqual(game('e4 c5 Nf3'));
    expect(keptGame('chess.com/pawnstorm_ida')).toBeNull();
    dropGame();
    expect(keptGame('lichess/pawnstorm_ida')).toBeNull();
    expect(items.size).toBe(0);
  });

  it('belongs to one player of an uploaded file, whose address has no name', () => {
    keepGame(game('e4 c5', { who: 'pgn', player: 'RookRita' }));
    expect(gameAgainst(makeOpponent('pgn', 'RookRita', []))).not.toBeNull();
    expect(gameAgainst(makeOpponent('pgn', 'Someone Else', []))).toBeNull();
    expect(gameAgainst(demoOpponent())).toBeNull();
    // Nobody is loaded after a reload: the page asks for the file, and whose game it was is known.
    expect(keptGame('pgn')?.player).toBe('RookRita');
  });

  it('is read back after a reload, when only the browser’s storage remembers it', async () => {
    keepGame(game('d4 Nf6 c4'));
    vi.resetModules();
    const reloaded = await import('./savedGame');
    expect(reloaded.keptGame('lichess/pawnstorm_ida')).toEqual(game('d4 Nf6 c4'));
  });

  it('survives Back and Forward when the browser keeps nothing', () => {
    vi.stubGlobal('sessionStorage', { ...storage, getItem: () => null, setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } });
    keepGame(game('e4 c5'));
    expect(keptGame('lichess/pawnstorm_ida')).toEqual(game('e4 c5'));
    vi.stubGlobal('sessionStorage', undefined);
    keepGame(game('e4 c5 Nf3 e6'));
    expect(keptGame('lichess/pawnstorm_ida')).toEqual(game('e4 c5 Nf3 e6'));
    dropGame();
    expect(keptGame('lichess/pawnstorm_ida')).toBeNull();
  });

  it('is ignored when it cannot be played on from', async () => {
    const good = game('e4 c5');
    const bad: unknown[] = [
      null,
      'not a game',
      { ...good, v: 2 },
      { ...good, ucis: ['e2e5', 'c7c5'] },
      { ...good, sources: ['you'] },
      { ...good, books: [] },
      { ...good, sources: 'yb' },
      { ...good, books: 'nb' },
      { ...good, startUcis: ['d2d4'] },
      { ...good, startUcis: undefined },
      { ...good, settings: undefined },
      { ...good, settings: { ...good.settings, you: 'random' } },
      { ...good, timeClasses: 'blitz' },
    ];
    for (const value of bad) {
      items.set('shadowbook.game', JSON.stringify(value));
      vi.resetModules();
      expect((await import('./savedGame')).keptGame('lichess/pawnstorm_ida'), JSON.stringify(value)).toBeNull();
    }
    items.set('shadowbook.game', '{"v":1,');
    vi.resetModules();
    expect((await import('./savedGame')).keptGame('lichess/pawnstorm_ida')).toBeNull();
  });
});

describe('what the report offers to continue', () => {
  it('names the move you are at', () => {
    expect(moveToContinue(game('e4'))).toBe(1);
    expect(moveToContinue(game('e4 c5'))).toBe(2);
    expect(moveToContinue(game('e4 c5 Nf3 e6'))).toBe(3);
  });

  it('offers nothing without a move on the board, or when the game is over', () => {
    expect(moveToContinue(null)).toBeNull();
    expect(moveToContinue(game(''))).toBeNull();
    expect(moveToContinue(game('f3 e5 g4 Qh4#'))).toBeNull();
  });
});

describe('what an address for sparring shows', () => {
  const who = 'lichess/pawnstorm_ida';
  const finished = { ...game('f3 e5 g4 Qh4#'), result: '0-1' as const, reason: 'checkmate' };
  beforeEach(() => {
    items.clear();
    vi.stubGlobal('sessionStorage', storage);
    dropGame();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is the game while it is kept, else the report', () => {
    expect(playView(`#play/${who}/game`, null)).toEqual({ name: 'report', who });
    keepGame(game('e4 c5'));
    expect(playView(`#play/${who}/game`, null)).toEqual({ name: 'game', game: game('e4 c5') });
    expect(playView('#play/demo/game', null)).toEqual({ name: 'report', who: 'demo' });
    expect(playView(`#play/${who}`, null)).toEqual({ name: 'report', who });
  });

  it('is the debrief of the game in its own history entry, else the report', () => {
    expect(playView(`#play/${who}/debrief`, { from: 'report', finished })).toEqual({ name: 'debrief', game: finished });
    for (const state of [null, {}, { finished: game('e4 c5') }, { finished: { ...finished, who: 'demo' } }]) expect(playView(`#play/${who}/debrief`, state)).toEqual({ name: 'report', who });
  });

  it('remembers which player of an uploaded file it was about, since the address does not say', () => {
    expect(playView('#play/pgn', { from: 'home', player: 'RookRita' })).toEqual({ name: 'report', who: 'pgn', player: 'RookRita' });
    expect(playView('#play/pgn', null)).toEqual({ name: 'report', who: 'pgn' });
    // Another player's game is kept by now: the one that was here is gone.
    keepGame(game('e4 c5', { who: 'pgn', player: 'Knight Nils' }));
    expect(playView('#play/pgn/game', { player: 'RookRita' })).toEqual({ name: 'report', who: 'pgn', player: 'RookRita' });
    expect(playView('#play/pgn/game', { player: 'Knight Nils' })?.name).toBe('game');
    expect(playView('#play/pgn/game', null)?.name).toBe('game');
  });

  it('is nothing for any other address', () => {
    expect(playView('#library', { finished })).toBeNull();
    expect(playView('', null)).toBeNull();
  });

  it('is about one opponent, and for a game with an uploaded file about one player in it', () => {
    expect(isAgainst(game('e4'), makeOpponent('lichess', 'PawnStorm_Ida', []))).toBe(true);
    expect(isAgainst(game('e4'), makeOpponent('chess.com', 'pawnstorm_ida', []))).toBe(false);
    const file = makeOpponent('pgn', 'RookRita', []);
    expect(isAgainst({ who: 'pgn' }, file)).toBe(true);
    expect(isAgainst(game('e4', { who: 'pgn', player: 'RookRita' }), file)).toBe(true);
    expect(isAgainst(game('e4', { who: 'pgn', player: 'Someone Else' }), file)).toBe(false);
  });
});

describe('the opponent of a view, among those the tab has met', () => {
  const rita = makeOpponent('pgn', 'RookRita', demoGames());
  const nils = makeOpponent('pgn', 'Knight Nils', demoGames());
  const ida = makeOpponent('lichess', 'PawnStorm_Ida', demoGames());

  it('is the player of the page, not of the file that was uploaded last', () => {
    const met = [nils, rita];
    expect(opponentOf({ name: 'report', who: 'pgn', player: 'RookRita' }, met)).toBe(rita);
    expect(opponentOf({ name: 'report', who: 'pgn', player: 'Knight Nils' }, met)).toBe(nils);
    expect(opponentOf({ name: 'game', game: game('e4', { who: 'pgn', player: 'RookRita', timeClasses: null }) }, met)).toBe(rita);
    expect(opponentOf({ name: 'report', who: 'pgn', player: 'Someone Else' }, met)).toBeNull();
    expect(opponentOf({ name: 'report', who: 'lichess/pawnstorm_ida' }, met)).toBeNull();
  });

  it('is the file at hand for an address that somebody typed', () => {
    expect(opponentOf({ name: 'report', who: 'pgn' }, [ida, nils, rita])).toBe(nils);
  });

  it('opens from the time controls that its game was started with', () => {
    const shown = opponentOf({ name: 'game', game: game('e4', { timeClasses: ['blitz'] }) }, [ida]);
    expect(shown?.timeClasses).toEqual(['blitz']);
    // Not built again for every render.
    expect(opponentOf({ name: 'game', game: game('e4', { timeClasses: ['blitz'] }) }, [shown!])).toBe(shown);
    expect(opponentOf({ name: 'report', who: 'lichess/pawnstorm_ida' }, [withTimeClasses(ida, ['blitz'])])?.timeClasses).toEqual(['blitz']);
  });

  it('can have games that are days old in a game, but not in a report', () => {
    const old = { ...ida, old: true };
    expect(opponentOf({ name: 'game', game: game('e4', { timeClasses: null }) }, [old])).toBe(old);
    expect(opponentOf({ name: 'report', who: 'lichess/pawnstorm_ida' }, [old])).toBeNull();
    expect(opponentOf({ name: 'report', who: 'lichess/pawnstorm_ida' }, [old, ida])).toBe(ida);
  });
});

describe('a new game', () => {
  const settings = { you: 'b', elo: 1550, yourElo: 1500, useBook: true } as const;

  it('starts from the first move, or from the moves it is given', () => {
    expect(newGame(demoOpponent(), settings)).toEqual({ v: 1, who: 'demo', player: 'BishopBjörn', timeClasses: null, settings, startUcis: [], ucis: [], sources: [], books: [] });
    const rematch = newGame(demoOpponent(), settings, ['e2e4', 'c7c5']);
    expect(rematch).toMatchObject({ startUcis: ['e2e4', 'c7c5'], ucis: ['e2e4', 'c7c5'], sources: ['start', 'start'], books: [null, null] });
  });

  it('can be kept and found again before its first move', () => {
    vi.stubGlobal('sessionStorage', storage);
    keepGame(newGame(makeOpponent('chess.com', 'RookRita', []), settings));
    expect(keptGame('chess.com/rookrita')?.settings.you).toBe('b');
    dropGame();
    vi.unstubAllGlobals();
  });
});
