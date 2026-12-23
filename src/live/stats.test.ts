import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { matchStats } from './stats';
import type { LiveGame } from './types';

const g = (id: number, opening: string, pgn: string): LiveGame => ({ id, label: `Game ${id}`, white: 'gukesh', black: 'sindarov', starts_at: null, status: 'finished', result: '1/2-1/2', opening, pgn });

describe('match stats', () => {
  const games = [
    g(1, "Queen's Pawn Game: London System", '1. d4 d5'),
    g(2, 'Ruy Lopez: Berlin Defense', '1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 1/2-1/2'),
    g(3, 'Ruy Lopez: Exchange Variation', '1. e4 e5 2. Nf3'),
    g(4, 'Modern Defense', '1. e4 g6'),
  ];

  it('counts the openings without their variations, the most played first', () => {
    expect(matchStats(games).openings).toEqual([
      { name: 'Ruy Lopez', count: 2 },
      { name: 'Modern Defense', count: 1 },
      { name: "Queen's Pawn Game", count: 1 },
    ]);
  });

  it('counts the first moves', () => {
    expect(matchStats(games).firstMoves).toEqual([{ name: '1.e4', count: 3 }, { name: '1.d4', count: 1 }]);
  });

  it('gives the average length in moves, and the shortest and the longest game', () => {
    expect(matchStats(games)).toMatchObject({ average: 2, shortest: { id: 1, moves: 1 }, longest: { id: 2, moves: 3 } });
  });

  it('counts the moves of a broadcast from its text, without playing the games through', () => {
    const replay = vi.spyOn(Chess.prototype, 'loadPgn');
    const pgn = '1. d4 { [%clk 1:59:55] } 1... Nf6 { [%clk 1:59:50] } 2. c4 $14 (2. Nf3 d5) 2... e6 { [%clk 1:58:02] } { A pause. } 3. g3 1/2-1/2';
    expect(matchStats([g(1, 'Catalan Opening', pgn)])).toMatchObject({ average: 3, firstMoves: [{ name: '1.d4', count: 1 }] });
    expect(replay).not.toHaveBeenCalled();
    replay.mockRestore();
  });
});
