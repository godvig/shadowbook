import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { matchStats } from './stats';
import type { LiveGame } from './types';

const g = (id: number, over: Partial<LiveGame>): LiveGame => ({ id, label: `Game ${id}`, white: 'gukesh', black: 'sindarov', starts_at: null, status: 'finished', result: null, opening: null, pgn: '', ...over });

describe('match stats', () => {
  const games = [
    g(1, { result: '1/2-1/2', opening: 'Catalan', pgn: '1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2' }),
    g(2, { white: 'sindarov', black: 'gukesh', result: '1-0', opening: 'Berlin Defence', pgn: '1. e4 e5' }),
    g(3, { result: '0-1', opening: 'Catalan', pgn: '1. d4 d5' }),
    g(4, { status: 'scheduled' }),
  ];
  const tally = { 1: { draw: 6, gukesh: 3, sindarov: 1 }, 2: { gukesh: 5, draw: 3, sindarov: 2 }, 3: { gukesh: 2, draw: 2 } };

  it('summarises results, the crowd and the openings', () => {
    const s = matchStats(games, tally);
    expect(s.played).toBe(3);
    expect(s.results).toEqual({ gukesh: 0, draw: 1, sindarov: 2 });
    expect(s.unclearCalls).toBe(1); // game 3 is a tie at the top
    expect(s.crowdRight).toBe(1);
    expect(s.firstMoves).toEqual([{ move: '1.d4', count: 2 }, { move: '1.e4', count: 1 }]);
    expect(s.openings[0]).toEqual({ name: 'Catalan', count: 2 });
    expect(s.avgMoves).toBe(2);
    expect(s.me).toBeNull();
  });

  it('counts the moves of a broadcast from its text, without playing the games through', () => {
    const replay = vi.spyOn(Chess.prototype, 'loadPgn');
    const pgn = '[Event "Match"]\n[Opening "Catalan"]\n\n1. d4 { [%clk 1:59:55] } 1... Nf6 { [%clk 1:59:50] } 2. c4 $14 (2. Nf3 d5) 2... e6 { [%clk 1:58:02] } { A pause. } 3. g3 1/2-1/2';
    const [stat] = matchStats([g(1, { result: '1/2-1/2', pgn })], {}).games;
    expect(stat).toMatchObject({ moves: 3, firstMove: '1.d4' });
    expect(replay).not.toHaveBeenCalled();
    replay.mockRestore();
  });

  it('scores my record', () => {
    const s = matchStats(games, tally, [
      { game_id: 1, pick: 'draw' },
      { game_id: 2, pick: 'sindarov' },
      { game_id: 3, pick: 'gukesh' },
    ]);
    expect(s.me).toEqual({ calls: 3, correct: 2, points: 3 });
  });

  describe('"Crowd was right" counts every finished game', () => {
    const three = [g(1, { result: '1/2-1/2' }), g(2, { result: '1-0' }), g(3, { result: '0-1' })];

    it('leaves a game with a single call out as "no clear call"', () => {
      const s = matchStats(three, { 1: { draw: 2 }, 2: { gukesh: 1 }, 3: { sindarov: 4, draw: 2 } });
      expect(s.played).toBe(3);
      expect(s.crowdRight).toBe(2);
      expect(s.unclearCalls).toBe(1);
      expect(s.games[1]).toMatchObject({ crowd: null, unclear: 'few', crowdRight: false });
    });

    it('treats a tie at the top as no clear call, even with many calls', () => {
      const s = matchStats(three, { 1: { draw: 1, gukesh: 1 }, 2: { gukesh: 2 }, 3: {} });
      expect(s.crowdRight).toBe(1);
      expect(s.unclearCalls).toBe(2);
      expect(s.games.map((x) => x.unclear)).toEqual(['tie', null, 'none']);
    });

    it('has nothing to leave out when every game had a clear call', () => {
      const s = matchStats(three, { 1: { draw: 7, gukesh: 2 }, 2: { gukesh: 9, sindarov: 3 }, 3: { gukesh: 5, sindarov: 1 } });
      expect(s.crowdRight).toBe(2);
      expect(s.unclearCalls).toBe(0);
      expect(s.games[2]).toMatchObject({ crowd: 'gukesh', crowdRight: false });
    });
  });
});
