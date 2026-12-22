// What the match hub reads from the database, over its REST API: the chat and the leaderboard. The games are in a file of
// the site's own (archive.ts). Row level security decides what the publishable key can see.
// The writes go through the Edge Function in actions.ts, which the top bar's account menu also uses.
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import type { Reaction } from './chat';
import type { Finalist, Message } from './types';

/** The rows of one table or view. The query is written as PostgREST wants it. */
async function rows<T>(query: string): Promise<T[]> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, { headers: { apikey: SUPABASE_KEY } });
  if (!res.ok) throw new Error(`The match database answered ${res.status}.`);
  return res.json();
}

/** The latest 300 messages, oldest first. */
export async function loadMessages(): Promise<Message[]> {
  return (await rows<Message>('messages?select=id,game_id,lichess_id,username,ply,body,created_at&order=created_at.desc&limit=300')).reverse();
}

export const loadReactions = () => rows<Reaction>('reactions?select=message_id,lichess_id,glyph&order=created_at.desc&limit=3000');

export async function loadMatchWinner(): Promise<Finalist | null> {
  const [info] = await rows<{ winner: Finalist | null }>('match_info?select=winner&id=eq.1');
  return info?.winner ?? null;
}

export interface Leader {
  username: string;
  points: number;
}
export const loadLeaderboard = () => rows<Leader>('leaderboard?select=*&limit=10');

export * from './actions';
