import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pgnSans } from '../lib/pgn';
import { toArchive, type MatchArchive } from './archive';
import { sanMoves, winnerOf } from './match';
import type { Finalist, LiveGame } from './types';

const pgn = '[White "Sindarov, Javokhir"]\n[Result "1-0"]\n\n1. e4 { [%eval 0.18] [%clk 1:59:50] } 1... e5 { [%clk 1:59:52] } 1-0';
const row = (id: number, over: Partial<LiveGame> = {}): LiveGame => ({
  id,
  label: `Game ${id}`,
  white: 'sindarov',
  black: 'gukesh',
  starts_at: '2026-11-24T14:00:00+00:00',
  status: 'finished',
  result: '1-0',
  opening: "King's Pawn Game",
  pgn,
  ...over,
});

describe('the match archive', () => {
  it('keeps the games that were played, with the moves as they were broadcast', () => {
    const { games } = toArchive([row(1), row(2, { status: 'scheduled', white: null, black: null, result: null, opening: null, pgn: '' })], [], []);
    expect(games).toEqual([{ ...row(1), pgn: '1. e4 { [%eval 0.18] [%clk 1:59:50] } 1... e5 { [%clk 1:59:52] } 1-0' }]);
  });

  it('adds up how many people called each result, for the games that were played', () => {
    const votes = [
      { game_id: 1, pick: 'draw' as const, votes: 4 },
      { game_id: 1, pick: 'gukesh' as const, votes: 2 },
      { game_id: 2, pick: 'draw' as const, votes: 1 },
    ];
    const archive = toArchive([row(1), row(2, { status: 'scheduled' })], votes, [{ pick: 'sindarov', votes: 5 }]);
    expect(archive.votes).toEqual({ 1: { draw: 4, gukesh: 2 } });
    expect(archive.matchVotes).toEqual({ sindarov: 5 });
  });

  // Deleting an account removes these from the server, and git history would keep them.
  it('carries nothing about the people who took part, whatever the server sends', () => {
    const extra = { lichess_id: 'rookrita', username: 'RookRita', body: 'Well played!', updated_at: '2026-12-10' };
    const archive = toArchive([{ ...row(1), ...extra }], [{ game_id: 1, pick: 'draw', votes: 1, ...extra }], [{ pick: 'gukesh', votes: 1, ...extra }]);
    expect(JSON.stringify(archive)).not.toMatch(/rookrita|well played|updated_at/i);
  });
});

describe('the committed archive', () => {
  const root = resolve(import.meta.dirname, '../..');
  const file = JSON.parse(readFileSync(resolve(root, 'public/match/wcc2026.json'), 'utf8')) as MatchArchive;

  it('has the 13 games, and they give 7½–5½', () => {
    const points = (who: Finalist) => file.games.reduce((sum, g) => sum + (g.result === '1/2-1/2' ? 0.5 : winnerOf(g) === who ? 1 : 0), 0);
    expect(file.games.map((g) => g.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect([points('sindarov'), points('gukesh')]).toEqual([7.5, 5.5]);
  });

  it('has every move, an opening and a prepared evaluation of each game', () => {
    for (const g of file.games) {
      expect(sanMoves(g.pgn)).toHaveLength(pgnSans(g.pgn).length);
      // The shortest, game 2, was 20 moves.
      expect(pgnSans(g.pgn).length).toBeGreaterThanOrEqual(40);
      expect(g.opening).toBeTruthy();
      expect(existsSync(resolve(root, `public/evals/game-${g.id}.json`))).toBe(true);
    }
  });

  it('is what the script writes from those rows, and nothing else', () => {
    const tally = Object.entries(file.votes).flatMap(([id, votes]) => Object.entries(votes).map(([pick, n]) => ({ game_id: Number(id), pick: pick as 'draw', votes: n })));
    const match = Object.entries(file.matchVotes).map(([pick, votes]) => ({ pick: pick as 'gukesh', votes }));
    expect(file).toEqual(toArchive(file.games, tally, match));
  });
});

describe('reading the file', () => {
  const file = { games: [], votes: {}, matchVotes: {} };
  /** The module as a newly opened tab has it. */
  const newTab = () => {
    vi.resetModules();
    return import('./archive');
  };
  afterEach(() => vi.unstubAllGlobals());

  it('asks this site, not the match server, and only once in a tab', async () => {
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => Response.json(file));
    vi.stubGlobal('fetch', fetch);
    const { archiveHere, loadArchive } = await newTab();
    expect(archiveHere()).toBeNull();
    expect(await loadArchive()).toEqual(file);
    expect(await loadArchive()).toEqual(file);
    expect(archiveHere()).toEqual(file);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/match/wcc2026.json']);
    expect(fetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal); // Gives up in the end, so that "Try again" can show.
  });

  it('fails when the file is not there or breaks off, and can be tried again', async () => {
    let answer = () => new Response('<!doctype html>', { status: 404 });
    vi.stubGlobal('fetch', async () => answer());
    const { loadArchive } = await newTab();
    await expect(loadArchive()).rejects.toThrow('404');
    answer = () => new Response('{"games":[');
    await expect(loadArchive()).rejects.toThrow();
    answer = () => Response.json(file);
    expect(await loadArchive()).toEqual(file);
  });
});
