import { describe, expect, it } from 'vitest';
import { callLabel, calledTheMatch, canStillChange, championOf, keepUnchanged, loadState, communityCall, countdown, stepKey, fmtScore, isOpen, matchScore, moveLabel, nextGame, percentages, pointsFor, positionAt, sanMoves, winnerOf } from './match';
import { base64url, challengeFor } from './lichessAuth';
import type { LiveGame } from './types';

const g = (over: Partial<LiveGame>): LiveGame => ({
  id: 1, label: 'Game 1', white: 'gukesh', black: 'sindarov', starts_at: null, status: 'scheduled', result: null, opening: null, pgn: '', ...over,
});

describe('match logic', () => {
  it('maps results to players, not colours', () => {
    expect(winnerOf(g({ result: '1-0' }))).toBe('gukesh');
    expect(winnerOf(g({ result: '1-0', white: 'sindarov', black: 'gukesh' }))).toBe('sindarov');
    expect(winnerOf(g({ result: '1/2-1/2' }))).toBe('draw');
    expect(winnerOf(g({}))).toBeNull();
  });

  it('scores the match with half points', () => {
    const s = matchScore([g({ status: 'finished', result: '1/2-1/2' }), g({ status: 'finished', result: '0-1' }), g({ status: 'live', result: '1-0' })]);
    expect(s).toEqual({ gukesh: 0.5, sindarov: 1.5 });
    expect(fmtScore(1.5)).toBe('1½');
    expect(fmtScore(0.5)).toBe('½');
    expect(fmtScore(2)).toBe('2');
  });

  it('locks predictions at start time or when live', () => {
    const now = Date.parse('2026-11-24T12:00:00Z');
    expect(isOpen(g({}), now)).toBe(true);
    expect(isOpen(g({ starts_at: '2026-11-24T13:00:00Z' }), now)).toBe(true);
    expect(isOpen(g({ starts_at: '2026-11-24T11:00:00Z' }), now)).toBe(false);
    expect(isOpen(g({ status: 'live' }), now)).toBe(false);
    expect(nextGame([g({ id: 1, status: 'finished' }), g({ id: 2 })], now)?.id).toBe(2);
  });

  it('rewards upsets', () => {
    expect(pointsFor('draw', 'draw', 0.6)).toBe(1);
    expect(pointsFor('sindarov', 'sindarov', 0.2)).toBe(2);
    expect(pointsFor('gukesh', 'draw', 0.2)).toBe(0);
    expect(percentages({ gukesh: 1, draw: 2, sindarov: 1 })).toEqual({ gukesh: 25, draw: 50, sindarov: 25 });
    expect(percentages({})).toEqual({ gukesh: 0, draw: 0, sindarov: 0 });
  });

  it('labels moves and rebuilds positions from a PGN', () => {
    const sans = sanMoves('[Event "Test"]\n\n1. d4 Nf6 2. c4 e6 {a comment} 3. Nf3 *');
    expect(sans).toEqual(['d4', 'Nf6', 'c4', 'e6', 'Nf3']);
    expect(moveLabel(sans, 0)).toBe('start');
    expect(moveLabel(sans, 3)).toBe('2.c4');
    expect(moveLabel(sans, 4)).toBe('2...e6');
    expect(positionAt(sans, 2).lastMove).toBe('g8f6');
    expect(sanMoves('not a pgn at all 1. Kxe9')).toEqual([]);
  });

  it('formats countdowns', () => {
    expect(countdown(0)).toBe('00:00:00');
    expect(countdown((2 * 3600 + 14 * 60 + 9) * 1000)).toBe('02:14:09');
    expect(countdown(90_000_000)).toBe('1d 01:00:00');
  });
});

describe('PKCE', () => {
  it('derives the S256 challenge from the verifier', async () => {
    const { createHash } = await import('node:crypto');
    const verifier = 'shadowbook-test-verifier-0123456789-abcdefghij';
    const expected = createHash('sha256').update(verifier).digest('base64url');
    expect(await challengeFor(verifier)).toBe(expected);
    expect(base64url(new Uint8Array([251, 255]))).toBe('-_8');
  });
});

describe('community call', () => {
  it('shows nothing without calls', () => {
    expect(communityCall({})).toEqual({ kind: 'none' });
  });

  it('shows only the count for a single call', () => {
    expect(communityCall({ gukesh: 1 })).toEqual({ kind: 'few', calls: 1 });
    expect(callLabel(communityCall({ draw: 1 }))).toBe('1 call');
  });

  it('shows the shares and the leader from two calls, always with the number of calls', () => {
    expect(communityCall({ draw: 2 })).toEqual({ kind: 'bar', calls: 2, pct: { gukesh: 0, draw: 100, sindarov: 0 }, lead: 'draw' });
    expect(callLabel(communityCall({ draw: 2 }))).toBe('Draw · 2 calls');
    expect(communityCall({ gukesh: 3, draw: 1, sindarov: 1 })).toEqual({ kind: 'bar', calls: 5, pct: { gukesh: 60, draw: 20, sindarov: 20 }, lead: 'gukesh' });
    expect(callLabel(communityCall({ gukesh: 3, draw: 1, sindarov: 1 }))).toBe('Gukesh · 5 calls');
    expect(callLabel(communityCall({}))).toBe('–');
  });

  it('calls a tie for the lead a split', () => {
    expect(communityCall({ gukesh: 1, sindarov: 1 })).toMatchObject({ kind: 'bar', lead: 'split' });
    expect(callLabel(communityCall({ gukesh: 2, sindarov: 2 }))).toBe('Split · 4 calls');
    expect(communityCall({ gukesh: 2, draw: 1, sindarov: 2 })).toMatchObject({ kind: 'bar', lead: 'split' });
    expect(communityCall({ draw: 3, sindarov: 3 })).toMatchObject({ kind: 'bar', lead: 'split' });
    expect(communityCall({ gukesh: 2, draw: 2, sindarov: 2 })).toMatchObject({ kind: 'bar', lead: 'split' });
  });

  it('is not a split when only the trailing calls tie', () => {
    expect(communityCall({ gukesh: 1, draw: 3, sindarov: 1 })).toMatchObject({ lead: 'draw' });
  });

  it('compares counts, not rounded percentages', () => {
    // 68–67–66 rounds to 34–33–33: the lead is one call, and the counts decide it.
    expect(communityCall({ gukesh: 67, draw: 67, sindarov: 66 })).toMatchObject({ lead: 'split' });
    expect(communityCall({ gukesh: 68, draw: 67, sindarov: 66 })).toMatchObject({ lead: 'gukesh' });
  });
});

describe('board keys', () => {
  it('steps and jumps within the game, and ignores other keys', () => {
    expect(stepKey('ArrowLeft', 3, 10)).toBe(2);
    expect(stepKey('ArrowLeft', 0, 10)).toBe(0);
    expect(stepKey('ArrowRight', 9, 10)).toBe(10);
    expect(stepKey('ArrowRight', 10, 10)).toBe(10);
    expect(stepKey('Home', 7, 10)).toBe(0);
    expect(stepKey('End', 2, 10)).toBe(10);
    expect(stepKey('ArrowUp', 2, 10)).toBeUndefined();
    expect(stepKey(' ', 2, 10)).toBeUndefined();
  });
});

describe('sanMoves with broadcast comments', () => {
  const head = '[Event "FIDE World Championship 2026"]\n[White "Gukesh D"]\n[Black "Sindarov, Javokhir"]\n[Result "1/2-1/2"]\n\n';

  it('reads a game where an operator note follows a clock comment', () => {
    const pgn = `${head}1. e4 { [%clk 1:59:58] } e5 { [%clk 1:59:51] } 2. Nf3 { [%clk 1:59:40] } { Draw offered } Nc6 { [%clk 1:58:02] }\n{ Game drawn\nby agreement } 1/2-1/2`;
    expect(sanMoves(pgn)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('keeps reading ordinary games the same way', () => {
    expect(sanMoves(`${head}1. d4 { [%clk 2:00:00] } Nf6 2. c4 1/2-1/2`)).toEqual(['d4', 'Nf6', 'c4']);
  });
});

describe('championOf', () => {
  it('is nobody until someone has 7½ points', () => {
    expect(championOf({ gukesh: 6.5, sindarov: 7 }, null)).toBeNull();
    expect(championOf({ gukesh: 7, sindarov: 7 }, null)).toBeNull();
  });
  it('is whoever passes 7 points', () => {
    expect(championOf({ gukesh: 5.5, sindarov: 7.5 }, null)).toBe('sindarov');
    expect(championOf({ gukesh: 8, sindarov: 6 }, null)).toBe('gukesh');
  });
  it('follows the result the admin set, as after a tiebreak', () => {
    expect(championOf({ gukesh: 7, sindarov: 7 }, 'gukesh')).toBe('gukesh');
  });
});

describe('your pick for the match', () => {
  it('names the points only once the database has the winner, which is when the leaderboard counts them', () => {
    expect(calledTheMatch('sindarov', 'sindarov', 'sindarov')).toBe('you called it · +3 points');
    expect(calledTheMatch('sindarov', 'sindarov', null)).toBe('you called it');
  });

  it('says so when it was wrong, and nothing without a pick', () => {
    expect(calledTheMatch('gukesh', 'sindarov', 'sindarov')).toBe('not this time');
    expect(calledTheMatch(null, 'sindarov', 'sindarov')).toBe('');
  });
});

describe('what can still change by itself', () => {
  const at = (...status: LiveGame['status'][]) => status.map((s, i) => ({ id: i + 1, status: s }) as LiveGame);

  it('is a game being played, or one that waits to be', () => {
    expect(canStillChange(at('finished', 'live'), null)).toBe(true);
    expect(canStillChange(at('finished', 'scheduled'), null)).toBe(true);
  });

  it('is nothing between the last game and a result, and nothing before the games are here', () => {
    expect(canStillChange(at('finished', 'finished'), null)).toBe(false);
    expect(canStillChange([], null)).toBe(false);
  });

  it('is nothing once the match is decided, even with a game that was never played', () => {
    expect(canStillChange(at('finished', 'scheduled'), 'sindarov')).toBe(false);
  });
});

describe('load state', () => {
  it('waits, then shows the data or says it failed', () => {
    expect(loadState(false, false)).toBe('loading');
    expect(loadState(false, true)).toBe('loading');
    expect(loadState(true, false)).toBe('ready');
    expect(loadState(true, true)).toBe('failed');
  });
});

describe('the games read again', () => {
  it('keeps the object of a game that has not changed, so that a half-filled form for it stays', () => {
    const before = [g({ id: 1 }), g({ id: 2 })];
    const after = keepUnchanged(before, [g({ id: 1 }), g({ id: 2, opening: 'Ruy Lopez' }), g({ id: 3 })]);
    expect(after[0]).toBe(before[0]);
    expect(after.slice(1)).toEqual([g({ id: 2, opening: 'Ruy Lopez' }), g({ id: 3 })]);
  });
});
