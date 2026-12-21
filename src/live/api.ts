// Reads from the match hub database (supabase-js). The writes go through the Edge Function in actions.ts, which the
// top bar's account menu also uses, so that the account menu does not need supabase-js.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import type { Reaction } from './chat';
import type { Finalist, LiveGame, Message, Pick, SyncSettings } from './types';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });

export async function loadGames(): Promise<LiveGame[]> {
  const { data, error } = await supabase.from('games').select('*').order('id');
  if (error) throw error;
  return data as LiveGame[];
}

export async function loadMessages(): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('id, game_id, lichess_id, username, ply, body, created_at')
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw error;
  return (data as Message[]).reverse();
}

export async function loadReactions(): Promise<Reaction[]> {
  const { data, error } = await supabase.from('reactions').select('message_id, lichess_id, glyph').order('created_at', { ascending: false }).limit(3000);
  if (error) return [];
  return data as Reaction[];
}

export async function loadMatchTally(): Promise<Partial<Record<Finalist, number>>> {
  const { data } = await supabase.from('match_tally').select('pick, votes');
  const out: Partial<Record<Finalist, number>> = {};
  for (const r of (data ?? []) as { pick: Finalist; votes: number }[]) out[r.pick] = r.votes;
  return out;
}

export async function loadMatchWinner(): Promise<Finalist | null> {
  const { data } = await supabase.from('match_info').select('winner').eq('id', 1).maybeSingle();
  return (data?.winner as Finalist | null) ?? null;
}

export async function loadTally(): Promise<Record<number, Partial<Record<Pick, number>>>> {
  const { data, error } = await supabase.from('prediction_tally').select('*');
  if (error) throw error;
  const out: Record<number, Partial<Record<Pick, number>>> = {};
  for (const r of data as { game_id: number; pick: Pick; votes: number }[]) (out[r.game_id] ??= {})[r.pick] = r.votes;
  return out;
}

export async function loadLeaderboard(): Promise<{ username: string; points: number; correct: number }[]> {
  const { data, error } = await supabase.from('leaderboard').select('*').limit(10);
  if (error) throw error;
  return data as { username: string; points: number; correct: number }[];
}

export async function loadSync(): Promise<SyncSettings | null> {
  const { data } = await supabase.from('sync_settings').select('broadcast_id, enabled, last_run, last_summary, last_error').eq('id', 1).maybeSingle();
  return (data as SyncSettings | null) ?? null;
}

export * from './actions';
