// The match hub's Edge Function: the only write path, and whoami. Kept apart from the reads in api.ts: the account menu
// in the top bar uses it on every tab.
import { API_URL, SUPABASE_KEY } from './config';
import { getToken } from './lichessAuth';
import { noAnswer, whoIsSilent } from './silence';
import type { Finalist, Me } from './types';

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
 * `writeInstead` is for what can also be asked for by mail, when the server is the one that fails.
 */
async function call<T>(action: string, payload: Record<string, unknown> = {}, lost = 'That may not have worked', writeInstead = false): Promise<T> {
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
  if (body?.error) throw new ServerError(status, body.error);
  // Without an answer, the server may be paused or down while the connection is fine.
  throw new ServerError(status, noAnswer(lost, status ? 'server' : await whoIsSilent(), writeInstead));
}

export const whoami = () => call<Me>('whoami', {}, "Couldn't check your Lichess login");
export const adminHide = (messageId: number) => call('admin_hide', { messageId });
export const adminBan = (lichessId: string) => call('admin_ban', { lichessId });
export const report = (messageId: number) => call('report', { messageId }, 'Your report may not have been sent');
export const myData = () => call<Record<string, unknown>>('my_data', {}, 'Your data was not downloaded', true);
export const deleteMe = () => call('delete_me', {}, 'Your account may not have been deleted', true);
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
