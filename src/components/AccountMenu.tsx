// The Lichess account in the app's top bar, on every tab, for whoever is logged in. The login itself is in the match hub.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { myData } from '../live/actions';
import type { Account } from '../live/useAccount';
import type { Me } from '../live/types';

export function AccountMenu({ me, account, onPrivacy }: { me: Me; account: Account; onPrivacy: () => void }) {
  const [open, setOpen] = useState(false);
  /** Whether the question about deleting is up. False only after "Cancel". */
  const [confirmDelete, setConfirmDelete] = useState<boolean | null>(null);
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
    if (!open) setConfirmDelete(null);
  }, [open]);
  // Logged out: the button that had the focus goes away, and the focus goes to the content.
  useLayoutEffect(() => {
    const button = toggle.current;
    return () => {
      if (document.activeElement === button) document.getElementById('main')?.focus({ preventScroll: true });
    };
  }, []);

  // Closes the menu, then runs the action; a failure is shown above the page.
  const pick = (fn: () => Promise<unknown>) => async () => {
    setOpen(false);
    toggle.current?.focus();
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
      <button ref={toggle} className="btn small acct-toggle" aria-expanded={open} aria-controls="acct-menu" onClick={() => setOpen((o) => !o)}>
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
              <button autoFocus onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button autoFocus={confirmDelete === false} onClick={() => setConfirmDelete(true)}>
              Delete my account
            </button>
          )}
          <button className="acct-out" onClick={pick(account.logOut)}>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
