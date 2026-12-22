// How the match ended. It is written here so that the hub shows it from the first paint, instead of when the database
// has answered. Null while a match is being played.
import type { Finalist } from './types';

export interface MatchResult {
  winner: Finalist;
  score: Record<Finalist, number>;
  /** The day the match was decided. */
  decided: string;
}

export const RESULT: MatchResult | null = { winner: 'sindarov', score: { gukesh: 5.5, sindarov: 7.5 }, decided: '2026-12-10' };
