// What the top bar shows for the Lichess account. Logging in is for the match hub (predictions and chat), so the
// login button is only offered there; a visitor who is already logged in sees their account menu on every tab.
export type AccountSlot = 'menu' | 'login' | 'none';

export function accountSlot(onMatch: boolean, loggedIn: boolean): AccountSlot {
  if (loggedIn) return 'menu';
  return onMatch ? 'login' : 'none';
}

/** Whether to ask the Edge Function who is logged in: only with a saved Lichess token, so visitors who never logged in cost no request. */
export const shouldAskWhoami = (token: string | null) => !!token;
