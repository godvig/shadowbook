import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../components/Board';
import { bookMoves, scorePct } from '../lib/book';
import { playUci } from '../lib/chess';
import { costlyMoves, reviewGame, suggestBetter } from '../lib/review';
import type { Opponent } from '../lib/opponent';
import { BetterMove } from '../rep/BetterMove';
import { loadLibrary, type Stored } from '../rep/db';
import { utcDay } from '../rep/model/today';
import type { PlayedGame } from '../rep/saveMove';
import { YourBook } from '../rep/YourBook';
import type { LibraryStart } from './Library';
import type { FinishedGame, GameSettings } from './Game';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function Debrief({
  opponent,
  settings,
  game,
  onRematch,
  onNewOpponent,
  onReport,
  onLibrary,
}: {
  opponent: Opponent;
  settings: GameSettings;
  game: FinishedGame;
  onRematch: (startUcis: string[]) => void;
  onNewOpponent: () => void;
  onReport: () => void;
  onLibrary: (start: LibraryStart) => void;
}) {
  const [review, setReview] = useState<Awaited<ReturnType<typeof costlyMoves>> | null>(null);
  // Counts the tries: each one starts the review again.
  const [attempt, setAttempt] = useState(1);
  const [failed, setFailed] = useState(0);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  // Your Library, read once for the whole page: undefined until then, null when it could not be read.
  const [lib, setLib] = useState<Stored | null>();
  const { ucis, sources, books } = game;
  const bot = settings.you === 'w' ? 'b' : 'w';

  const { sans, fens } = useMemo(() => {
    const c = new Chess();
    const f: string[] = [c.fen()];
    const s = ucis.map((u) => {
      const san = playUci(c, u).san;
      f.push(c.fen());
      return san;
    });
    return { sans: s, fens: f };
  }, [ucis]);

  // Where the bot left the player's book, and where *you* left it (a move they never faced).
  const exitPly = sources.findIndex((s) => s === 'maia');
  const lastBookPly = (() => {
    for (let i = (exitPly < 0 ? sources.length : exitPly) - 1; i >= 0; i--) if (sources[i] === 'book') return i;
    return -1;
  })();
  const surprisePly = sources.findIndex((s, i) => {
    if (s !== 'you' || !settings.useBook) return false;
    // You surprised them if the position after your move never occurred in their games.
    return i + 1 < fens.length && bookMoves(opponent.book, bot, fens[i + 1]).length === 0 && (exitPly < 0 || i < exitPly);
  });

  useEffect(() => {
    let alive = true;
    reviewGame(ucis, settings.you, settings.yourElo, settings.elo)
      .then((r) => costlyMoves(r, (ply) => suggestBetter(fens[ply])))
      .then((r) => alive && setReview(r))
      .catch(() => alive && setFailed(attempt));
    return () => {
      alive = false;
    };
  }, [ucis, settings, fens, attempt]);

  useEffect(() => {
    let alive = true;
    loadLibrary(utcDay(new Date())).then(
      (l) => alive && setLib(l),
      () => alive && setLib(null),
    );
    return () => {
      alive = false;
    };
  }, []);

  const youWon = (game.result === '1-0' && settings.you === 'w') || (game.result === '0-1' && settings.you === 'b');
  const draw = game.result === '1/2-1/2';
  const title = draw ? 'Draw' : youWon ? 'You won' : `${opponent.username} won`;
  const pgn = sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ') + ` ${game.result}`;
  const played = useMemo((): PlayedGame => ({ color: settings.you, ucis, costly: review?.costly ?? [], name: `Sparring vs ${opponent.username}` }), [settings.you, ucis, review, opponent.username]);
  const moveLabel = (ply: number, san = sans[ply]) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'}${san}`;
  const exitBook = exitPly >= 0 ? books[lastBookPly] : null;
  const bookAtExit = exitPly >= 0 ? bookMoves(opponent.book, bot, fens[exitPly]) : [];

  return (
    <div className="split">
      <div className="main">
        <p className="muted m-0">
          Sparring vs {opponent.username}-bot · {game.reason}
        </p>
        <h1>{title}</h1>
        <div className="row mb-4">
          {exitPly > 0 && (
            <button className="btn primary" onClick={() => onRematch(ucis.slice(0, exitPly))}>
              Rematch from move {Math.floor(exitPly / 2) + 1}
            </button>
          )}
          <button className={`btn ${exitPly > 0 ? '' : 'primary'}`} onClick={() => onRematch([])}>
            New game
          </button>
          <button className="btn ghost" onClick={onReport}>
            Scouting report
          </button>
          <button className="btn ghost" onClick={onNewOpponent}>
            New opponent
          </button>
        </div>

        <div className="card">
          <p className="eyebrow">The opening</p>
          {!settings.useBook && <p>Their openings were switched off this game.</p>}
          {settings.useBook && surprisePly >= 0 && (
            <div className="line-item" style={{ borderTop: 0 }}>
              <span className="tag blue">You</span>
              <span className="grow">
                <b>{moveLabel(surprisePly)}</b> took them out of their games – they had never faced it. A good surprise weapon if it holds up.
              </span>
            </div>
          )}
          {settings.useBook && exitPly >= 0 && (
            <div className="line-item">
              <span className="tag coral">Them</span>
              <span className="grow">
                Their book ran out at <b>move {Math.floor(exitPly / 2) + 1}</b>
                {exitBook?.source === 'book' && lastBookPly >= 0 && (
                  <>
                    {' '}
                    – the last move from their games was {moveLabel(lastBookPly)} ({exitBook.n} of {exitBook.total} games)
                  </>
                )}
                . From there the bot played like a {settings.elo}.
                {bookAtExit.length === 0 && ' They had never reached this position.'}
              </span>
            </div>
          )}
          {settings.useBook && exitPly < 0 && <p>The whole game stayed inside their real games.</p>}
          {lastBookPly >= 0 && (() => {
            const fen = fens[lastBookPly];
            const options = bookMoves(opponent.book, bot, fen);
            const best = options.filter((o) => o.stat.scored >= 2).sort((a, b) => (scorePct(b.stat) ?? 0) - (scorePct(a.stat) ?? 0))[0];
            if (!best) return null;
            const san = playUci(new Chess(fen), best.uci).san;
            return (
              <p className="small muted mt-2 mb-3">
                In that position their best-scoring choice is {san} ({scorePct(best.stat)}% over {best.stat.scored} games) – worth preparing against.
              </p>
            );
          })()}
          {lib && <YourBook lib={lib} you={settings.you} ucis={ucis} sans={sans} fens={fens} name={played.name} onLibrary={onLibrary} />}
        </div>

        <div className="card">
          <p className="eyebrow">Moves that cost you the most</p>
          <div role="status">{!review && failed < attempt && <p className="muted">Analysing your moves…</p>}</div>
          {failed === attempt && (
            <div className="notice error" role="alert">
              Could not analyse your moves, because Maia, which judges them, did not load. Check your connection and try again.
              <div className="row mt-2">
                <button className="btn small" onClick={() => setAttempt(attempt + 1)}>
                  Try again
                </button>
              </div>
            </div>
          )}
          {review?.listed.length === 0 && <p>No big swings – a clean game by the standards of a {settings.yourElo}.</p>}
          {review?.listed.map((m) => (
            <div className="line-item" key={m.ply}>
              <span className="n text-coral">
                −{Math.round(m.loss * 100)}
              </span>
              <div className="line-text">
                <b>{moveLabel(m.ply)}</b> dropped your chances from {pct(m.before)} to {pct(m.after)}.
                {m.better === m.san ? ' A strong human would play it too.' : m.better && <> A strong human would play <b>{m.better}</b>.</>}
                {m.better && lib !== undefined && <BetterMove lib={lib} game={played} ply={m.ply} better={m.better} label={moveLabel} onLib={setLib} onLibrary={onLibrary} />}
              </div>
            </div>
          ))}
          <p className="small muted mt-2 mb-0">
            Win chances are Maia’s estimate for players of your rating, not engine evaluations.
          </p>
        </div>

        <div className="card">
          <p className="eyebrow">PGN</p>
          <p className="mono" style={{ wordBreak: 'break-word' }}>
            {pgn}
          </p>
          <div className="row">
            <button
              className="btn small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(pgn);
                  setCopied('yes');
                } catch {
                  setCopied('no');
                }
              }}
            >
              {copied === 'yes' ? 'Copied' : 'Copy PGN'}
            </button>
            <span className="sr-only" role="status">
              {copied === 'yes' ? 'The game is copied as PGN.' : ''}
            </span>
            <a className="btn small ghost" href={`https://lichess.org/analysis/pgn/${encodeURIComponent(pgn)}`} target="_blank" rel="noreferrer">
              Analyse on Lichess
            </a>
          </div>
          {copied === 'no' && (
            <p className="notice error mt-2 mb-0" role="alert">
              This browser did not allow copying. Select the moves above and copy them yourself.
            </p>
          )}
        </div>
      </div>
      <aside className="side">
        <Board fen={fens[fens.length - 1]} orientation={settings.you} movable={null} lastMove={ucis[ucis.length - 1]} />
      </aside>
    </div>
  );
}
