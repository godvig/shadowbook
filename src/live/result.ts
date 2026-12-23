// How the match ended. It is written here so that the hub shows it from the first paint, before the games have loaded.
import type { Finalist } from './types';

export interface MatchResult {
  winner: Finalist;
  score: Record<Finalist, number>;
}

export const RESULT: MatchResult = { winner: 'sindarov', score: { gukesh: 5.5, sindarov: 7.5 } };
