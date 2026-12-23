import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoGames, DEMO_USERNAME } from './demo';
import { demoOpponent, opponentFromPgn, withTimeClasses } from './opponent';
import { opponentName, readOpponent } from './readOpponent';
import { savePlayer } from './storage';

const pgn = (white: string, black: string) => `[Event "Club night"]\n[White "${white}"]\n[Black "${black}"]\n[Result "1-0"]\n\n1. e4 c5 2. Nf3 d6 1-0\n`;
const file = [pgn('RookRita', 'Knight Nils'), pgn('Bishop Bo', 'RookRita'), pgn('RookRita', 'Pawn Per')].join('\n');

describe('a bot from a PGN file', () => {
  it('is the player with the most games in it', () => {
    expect(opponentFromPgn(file)).toMatchObject({ site: 'pgn', username: 'RookRita' });
    expect(opponentFromPgn(file)?.book.games).toBe(3);
  });

  it('is the player asked for, when the file has that name', () => {
    expect(opponentFromPgn(file, 'knight nils')?.username).toBe('Knight Nils');
    expect(opponentFromPgn(file, ' Bishop Bo ')?.username).toBe('Bishop Bo');
  });

  it('is not an empty book for a name that is not in the file', () => {
    expect(opponentFromPgn(file, 'someone_else')?.username).toBe('RookRita');
  });

  it('is nothing for a file without games', () => {
    expect(opponentFromPgn('just some text')).toBeNull();
    expect(opponentFromPgn('')).toBeNull();
  });
});

describe('choosing time controls', () => {
  it('builds the book again only when the choice is another one', () => {
    const all = demoOpponent();
    const blitz = withTimeClasses(all, ['blitz']);
    expect(blitz.book.games).toBe(0);
    expect(withTimeClasses(blitz, ['blitz'])).toBe(blitz);
    expect(withTimeClasses(all, null)).toBe(all);
    expect(withTimeClasses(blitz, null).book.games).toBe(all.book.games);
  });
});

describe('reading the opponent an address names', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has the demo player at hand', async () => {
    expect((await readOpponent('demo')).username).toBe(DEMO_USERNAME);
    expect(opponentName('demo')).toBe(DEMO_USERNAME);
  });

  it('loads a finalist from this site, and says so', async () => {
    const asked: string[] = [];
    const said: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return Response.json({ meta: { name: 'Javokhir Sindarov', display: 'Sindarov', generatedAt: '2026-11-13' }, games: [] });
    });
    expect((await readOpponent('sindarov', { onProgress: (text) => said.push(text) })).preset?.id).toBe('sindarov');
    expect(asked).toContain('/presets/sindarov.json');
    expect(said).toEqual(['Loading Sindarov…']);
  });

  it('asks the site again for games that are hours old, but not for a game that goes on', async () => {
    await savePlayer({ site: 'lichess', username: 'pawnstorm_ida', fetchedAt: Date.now() - 7 * 3_600_000, games: demoGames() });
    const fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    vi.stubGlobal('fetch', fetch);
    expect(await readOpponent('lichess/PawnStorm_Ida', { maxAge: Infinity })).toMatchObject({ username: 'pawnstorm_ida', old: true });
    expect(fetch).not.toHaveBeenCalled();
    await expect(readOpponent('lichess/pawnstorm_ida')).rejects.toThrow('Could not reach Lichess.');
    await savePlayer({ site: 'lichess', username: 'pawnstorm_ida', fetchedAt: Date.now() - 5 * 3_600_000, games: demoGames() });
    expect(await readOpponent('lichess/pawnstorm_ida')).toMatchObject({ username: 'pawnstorm_ida', old: false });
    expect(opponentName('lichess/pawnstorm_ida')).toBe('pawnstorm_ida');
  });
});
