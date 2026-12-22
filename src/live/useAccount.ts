import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteMe, whoami, type ServerError } from './actions';
import { EXPIRED, loggedInNotice, rememberedMe, shouldAskWhoami, uncheckedNotice, type AccountNotice } from './account';
import { completeLogin, forgetLogin, getToken, isOAuthReturn, logout, savedName, saveName } from './lichessAuth';
import type { Me } from './types';

export interface Account {
  /** Who is logged in: the name this browser remembers, and the rest once the match server has answered. */
  me: Me | null;
  /** Asks the match server again, when it did not answer. */
  refresh: () => Promise<void>;
  logOut: () => Promise<void>;
  /** Deletes the account on the server, then logs out. */
  deleteAccount: () => Promise<void>;
  /** Counts deletions, so the match hub can reload its leaderboard and chat. */
  deletions: number;
  /** What to say about a failed call. A login that the server no longer accepts is forgotten here; outside the hub that is also said at the top. */
  problem: (e: unknown) => string;
  /** The last login or account message, shown by the app above the page. */
  notice: AccountNotice | null;
  say: (notice: AccountNotice | null) => void;
}

/** The Lichess account, held by the app so the top bar can show it on every tab. Only the match hub asks the server about it. */
export function useAccount(onMatch: boolean): Account {
  const [me, setMe] = useState(() => rememberedMe(getToken(), savedName()));
  const [notice, say] = useState<AccountNotice | null>(null);
  const [deletions, setDeletions] = useState(0);
  const inHub = useRef(onMatch);
  /** The latest question about who is logged in, on its way or answered. Null when it has to be asked. */
  const question = useRef<Promise<void> | null>(null);
  /** Back from the login on Lichess, until the match server has said who it is. */
  const arriving = useRef(false);

  const problem = useCallback((e: unknown) => {
    const { status, message } = e as ServerError;
    if (status !== 401) return message;
    forgetLogin();
    setMe(null);
    // The hub that asked may be gone, and the menu must not vanish without a word.
    if (!inHub.current) say({ text: EXPIRED, error: true });
    return EXPIRED;
  }, []);

  const refresh = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    say((shown) => (shown?.retry ? null : shown));
    /** Asked again, or logged out, in the meantime. */
    const outdated = () => question.current !== mine || getToken() !== token;
    const mine: Promise<void> = whoami().then(
      (found) => {
        if (outdated()) return;
        saveName(found.username);
        setMe(found);
        if (arriving.current) say(loggedInNotice(found.username));
        arriving.current = false;
      },
      (e: ServerError) => {
        if (outdated()) return;
        question.current = null;
        // The other tabs say nothing about the login: the next visit to the hub asks again.
        if (inHub.current) say(e.status === 401 ? { text: problem(e), error: true } : uncheckedNotice(e.status, e.message));
      },
    );
    question.current = mine;
    await mine;
  }, [problem]);

  useEffect(() => {
    inHub.current = onMatch;
    (async () => {
      if (isOAuthReturn()) {
        try {
          await completeLogin();
          arriving.current = true;
        } catch (e) {
          say({ text: (e as Error).message, error: true });
        }
      }
      if (shouldAskWhoami(getToken(), inHub.current, !!question.current)) refresh();
    })();
  }, [onMatch, refresh]);

  const logOut = useCallback(async () => {
    setMe(null);
    await logout();
  }, []);

  const deleteAccount = useCallback(async () => {
    // Every question writes your name in the database. One that is on its way must not do so after the deletion.
    await question.current;
    await deleteMe();
    await logOut();
    setDeletions((n) => n + 1);
    say({ text: 'Your account and everything in it has been deleted.', error: false });
  }, [logOut]);

  return { me, refresh, logOut, deleteAccount, deletions, problem, notice, say };
}
