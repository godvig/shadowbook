// The match as it was played, in a file of the site's own: public/match/wcc2026.json. The match hub and its static pages
// can be read without the match server. scripts/build-match-archive.mjs writes it.
import type { Finalist, LiveGame, Pick } from './types';

type Votes<K extends string> = Partial<Record<K, number>>;

export interface MatchArchive {
  games: LiveGame[];
  /** How many people called each result, by game. */
  votes: Record<number, Votes<Pick>>;
  /** How many people picked each player before game 1. */
  matchVotes: Votes<Finalist>;
}

let here: MatchArchive | null = null;

/** The archive when this tab has read it. A page you come back to has it at once, so the browser finds the place you left. */
export const archiveHere = () => here;

export async function loadArchive(): Promise<MatchArchive> {
  if (here) return here;
  const res = await fetch(`${import.meta.env.BASE_URL}match/wcc2026.json`, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`The match file answered ${res.status}.`);
  return (here = (await res.json()) as MatchArchive);
}

/**
 * The archive from the database's rows. Each field is named here, so that nothing about the people who took part ends up
 * in the file: deleting an account removes them from the server, but git history would keep them.
 */
export function toArchive(
  games: LiveGame[],
  tally: { game_id: number; pick: Pick; votes: number }[],
  matchTally: { pick: Finalist; votes: number }[],
): MatchArchive {
  const played = games.filter((g) => g.status === 'finished');
  const votes: MatchArchive['votes'] = {};
  for (const t of tally) if (played.some((g) => g.id === t.game_id)) (votes[t.game_id] ??= {})[t.pick] = t.votes;
  return {
    games: played.map(({ id, label, white, black, starts_at, status, result, opening, pgn }) => ({
      id,
      label,
      white,
      black,
      starts_at,
      status,
      result,
      opening,
      // The moves with their clocks and evaluations, without the header lines.
      pgn: pgn.replace(/^\[.*\]\s*$/gm, '').trim(),
    })),
    votes,
    matchVotes: Object.fromEntries(matchTally.map((t) => [t.pick, t.votes])),
  };
}
