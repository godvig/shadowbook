// The match hub's Edge Function: the only write path, and whoami. Plain fetch, without supabase-js, so the account
// menu in the top bar can use it on every tab without loading the database client.
import { API_URL, SUPABASE_KEY } from './config';
import { getToken } from './lichessAuth';
import type { Finalist, LiveGame, Me, Pick } from './types';

async function call<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const token = getToken();
  if (!token) throw new Error('Log in with Lichess first.');
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, 'x-lichess-token': token },
    body: JSON.stringify({ action, ...payload }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status}).`);
  return body as T;
}

export const whoami = () => call<Me>('whoami');
export const predict = (gameId: number, pick: Pick) => call('predict', { gameId, pick });
export const post = (gameId: number | null, ply: number, body: string) => call('post', { gameId, ply, body });
export const adminGame = (gameId: number, patch: Partial<LiveGame>) => call('admin_game', { gameId, patch });
export const adminHide = (messageId: number) => call('admin_hide', { messageId });
export const adminBan = (lichessId: string) => call('admin_ban', { lichessId });
export const adminSyncSettings = (patch: { broadcast?: string; enabled?: boolean }) => call('admin_sync_settings', patch);
export const adminSyncNow = () => call<{ summary: string }>('admin_sync_now');
export const react = (messageId: number, glyph: string) => call<{ on: boolean }>('react', { messageId, glyph });
export const predictMatch = (pick: Finalist) => call('predict_match', { pick });
export const report = (messageId: number) => call('report', { messageId });
export const myData = () => call<Record<string, unknown>>('my_data');
export const deleteMe = () => call('delete_me');
export interface ReportedMessage {
  id: number;
  username: string;
  lichess_id: string;
  body: string;
  hidden: boolean;
  game_id: number | null;
  reports: { by: string; reason: string | null }[];
}
export const adminReports = () => call<{ messages: ReportedMessage[] }>('admin_reports');
export const adminDismiss = (messageId: number) => call('admin_dismiss', { messageId });
export const adminMatchWinner = (winner: Finalist | null) => call('admin_match_winner', { winner });
