import { useCallback, useEffect, useState } from 'react';
import { deleteMe, whoami } from './actions';
import { shouldAskWhoami } from './account';
import { completeLogin, getToken, isOAuthReturn, logout } from './lichessAuth';
import type { Me } from './types';

export interface AccountNotice {
  text: string;
  error: boolean;
}

export interface Account {
  me: Me | null;
  /** Asks the Edge Function again, after a prediction or anything else that changes the profile. */
  refresh: () => Promise<void>;
  logOut: () => Promise<void>;
  /** Deletes the account on the server, then logs out. */
  deleteAccount: () => Promise<void>;
  /** Counts deletions, so the match hub can reload its leaderboard and tallies. */
  deletions: number;
  /** The last login or account message, shown by the app above the page. */
  notice: AccountNotice | null;
  say: (notice: AccountNotice | null) => void;
}

/** The Lichess account, held by the app so the top bar can show it on every tab. One whoami per page view, with a token only. */
export function useAccount(): Account {
  const [me, setMe] = useState<Me | null>(null);
  const [notice, say] = useState<AccountNotice | null>(null);
  const [deletions, setDeletions] = useState(0);

  const refresh = useCallback(async () => {
    if (!shouldAskWhoami(getToken())) return setMe(null);
    try {
      setMe(await whoami());
    } catch (e) {
      say({ text: (e as Error).message, error: true });
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (isOAuthReturn()) {
        try {
          await completeLogin();
        } catch (e) {
          say({ text: (e as Error).message, error: true });
        }
      }
      refresh();
    })();
  }, [refresh]);

  const logOut = useCallback(async () => {
    await logout();
    setMe(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    await deleteMe();
    await logout();
    setMe(null);
    setDeletions((n) => n + 1);
    say({ text: 'Your account and everything in it has been deleted.', error: false });
  }, []);

  return { me, refresh, logOut, deleteAccount, deletions, notice, say };
}
