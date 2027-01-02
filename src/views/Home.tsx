import { useEffect, useRef, useState } from 'react';
import { Board } from '../components/Board';
import { PgnUpload } from '../components/PgnUpload';
import { scout, type Opponent, type ScoutOptions } from '../lib/opponent';
import { readOpponent } from '../lib/readOpponent';
import { whyNotRead } from '../lib/sources';
import { loadTodaySummary, recentPlayers, useIdentity } from '../lib/storage';
import { today as todayOf } from '../rep/model/today';
import { TodayBox } from '../rep/TodayBox';
import type { LibraryStart } from './Library';
import type { Site } from '../lib/types';

/** For someone without a name in mind (lib/playRoute.ts). */
const FAMOUS = [
  { who: 'sindarov', label: 'Sindarov, world champion' },
  { who: 'gukesh', label: 'Gukesh' },
  { who: 'demo', label: 'BishopBjörn, a made-up 1540' },
];

const HERO_FEN = 'rnbqkbnr/pp3ppp/4p3/2pp4/4PP2/2N5/PPPP2PP/R1BQKBNR w KQkq - 0 4';

export function Home({ onScouted, onLibrary }: { onScouted: (o: Opponent) => void; onLibrary: (start?: LibraryStart) => void }) {
  const [site, setSite] = useState<'chess.com' | 'lichess'>('chess.com');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  // A ready-made opponent that could not be read: said beside their button, not under the form's own.
  const [famousError, setFamousError] = useState<{ who: string; text: string } | null>(null);
  // Sending the form without a username: said beside the field instead of greying out the button.
  const [missing, setMissing] = useState(false);
  const userField = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<{ site: Site; username: string }[]>([]);
  const abort = useRef<AbortController | null>(null);
  // Your own username, if you told the Library once. The scout form below is for opponents and is never filled in.
  const you = useIdentity();
  // One localStorage read: the summary the Library leaves behind. Shown only when there is something to review.
  const [waiting] = useState(() => {
    const s = loadTodaySummary();
    const t = s && todayOf(s, new Date());
    return t && t.review > 0 ? t : null;
  });

  useEffect(() => {
    recentPlayers().then(setRecent);
    return () => abort.current?.abort();
  }, []);

  async function open(read: (opts: ScoutOptions) => Promise<Opponent>, onFailed: (e: unknown) => void) {
    setBusy(true);
    setError('');
    setFamousError(null);
    const { signal } = (abort.current = new AbortController());
    try {
      const opponent = await read({ onProgress: setProgress, signal });
      if (!signal.aborted) onScouted(opponent);
    } catch (e) {
      if (!signal.aborted) onFailed(e);
    } finally {
      setBusy(false);
      setProgress('');
    }
  }
  const run = (s: 'chess.com' | 'lichess', name: string) => open((opts) => scout(s, name.trim(), opts), (e) => setError(whyNotRead(e, s)));
  const meetFamous = (who: string) => open((opts) => readOpponent(who, opts), (e) => setFamousError({ who, text: whyNotRead(e) }));

  return (
    <>
      {waiting && <TodayBox today={waiting} onStart={() => onLibrary({ trainAll: true })} />}
      <section className="hero">
        <div>
          <p className="eyebrow">Chess opening practice</p>
          <h1>Play the person, not the engine.</h1>
          <p className="lead">Spar against a bot that opens like your next opponent. Then drill the moves you keep getting wrong.</p>
          <form
            className="card mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!username.trim()) {
                setMissing(true);
                userField.current?.focus();
                return;
              }
              run(site, username);
            }}
          >
            <h2>Who do you want to play?</h2>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div className="field">
                <label htmlFor="site">Site</label>
                <select id="site" className="input" value={site} onChange={(e) => setSite(e.target.value as 'chess.com' | 'lichess')}>
                  <option value="chess.com">chess.com</option>
                  <option value="lichess">Lichess</option>
                </select>
              </div>
              <div className="field" style={{ flex: 1, minWidth: 200 }}>
                <label htmlFor="user">Their username</label>
                <input
                  ref={userField}
                  id="user"
                  className="input"
                  placeholder="e.g. your next opponent"
                  value={username}
                  autoComplete="off"
                  aria-invalid={missing || undefined}
                  aria-describedby={missing ? 'user-missing' : undefined}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (e.target.value.trim()) setMissing(false);
                  }}
                />
                {missing && (
                  <p id="user-missing" className="field-error">
                    Enter a Lichess or chess.com username.
                  </p>
                )}
              </div>
            </div>
            <div className="row form-actions">
              <button className="btn primary" type="submit" disabled={busy}>
                {busy ? 'Scouting…' : 'Scout player'}
              </button>
            </div>
            <div role="status">{busy && <p className="small muted m-0 mt-3">{progress}</p>}</div>
            {error && (
              <p className="notice error m-0 mt-3" role="alert">
                {error}
              </p>
            )}
            <div className="row small mt-4">
              <span className="muted">No one in mind?</span>
              {FAMOUS.map(({ who, label }) => (
                <button key={who} type="button" className="btn small" disabled={busy} onClick={() => meetFamous(who)}>
                  {label}
                </button>
              ))}
            </div>
            {famousError && (
              <div className="notice error row mt-3" role="alert">
                <span>{famousError.text}</span>
                <button type="button" className="btn small" onClick={() => meetFamous(famousError.who)}>
                  Try again
                </button>
              </div>
            )}
            <p className="small muted m-0 mt-3">
              Have a PGN export instead? <PgnUpload className="text-link" wanted={username} onOpened={onScouted} onError={setError} />
            </p>
          </form>
          <p className="small muted m-0 mt-3">Free. No account. Their public games are read in your browser and stay there.</p>
          {you && (
            <div className="row small mt-3">
              <button className="btn small" disabled={busy} onClick={() => run(you.site === 'chesscom' ? 'chess.com' : 'lichess', you.username)}>
                Spar against yourself
              </button>
              <span className="muted">The bot opens as {you.username} does.</span>
            </div>
          )}
          {recent.length > 0 && (
            <div className="row small mt-3">
              <span className="muted">Recently scouted:</span>
              {recent.map((r) => (
                <button key={r.site + r.username} className="btn small ghost" disabled={busy} onClick={() => run(r.site as 'chess.com' | 'lichess', r.username)}>
                  {r.username} <span className="muted">· {r.site}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div aria-hidden="true" style={{ maxWidth: 440, width: '100%', justifySelf: 'center' }}>
          <Board fen={HERO_FEN} orientation="w" movable={null} lastMove="d7d5" />
          <p className="small muted m-0 mt-3">The bot opens the way its player does.</p>
        </div>
      </section>

      <section className="card row">
        <div className="line-text">
          <p className="eyebrow text-blue">Your Library</p>
          <h2>Train the moves you keep getting wrong</h2>
          <p className="muted m-0">Build openings from your own games, or drill your mistakes in a practice deck. Stored in this browser.</p>
        </div>
        <button className="btn" onClick={() => onLibrary()}>
          Open Library
        </button>
      </section>

      <section className="mt-5">
        <h2>How sparring works</h2>
        <div className="grid2">
          <div className="card">
            <h3>1 · Scout</h3>
            <p className="muted">See what they play as White and Black, their favourite lines and how they score in them.</p>
          </div>
          <div className="card">
            <h3>2 · Spar</h3>
            <p className="muted">The bot plays their moves, as often as they play them. When their games run out, it plays like a human of their rating.</p>
          </div>
          <div className="card">
            <h3>3 · Review</h3>
            <p className="muted">
              See where their preparation ended and where yours did. When a move in the opening cost you, save the better one to your Library with one click.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
