import { useEffect, useState } from 'react';
import { PgnUpload } from '../components/PgnUpload';
import type { Opponent } from '../lib/opponent';
import { opponentName, readOpponent } from '../lib/readOpponent';
import { whyNotRead, worthRetrying } from '../lib/sources';

/** What an address shows while its opponent is not here yet: a link that was opened directly, or a page loaded again. */
export function OpenPlayer({ who, wanted, inGame, onOpened, onHome }: {
  who: string;
  /** For an uploaded file: the player the page is about. */
  wanted?: string;
  /** A game goes on with the games it started with, however old they are. */
  inGame: boolean;
  /** `asked` when a button here was pressed for it: the focus was on it, and goes with it. */
  onOpened: (o: Opponent, asked: boolean) => void;
  onHome: () => void;
}) {
  const [progress, setProgress] = useState('');
  const [failure, setFailure] = useState<{ text: string; retry: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const file = who === 'pgn';

  useEffect(() => {
    if (file) return;
    const abort = new AbortController();
    setFailure(null);
    readOpponent(who, { onProgress: setProgress, signal: abort.signal, maxAge: inGame ? Infinity : undefined }).then(
      (o) => abort.signal.aborted || onOpened(o, attempt > 0),
      (e) => abort.signal.aborted || setFailure({ text: whyNotRead(e, who.split('/')[0]), retry: worthRetrying(e) }),
    );
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who, attempt]);

  return (
    <section className="card open-player">
      <h1>{file ? 'Your uploaded games' : opponentName(who)}</h1>
      {file && <p>Games from a file are only kept while the page is open. Upload the PGN file again to continue.</p>}
      <div role="status">{!file && !failure && <p className="muted m-0">{progress}</p>}</div>
      {failure && (
        <p className="notice error" role="alert">
          {failure.text}
        </p>
      )}
      {(file || failure) && (
        <div className="row mt-4">
          {file && <PgnUpload className="btn primary" wanted={wanted} onOpened={(o) => onOpened(o, true)} onError={(text) => setFailure({ text, retry: false })} />}
          {failure?.retry && (
            <button className="btn primary" onClick={() => setAttempt(attempt + 1)}>
              Try again
            </button>
          )}
          <button className="btn" onClick={onHome}>
            Scout another player
          </button>
        </div>
      )}
    </section>
  );
}
