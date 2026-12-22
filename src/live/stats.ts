// The openings and the length of the games, for the hub.
import { pgnSans } from '../lib/pgn';
import type { LiveGame } from './types';

export interface Count {
  name: string;
  count: number;
}
export interface GameLength {
  id: number;
  moves: number;
}
export interface MatchStats {
  /** By name without the variation, the most played first. */
  openings: Count[];
  firstMoves: Count[];
  /** Moves, rounded. */
  average: number;
  shortest: GameLength;
  longest: GameLength;
}

function countBy(names: string[]): Count[] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** `games` are the games that were played, at least one. */
export function matchStats(games: LiveGame[]): MatchStats {
  const sans = games.map((g) => pgnSans(g.pgn));
  const byLength = games.map((g, i) => ({ id: g.id, moves: Math.ceil(sans[i].length / 2) })).sort((a, b) => a.moves - b.moves);
  return {
    openings: countBy(games.map((g) => (g.opening ?? 'Unknown').split(':')[0])),
    firstMoves: countBy(sans.map((moves) => `1.${moves[0]}`)),
    average: Math.round(byLength.reduce((sum, g) => sum + g.moves, 0) / games.length),
    shortest: byLength[0],
    longest: byLength[byLength.length - 1],
  };
}
