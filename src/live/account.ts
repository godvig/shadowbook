import type { Me } from './types';

// What the top bar shows for the Lichess account. Logging in is for the match hub (predictions and chat), so the
// login button is only offered there; a visitor who is already logged in sees their account menu on every tab.
export type AccountSlot = 'menu' | 'login' | 'none';

export function accountSlot(onMatch: boolean, loggedIn: boolean): AccountSlot {
  if (loggedIn) return 'menu';
  return onMatch ? 'login' : 'none';
}

/**
 * Whether to ask the match server who is logged in: only in the match hub, only with a login, and only once, unless it
 * did not answer. Each question also writes the time in the database.
 */
export const shouldAskWhoami = (token: string | null, onMatch: boolean, asked: boolean) => !!token && onMatch && !asked;

/** Who is logged in as far as this browser knows, from the name the server confirmed last time. A Lichess id is the name in lower case. */
export const rememberedMe = (token: string | null, name: string | null): Me | null =>
  token && name ? { id: name.toLowerCase(), username: name, admin: false } : null;

/** For a login the match server no longer accepts. Only the match hub has the login button. */
export const expiredText = (onMatch: boolean) => `Your Lichess login has expired. ${onMatch ? 'Log in again to chat.' : 'Log in again on the Match tab.'}`;

export interface AccountNotice {
  text: string;
  error: boolean;
  /** Offers to ask the match server again. */
  retry?: boolean;
}

/** For a login that could not be checked, because the server failed (5xx), did not answer (0) or refused in its own words. */
export const uncheckedNotice = (status: number, said: string): AccountNotice =>
  status === 0 || status >= 500
    ? { text: "Couldn't check your Lichess login. The match server didn't answer.", error: true, retry: true }
    : { text: said, error: true };
