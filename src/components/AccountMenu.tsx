// The Lichess account in the app's top bar, on every tab once logged in (account.ts decides what shows).
import { useEffect, useRef, useState } from 'react';
import { accountSlot } from '../live/account';
import { myData } from '../live/actions';
import { login } from '../live/lichessAuth';
import type { Account } from '../live/useAccount';

export function AccountMenu({ account, onMatch, onPrivacy }: { account: Account; onMatch: boolean; onPrivacy: () => void }) {
  const { me } = account;
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  useEffect(() => {
    if (!open) setConfirmDelete(false);
  }, [open]);

  const slot = accountSlot(onMatch, !!me);
  if (slot === 'none') return null;
  if (slot === 'login' || !me)
    return (
      <button className="btn primary small acct-login" onClick={() => login().catch((e) => account.say({ text: account.problem(e), error: true }))}>
        Log in with Lichess
      </button>
    );
  // Closes the menu, then runs the action; a failure is shown above the page.
  const pick = (fn: () => Promise<unknown>) => async () => {
    setOpen(false);
    account.say(null);
    try {
      await fn();
    } catch (e) {
      account.say({ text: account.problem(e), error: true });
    }
  };
  const download = async () => {
    const data = await myData();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `shadowbook-${me.username}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="acct" ref={root}>
      <button ref={toggle} className="btn small acct-toggle" aria-haspopup="true" aria-expanded={open} aria-controls="acct-menu" onClick={() => setOpen((o) => !o)}>
        <span className="acct-name">{me.username}</span>
        {me.admin && <span className="acct-chip">admin</span>}
        <span aria-hidden="true" className="acct-caret">▾</span>
      </button>
      {open && (
        <div id="acct-menu" className="acct-menu">
          <p className="acct-who">
            Logged in with Lichess as <strong>{me.username}</strong>
          </p>
          <button onClick={pick(download)}>Download my data</button>
          <button onClick={pick(async () => onPrivacy())}>What we store</button>
          {confirmDelete ? (
            <div className="acct-confirm">
              <p>Delete your profile, predictions, messages and reactions for good?</p>
              <button className="danger" onClick={pick(account.deleteAccount)}>
                Yes, delete
              </button>
              <button onClick={() => setConfirmDelete(false)}>Cancel</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)}>Delete my account</button>
          )}
          <button className="acct-out" onClick={pick(account.logOut)}>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
