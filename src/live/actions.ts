// The match hub's Edge Function: the only write path, and whoami. Kept apart from the reads in api.ts: the account menu
// in the top bar uses it on every tab.
import { API_URL, SUPABASE_KEY } from './config';
import { getToken } from './lichessAuth';
import type { Finalist, LiveGame, Me, Pick } from './types';

/** A call that failed, with the server's status code, or 0 when no answer came. */
export class ServerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * `lost` is what may not have happened, for when the server gives no words of its own: it can have done it all the same.
 * `next` is what to do then.
 */
async function call<T>(action: string, payload: Record<string, unknown> = {}, lost = 'That may not have worked', next?: string): Promise<T> {
  const token = getToken();
  if (!token) throw new ServerError(401, 'Log in with Lichess first.');
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, 'x-lichess-token': token },
    body: JSON.stringify({ action, ...payload }),
  }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (res?.ok && body) return body as T;
  // An answer that broke off on its way counts as none.
  const status = res && !res.ok ? res.status : 0;
  throw new ServerError(status, body?.error ?? `${lost}. The match server didn't answer. ${next ?? (status ? 'Try again in a while.' : 'Check your connection and try again.')}`);
}

/** A message sent again shows twice, and a reaction sent again is taken back. */
const LOOK_FIRST = 'Look in the chat before you try again.';

export const whoami = () => call<Me>('whoami');
export const predict = (gameId: number, pick: Pick) => call('predict', { gameId, pick });
export const post = (gameId: number | null, ply: number, body: string) => call('post', { gameId, ply, body }, 'Your message may not have been sent', LOOK_FIRST);
export const adminGame = (gameId: number, patch: Partial<LiveGame>) => call('admin_game', { gameId, patch });
export const adminHide = (messageId: number) => call('admin_hide', { messageId });
export const adminBan = (lichessId: string) => call('admin_ban', { lichessId });
export const adminSyncSettings = (patch: { broadcast?: string; enabled?: boolean }) => call('admin_sync_settings', patch);
export const adminSyncNow = () => call<{ summary: string }>('admin_sync_now');
export const react = (messageId: number, glyph: string) => call<{ on: boolean }>('react', { messageId, glyph }, 'Your reaction may not have been saved', LOOK_FIRST);
export const predictMatch = (pick: Finalist) => call('predict_match', { pick });
export const report = (messageId: number) => call('report', { messageId }, 'Your report may not have been sent');
export const myData = () => call<Record<string, unknown>>('my_data', {}, 'Your data was not downloaded');
export const deleteMe = () => call('delete_me', {}, 'Your account may not have been deleted');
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
