import type { Me } from './types';

/**
 * Whether to ask the match server who is logged in: only in the match hub, only with a login, and only once, unless it
 * did not answer. Each question also writes the time in the database.
 */
export const shouldAskWhoami = (token: string | null, onMatch: boolean, asked: boolean) => !!token && onMatch && !asked;

/** Who is logged in as far as this browser knows, from the name the server confirmed last time. A Lichess id is the name in lower case. */
export const rememberedMe = (token: string | null, name: string | null): Me | null =>
  token && name ? { id: name.toLowerCase(), username: name, admin: false } : null;

/** For a login the match server no longer accepts. Only the match hub has the login button, and not its review pages. */
export const EXPIRED = 'Your Lichess login has expired. Log in again at the bottom of the match hub.';

export interface AccountNotice {
  text: string;
  error: boolean;
  /** Offers to ask the match server again. */
  retry?: boolean;
}

/** After a login: what it was for is in a menu at the other end of the page. */
export const loggedInNotice = (username: string): AccountNotice => ({
  text: `You are logged in as ${username}. Download or delete your data in the menu with your name, at the top right.`,
  error: false,
});

/** For a login that could not be checked. Asking again helps when the server failed (5xx) or did not answer (0), but not when it refused. */
export const uncheckedNotice = (status: number, said: string): AccountNotice => ({
  text: said,
  error: true,
  ...((status === 0 || status >= 500) && { retry: true }),
});
