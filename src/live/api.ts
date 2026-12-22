// Reads from the match hub database, over its REST API. Row level security decides what the publishable key can see.
// The writes go through the Edge Function in actions.ts, which the top bar's account menu also uses.
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import type { Reaction } from './chat';
import type { Finalist, LiveGame, Message, Pick, SyncSettings } from './types';

type Votes<K extends string> = Partial<Record<K, number>>;

/** The rows of one table or view. The query is written as PostgREST wants it. */
async function rows<T>(query: string): Promise<T[]> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, { headers: { apikey: SUPABASE_KEY } });
  if (!res.ok) throw new Error(`The match database answered ${res.status}.`);
  return res.json();
}

export const loadGames = () => rows<LiveGame>('games?select=*&order=id');

/** The latest 300 messages, oldest first. */
export async function loadMessages(): Promise<Message[]> {
  return (await rows<Message>('messages?select=id,game_id,lichess_id,username,ply,body,created_at&order=created_at.desc&limit=300')).reverse();
}

export const loadReactions = () => rows<Reaction>('reactions?select=message_id,lichess_id,glyph&order=created_at.desc&limit=3000');

export async function loadMatchTally(): Promise<Votes<Finalist>> {
  const out: Votes<Finalist> = {};
  for (const r of await rows<{ pick: Finalist; votes: number }>('match_tally?select=pick,votes')) out[r.pick] = r.votes;
  return out;
}

export async function loadMatchWinner(): Promise<Finalist | null> {
  const [info] = await rows<{ winner: Finalist | null }>('match_info?select=winner&id=eq.1');
  return info?.winner ?? null;
}

export async function loadTally(): Promise<Record<number, Votes<Pick>>> {
  const out: Record<number, Votes<Pick>> = {};
  for (const r of await rows<{ game_id: number; pick: Pick; votes: number }>('prediction_tally?select=*')) (out[r.game_id] ??= {})[r.pick] = r.votes;
  return out;
}

export const loadLeaderboard = () => rows<{ username: string; points: number; correct: number }>('leaderboard?select=*&limit=10');

export async function loadSync(): Promise<SyncSettings | null> {
  const [settings] = await rows<SyncSettings>('sync_settings?select=broadcast_id,enabled,last_run,last_summary,last_error&id=eq.1');
  return settings ?? null;
}

export * from './actions';
