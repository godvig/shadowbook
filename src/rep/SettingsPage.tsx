// Library settings: how much is new each day, how hard the schedule aims, how training runs, and the data itself
// (reset a deck, backup, restore), and who "you" are. Every change is saved at once; the training switches are the same ones that
// sit beside the board.
import { useState } from 'react';
import { saveIdentity, useIdentity, type Identity } from '../lib/storage';
import { parseBackup } from './model/backup';
import { lastBackupLabel } from './model/backupReminder';
import type { Deck, Settings } from './model/types';

const SPEEDS = [
  { ms: 700, label: 'Slow' },
  { ms: 350, label: 'Normal' },
  { ms: 150, label: 'Fast' },
];

export function SettingsPage(props: {
  settings: Settings;
  decks: Deck[];
  /** When a backup was last downloaded. */
  lastBackup?: string;
  onSettings(patch: Partial<Settings>): void;
  /** Resets one deck after a confirm; returns what to tell the person, or nothing if cancelled. */
  onReset(deck: Deck): string | undefined;
  onBackup(): void;
  onRestore(b: ReturnType<typeof parseBackup>): Promise<void>;
  onBack(): void;
}) {
  const s = props.settings;
  const [resetId, setResetId] = useState(props.decks[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [resetNote, setResetNote] = useState('');
  const pct = Math.round(s.retention * 100);

  return (
    <div className="settings-page">
      <div className="deck-head">
        <button className="link" onClick={props.onBack}>
          ← Your library
        </button>
      </div>
      <h1>Settings</h1>
      <p className="muted">Saved as you change them, in this browser.</p>

      <section className="card settings-card">
        <h2>Schedule</h2>
        <label className="setting">
          <span>
            New moves per day <b>{s.newPerDay}</b>
          </span>
          <input type="range" min={5} max={50} step={1} value={s.newPerDay} onChange={(e) => props.onSettings({ newPerDay: Number(e.target.value) })} />
          <span className="muted small">How many moves you have not trained before are taught each day, across all openings.</span>
        </label>
        <label className="setting">
          <span>
            How much you want to remember <b>{pct}%</b>
          </span>
          <input type="range" min={80} max={95} step={1} value={pct} onChange={(e) => props.onSettings({ retention: Number(e.target.value) / 100 })} />
          <span className="muted small">
            90% means you get about 9 of 10 right when a move comes back. Higher means more reviews. A change applies from each move's next review.
          </span>
        </label>
      </section>

      <section className="card settings-card">
        <h2>Training</h2>
        <fieldset className="setting">
          <legend>Mode</legend>
          <label className="rep-check">
            <input type="radio" name="mode" checked={s.mode === 'lines'} onChange={() => props.onSettings({ mode: 'lines' })} /> <span>Full lines: play each line from the start</span>
          </label>
          <label className="rep-check">
            <input type="radio" name="mode" checked={s.mode === 'positions'} onChange={() => props.onSettings({ mode: 'positions' })} /> <span>Positions: go straight to the moves to review</span>
          </label>
          <span className="muted small">The switch beside the board changes the same setting.</span>
        </fieldset>
        <label className="setting">
          <span>Speed of the opponent's moves</span>
          <select className="input" value={SPEEDS.reduce((a, b) => (Math.abs(b.ms - s.autoplayMs) < Math.abs(a.ms - s.autoplayMs) ? b : a)).ms} onChange={(e) => props.onSettings({ autoplayMs: Number(e.target.value) })}>
            {SPEEDS.map((x) => (
              <option key={x.ms} value={x.ms}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label className="rep-check">
          <input type="checkbox" checked={s.pauseAfterMove} onChange={(e) => props.onSettings({ pauseAfterMove: e.target.checked })} /> <span>Pause after each move</span>
        </label>
        <label className="rep-check">
          <input type="checkbox" checked={s.showBookMoves} onChange={(e) => props.onSettings({ showBookMoves: e.target.checked })} /> <span>Show my other book moves</span>
        </label>
        <label className="rep-check">
          <input type="checkbox" checked={s.engine} onChange={(e) => props.onSettings({ engine: e.target.checked })} />{' '}
          <span>Stockfish's recommendation, in training and Insights (asks Lichess, sends only the position)</span>
        </label>
      </section>

      <You />

      <section className="card settings-card">
        <h2>Your data</h2>
        <p className="muted small">The library lives in this browser only. A backup holds every opening, your progress and your settings.</p>
        <p className="small" role="status">
          Last backup: {lastBackupLabel(props.lastBackup, new Date())}
        </p>
        <div className="row">
          <button className="btn" onClick={props.onBackup}>
            Download backup
          </button>
          <label className="btn file-btn">
            Restore a backup
            <input
              type="file"
              accept="application/json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const b = parseBackup(await f.text());
                  if (props.decks.length && !window.confirm(`Replace your library (${props.decks.length} openings) with this backup (${b.decks.length} openings)? This cannot be undone.`)) return;
                  await props.onRestore(b);
                  setNote(`Restored ${b.decks.length} opening${b.decks.length === 1 ? '' : 's'} with ${b.cards.length} of your moves.`);
                } catch (err) {
                  setNote(err instanceof Error ? err.message : 'Could not read that file.');
                }
              }}
            />
          </label>
        </div>
        {note && (
          <p className="small" role="status">
            {note}
          </p>
        )}
      </section>

      {props.decks.length > 0 && (
        <section className="card settings-card settings-danger">
          <h2>Reset progress</h2>
          <p className="muted small">Choose an opening: its moves become new again, to be learned from the start. The opening and its moves stay. You are asked to confirm first.</p>
          <div className="row">
            <select className="input" value={resetId} onChange={(e) => setResetId(e.target.value)} aria-label="Opening to reset">
              {props.decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <button
              className="btn danger"
              onClick={() => {
                const d = props.decks.find((x) => x.id === resetId);
                const msg = d && props.onReset(d);
                if (msg) setResetNote(msg);
              }}
            >
              Reset progress
            </button>
          </div>
          {resetNote && (
            <p className="small" role="status">
              {resetNote}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

/** Your chess.com or Lichess username: shown, changed or removed. Removing it deletes nothing else. */
function You() {
  const you = useIdentity();
  const [editing, setEditing] = useState(false);
  const [site, setSite] = useState<Identity['site']>(you?.site ?? 'chesscom');
  const [username, setUsername] = useState(you?.username ?? '');
  const edit = () => {
    setSite(you?.site ?? 'chesscom');
    setUsername(you?.username ?? '');
    setEditing(true);
  };

  return (
    <section className="card settings-card">
      <h2>You</h2>
      <p className="muted small">Your username fills in the forms that fetch your own games. It is kept only on this device.</p>
      {editing ? (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!username.trim()) return;
            saveIdentity({ site, username });
            setEditing(false);
          }}
        >
          <select className="input" value={site} onChange={(e) => setSite(e.target.value as Identity['site'])} aria-label="Site">
            <option value="chesscom">chess.com</option>
            <option value="lichess">Lichess</option>
          </select>
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} aria-label="Username" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <button className="btn" disabled={!username.trim()}>
            Save
          </button>
          <button type="button" className="btn ghost" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      ) : you ? (
        <div className="row">
          <span>
            <b>{you.username}</b> <span className="muted">on {you.site === 'chesscom' ? 'chess.com' : 'Lichess'}</span>
          </span>
          <button className="btn small" onClick={edit}>
            Change
          </button>
          <button className="btn small ghost" onClick={() => saveIdentity(null)}>
            Remove
          </button>
        </div>
      ) : (
        <div className="row">
          <span className="muted">Not set.</span>
          <button className="btn small" onClick={edit}>
            Set your username
          </button>
        </div>
      )}
    </section>
  );
}
