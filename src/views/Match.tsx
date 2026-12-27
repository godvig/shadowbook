import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board } from '../components/Board';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { sansToUcis } from '../lib/chess';
import { MAIA_ELO_MAX } from '../lib/maia';
import { pgnSans } from '../lib/pgn';
import { openAtTop } from '../lib/scroll';
import { demoOpponent, scout, type Opponent } from '../lib/opponent';
import { availablePresets, bookExit, loadPreset, type PresetId } from '../lib/presets';
import { reloadOnce } from '../lib/reloadOnce';
import { whyNotRead } from '../lib/sources';
import { loadYourElo } from '../lib/storage';
import * as api from '../live/api';
import { login } from '../live/lichessAuth';
import { archiveHere, loadArchive } from '../live/archive';
import type { Account } from '../live/useAccount';
import { clocksAt, fmtScore, moveLabel, positionAt, sanMoves, stepKey, winnerOf } from '../live/match';
import { NAMES, type Finalist, type LiveGame, type Me, type Message } from '../live/types';
import type { Color } from '../lib/types';
import type { GameSettings } from './Game';
import { RESULT } from '../live/result';
import { MATCH_PAGES } from '../live/routes';
import { matchStats, type Count } from '../live/stats';
import { GLYPH_MEANING, mentions, reactionsByMessage, segments, type Reaction } from '../live/chat';
import { PlayerName, PREF, useStoredFlag } from '../live/bits';
import { EvalBar } from '../live/EvalBar';
import { useAnalysis } from '../live/useAnalysis';
import { openingLine, repertoireLine, reviewHash, reviewIdFrom } from '../live/review';
import type { ReviewActions } from './GameReview';
import type { LibraryStart } from './Library';
import '../live/live.css';

// The review page loads only when a game is opened.
const GameReview = lazy(reloadOnce(() => import('./GameReview')));

/** The match was planned for this many games. The last one was not needed. */
const PLANNED = 14;
const NO_GAMES: LiveGame[] = [];
/** Where the chat and the leaderboard would be, when the match server does not answer. The games are in the site's own files. */
const SERVER_SILENT = "The chat and the leaderboard can't be shown right now. The games are all here.";
const PAWN =
  'M-50,0 L-50,-12 Q-50,-18 -44,-18 L44,-18 Q50,-18 50,-12 L50,0 Z M-34,-18 C-30,-50 -22,-74 -14,-96 L14,-96 C22,-74 30,-50 34,-18 Z M-30,-100 Q-30,-108 -22,-108 L22,-108 Q30,-108 30,-100 Q30,-94 22,-94 L-22,-94 Q-30,-94 -30,-100 Z M-12,-108 L12,-108 L10,-116 L-10,-116 Z M-24,-132 a24,24 0 1,0 48,0 a24,24 0 1,0 -48,0 Z';

/** The 2026 World Championship match, as an archive: everything but the chat and the leaderboard is in files of the site's own. */
export function Match({
  onScouted,
  onSpar,
  onPrivacy,
  onLibrary,
  account,
}: {
  onScouted: (o: Opponent) => void;
  onSpar: (o: Opponent, settings: GameSettings, startUcis: string[]) => void;
  onPrivacy: () => void;
  /** "Train this opening" and "Add to my repertoire" from the review page. */
  onLibrary: (start: LibraryStart) => void;
  /** The Lichess account, held by the app; its menu is in the top bar. */
  account: Account;
}) {
  const { me, problem } = account;
  const [archive, setArchive] = useState(archiveHere);
  const games = archive?.games ?? NO_GAMES;
  const [failed, setFailed] = useState(false);
  // Bumped by "Try again".
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  /** Said beside the login when moderating ends because yours has expired: the panel goes away with it. */
  const [expired, setExpired] = useState('');
  const [presets, setPresets] = useState<PresetId[]>([]);
  /** The position on the board, for a move picked there or in the chat. Until then it is where the match ended. */
  const [shown, setShown] = useState<{ id: number; ply: number | null } | null>(null);
  const board = useRef<HTMLDivElement>(null);

  useEffect(() => {
    availablePresets().then(setPresets);
  }, []);
  useEffect(() => {
    let current = true;
    setFailed(false);
    loadArchive().then(
      (a) => current && setArchive(a),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  // The chat and the leaderboard come from the match server, once the games are here. Without an answer a line says so.
  const [messages, setMessages] = useState<Message[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [leaders, setLeaders] = useState<api.Leader[]>([]);
  /** The match server did not answer the first reading. */
  const [unread, setUnread] = useState(false);
  const [chatNotice, setChatNotice] = useState('');
  const readServer = useCallback(
    () => Promise.all([api.loadLeaderboard().then(setLeaders), api.loadMessages().then(setMessages), api.loadReactions().then(setReactions)]),
    [],
  );
  /** After a change of yours, which nothing pushes to the page. */
  const readAgain = useCallback(() => {
    readServer().catch(() =>
      setChatNotice('Your change was saved, but the chat could not be read again because the match server did not answer. Reload the page to see it.'),
    );
  }, [readServer]);
  useEffect(() => {
    if (archive) readServer().then(() => setUnread(false), () => setUnread(true));
  }, [archive, readServer]);
  // A deleted account takes its points and messages with it.
  useEffect(() => {
    if (account.deletions) readAgain();
  }, [account.deletions, readAgain]);
  /** Changes the chat and says there what went wrong. It is read again then too: without an answer the change may have been saved. */
  const changeChat = async (fn: () => Promise<unknown>) => {
    setChatNotice('');
    try {
      await fn();
      readAgain();
    } catch (e) {
      setChatNotice(problem(e));
      readServer().catch(() => {});
    }
  };

  const failedNote = (
    <div className="lv-notice lv-failed" role="alert">
      <p>The games could not be loaded. Check your connection and try again.</p>
      <button
        className="btn"
        onClick={() => {
          setAttempt((n) => n + 1);
          document.getElementById('main')?.focus({ preventScroll: true }); // The button goes away.
        }}
      >
        Try again
      </button>
    </div>
  );

  // Start a sparring game from a match game: the moves up to where it left the bot's pre-match book
  // (at most SPAR_START_CAP plies), against the bot of whoever had the other colour.
  const sparOpening = async (g: LiveGame, you: Color) => {
    const bot = you === 'w' ? g.black : g.white;
    if (!bot) return;
    try {
      setNotice('');
      const ucis = sansToUcis(sanMoves(g.pgn));
      const [before, withMatch] = await Promise.all([loadPreset(bot, []), loadPreset(bot, games)]);
      const n = bookExit(before.book, you === 'w' ? 'b' : 'w', ucis);
      onSpar(withMatch, { you, elo: MAIA_ELO_MAX, yourElo: loadYourElo(), useBook: true }, ucis.slice(0, n));
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  // The review page of one game lives at #game/N on the match page (live/review.ts).
  const [reviewId, setReviewId] = useState(() => reviewIdFrom(location.hash));
  useEffect(() => {
    const sync = () => setReviewId(reviewIdFrom(location.hash));
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);
  // The page's crawlable description (and the note pointing to it) belongs to the hub, not to a game's review.
  useEffect(() => {
    if (reviewId === null) return;
    document.body.dataset.review = '';
    return () => {
      delete document.body.dataset.review;
    };
  }, [reviewId]);
  const openReview = (id: number) => (e: React.MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    history.pushState({ fromHub: true }, '', `${location.pathname}${location.search}${reviewHash(id)}`);
    setReviewId(id);
    openAtTop();
  };
  const leaveReview = () => {
    // Back to the hub the way we came, so Forward still works; a review opened from a link replaces itself.
    if ((history.state as { fromHub?: boolean } | null)?.fromHub) history.back();
    else {
      history.replaceState(null, '', `${location.pathname}${location.search}`);
      setReviewId(null);
      openAtTop();
    }
  };

  const reviewActions: ReviewActions = {
    onBack: leaveReview,
    onSparOpening: sparOpening,
    onSparFrom: async (g, ucis, bot) => {
      try {
        setNotice('');
        const you: Color = g.white === bot ? 'b' : 'w';
        onSpar(await loadPreset(bot, games), { you, elo: MAIA_ELO_MAX, yourElo: loadYourElo(), useBook: true }, ucis);
      } catch (e) {
        setNotice((e as Error).message);
      }
    },
    onTrain: async (g, side) => {
      const ucis = sansToUcis(sanMoves(g.pgn));
      // Where the game left each bot's pre-match book; without the bots' data, the first 20 plies.
      const exits = await Promise.all(
        (['w', 'b'] as const).map(async (c) => {
          const bot = c === 'w' ? g.white : g.black;
          if (!bot || !presets.includes(bot)) return ucis.length;
          try {
            return bookExit((await loadPreset(bot, [])).book, c, ucis);
          } catch {
            return ucis.length;
          }
        }),
      );
      onLibrary({ drill: { color: side, line: openingLine(ucis, exits, side), title: `${g.label}${g.opening ? `: ${g.opening}` : ''}` } });
    },
    onAdd: (g, ucis, ply, side) => onLibrary({ add: { color: side, line: repertoireLine(ucis, ply, side), name: `${g.label}${g.opening ? `: ${g.opening}` : ''}` } }),
  };

  if (reviewId !== null) {
    const g = games.find((x) => x.id === reviewId);
    const toHub = (
      <button className="lv-link" onClick={leaveReview}>
        ← Match hub
      </button>
    );
    return (
      <div className="live">
        {notice && (
          <p className="lv-notice" role="alert">
            {notice}
          </p>
        )}
        {g ? (
          <ErrorBoundary loading={<p className="lv-muted">Opening the game…</p>} exit={toHub}>
            <GameReview key={g.id} game={g} tally={archive?.votes[g.id] ?? {}} presets={presets} actions={reviewActions} />
          </ErrorBoundary>
        ) : (
          <div className="lv-card">
            <h1 className="sr-only">Game {reviewId}</h1>
            {failed ? (
              failedNote
            ) : (
              <p className="lv-muted" role="status">
                {!archive ? 'Loading the game…' : reviewId === PLANNED ? `Game ${PLANNED} was not played. The match was already decided.` : `There is no game ${reviewId}.`}
              </p>
            )}
            {toHub}
          </div>
        )}
      </div>
    );
  }

  const reviewLink = (id: number) => ({ href: reviewHash(id), onClick: openReview(id) });
  const onBoard = games.find((g) => g.id === shown?.id) ?? games.at(-1);
  const showMove = (id: number, ply: number) => {
    setShown({ id, ply });
    board.current?.scrollIntoView({ block: 'nearest' });
    board.current?.focus({ preventScroll: true });
  };

  return (
    <div className="live">
      {/* The match pages have their heading in the text further down. The app's other addresses do not. */}
      {!document.getElementById('seo-h') && <h1 className="sr-only">{MATCH_PAGES.en.title}</h1>}
      <section className="lv-banner" aria-label="Result">
        <svg className="lv-stage" viewBox="0 0 1440 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <defs>
            <path id="lv-pawn" d={PAWN} />
            <radialGradient id="lv-cone" cx="0.5" cy="0" r="1">
              <stop offset="0" stopColor="#F2B544" stopOpacity="0.3" />
              <stop offset="0.55" stopColor="#F2B544" stopOpacity="0.06" />
              <stop offset="1" stopColor="#F2B544" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="lv-pool" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="#000" stopOpacity="0.95" />
              <stop offset="1" stopColor="#000" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="lv-body" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#4A4F58" />
              <stop offset="0.3" stopColor="#17191E" />
              <stop offset="1" stopColor="#040506" />
            </linearGradient>
            <linearGradient id="lv-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#07080A" stopOpacity="1" />
              <stop offset="0.3" stopColor="#07080A" stopOpacity="0" />
              <stop offset="1" stopColor="#07080A" stopOpacity="0.95" />
            </linearGradient>
            <pattern id="lv-sq" width="80" height="80" patternUnits="userSpaceOnUse">
              <rect width="40" height="40" fill="#1B1E24" />
              <rect x="40" y="40" width="40" height="40" fill="#1B1E24" />
            </pattern>
          </defs>
          <polygon points="620,0 820,0 1060,520 380,520" fill="url(#lv-cone)" />
          <g transform="translate(720 430) scale(1 0.32)">
            <rect x="-1400" y="-200" width="2800" height="1400" fill="url(#lv-sq)" />
          </g>
          <rect x="0" y="360" width="1440" height="280" fill="url(#lv-fade)" />
          <ellipse cx="720" cy="520" rx="170" ry="34" fill="url(#lv-pool)" />
          <g transform="translate(720 520) scale(2)">
            <use href="#lv-pawn" fill="url(#lv-body)" stroke="#F2B544" strokeOpacity="0.35" strokeWidth="0.6" />
          </g>
        </svg>
        <div className="lv-champion">
          <p className="lv-champion-eyebrow">World Championship 2026</p>
          <p className="lv-champion-name">
            {NAMES[RESULT.winner]} won {fmtScore(RESULT.score.sindarov)}–{fmtScore(RESULT.score.gukesh)}
          </p>
        </div>
        <div className="lv-side lv-left">
          <p className="lv-eyebrow">Champion 2024</p>
          <h2 className="lv-name gold">Gukesh</h2>
          <PlayerMark tone="gold" initials="GD" country="IND" label="Gukesh Dommaraju, India" bands={['#ff9933', '#ffffff', '#138808']} />
          <span className="lv-score">{fmtScore(RESULT.score.gukesh)}</span>
        </div>
        <div className="lv-side lv-right">
          <p className="lv-eyebrow">Champion 2026</p>
          <h2 className="lv-name blue">Sindarov</h2>
          <PlayerMark tone="blue" initials="JS" country="UZB" label="Javokhir Sindarov, Uzbekistan" bands={['#0099b5', '#ffffff', '#1eb53a']} />
          <span className="lv-score">{fmtScore(RESULT.score.sindarov)}</span>
        </div>
        <div className="lv-cta">
          <a className="btn primary" href="#spar">
            Play against anyone
          </a>
        </div>
      </section>

      {notice && (
        <p className="lv-notice" role="alert">
          {notice}
        </p>
      )}

      {failed && failedNote}
      {!archive && !failed && (
        <p className="lv-muted match-loading" role="status">
          Loading the games…
        </p>
      )}
      {onBoard && (
        <>
          <Results games={games} reviewLink={reviewLink} />
          <Games games={games} presets={presets} reviewLink={reviewLink} onSpar={sparOpening} />
          <div className="lv-pair">
            <MatchBoard area={board} games={games} game={onBoard} asked={shown?.ply ?? null} onShow={(id, ply) => setShown({ id, ply })} reviewLink={reviewLink} />
            <div className="lv-beside">
              <Openings games={games} />
              {unread && leaders.length === 0 && messages.length === 0 && (
                <p className="lv-card lv-muted" role="status">
                  {SERVER_SILENT}
                </p>
              )}
              {leaders.length > 0 && <Leaderboard leaders={leaders} />}
              {messages.length > 0 && (
                <Chat
                  games={games}
                  messages={messages}
                  reactions={reactions}
                  me={me}
                  notice={chatNotice}
                  onShow={showMove}
                  onReport={(id) =>
                    changeChat(async () => {
                      await api.report(id);
                      setChatNotice('Thanks. The report was sent to the moderators.');
                    })
                  }
                  onHide={(id) => changeChat(() => api.adminHide(id))}
                  onBan={(id) => changeChat(() => api.adminBan(id))}
                />
              )}
            </div>
          </div>
        </>
      )}
      {me?.admin && (
        <ModerationPanel
          problem={(e) => {
            const text = problem(e);
            if ((e as api.ServerError).status === 401) setExpired(text);
            return text;
          }}
          onChange={readAgain}
        />
      )}

      <SparCard onScouted={onScouted} presets={presets} />
      <Took me={me} problem={problem} said={expired} onPrivacy={onPrivacy} />
    </div>
  );
}

type ReviewLink = (id: number) => { href: string; onClick: (e: React.MouseEvent) => void };

/** The course of the match in one row: who won each game. */
function Results({ games, reviewLink }: { games: LiveGame[]; reviewLink: ReviewLink }) {
  return (
    <ol className="lv-strip" aria-label="Game results">
      {games.map((g) => {
        const w = winnerOf(g);
        return (
          <li key={g.id} className={w === 'draw' ? 'd' : w === 'gukesh' ? 'g' : 's'}>
            <a {...reviewLink(g.id)} aria-label={`${g.label}: ${w === 'draw' ? 'draw' : `${NAMES[w as Finalist]} won`}. Review the game`}>
              {w === 'draw' ? '½' : w === 'gukesh' ? 'G' : 'S'}
            </a>
          </li>
        );
      })}
      <li>
        <span role="img" aria-label={`Game ${PLANNED}: not played`}>
          –
        </span>
      </li>
    </ol>
  );
}

function Games({ games, presets, reviewLink, onSpar }: { games: LiveGame[]; presets: PresetId[]; reviewLink: ReviewLink; onSpar: (g: LiveGame, you: Color) => void }) {
  /** The game whose opening is about to be sparred: its button has turned into the choice of colour. */
  const [choosing, setChoosing] = useState<number | null>(null);
  const bots = presets.length === 2;
  return (
    <section className="lv-card" aria-labelledby="lv-games-h">
      <div className="lv-head">
        <h2 id="lv-games-h">The games</h2>
        <span>Geneva, 24 November – 10 December 2026</span>
      </div>
      <ol className="lv-games">
        {games.map((g) => {
          const w = winnerOf(g);
          return (
            <li key={g.id}>
              <span className="n mono">{g.id}</span>
              <span>
                <PlayerName who={g.white!} /> – <PlayerName who={g.black!} />
              </span>
              <span>
                {w === 'draw' ? (
                  'Draw'
                ) : (
                  <>
                    <PlayerName who={w!} /> won
                  </>
                )}
              </span>
              <span className="op">{g.opening}</span>
              <span className="acts">
                <a className="lv-act" {...reviewLink(g.id)} aria-label={`Review ${g.label.toLowerCase()}`}>
                  Review
                </a>
                {bots &&
                  (choosing === g.id ? (
                    <span role="group" aria-label="Spar this opening">
                      <button className="lv-act" autoFocus onClick={() => onSpar(g, 'w')} title={`You play White against ${NAMES[g.black!]}’s bot`}>
                        Play White
                      </button>
                      <button className="lv-act" onClick={() => onSpar(g, 'b')} title={`You play Black against ${NAMES[g.white!]}’s bot`}>
                        Play Black
                      </button>
                    </span>
                  ) : (
                    <button className="lv-act" onClick={() => setChoosing(g.id)} aria-label={`Spar this opening, ${g.label.toLowerCase()}`}>
                      Spar this opening
                    </button>
                  ))}
              </span>
            </li>
          );
        })}
        <li>
          <span className="n mono">{PLANNED}</span>
          <span>Not played</span>
        </li>
      </ol>
    </section>
  );
}

function MatchBoard({
  area,
  games,
  game,
  asked,
  onShow,
  reviewLink,
}: {
  area: React.RefObject<HTMLDivElement | null>;
  games: LiveGame[];
  game: LiveGame;
  /** The move to show, or null for the last one. */
  asked: number | null;
  onShow: (id: number, ply: number | null) => void;
  reviewLink: ReviewLink;
}) {
  const sans = useMemo(() => sanMoves(game.pgn), [game.pgn]);
  const ply = Math.min(asked ?? sans.length, sans.length);
  const pos = useMemo(() => positionAt(sans, ply), [sans, ply]);
  const clocks = clocksAt(game.pgn, ply);
  // The evaluations are prepared files, one per game. Stockfish only starts after "Analyse in this browser".
  const [engineOn, setEngineOn] = useStoredFlag(PREF.engine, true);
  const [arrowOn, setArrowOn] = useStoredFlag(PREF.arrow, true);
  const analysis = useAnalysis(game.id, game.pgn, ply, { engineOn, autoLocal: false });
  const score = analysis.state?.evals[ply];
  const best = engineOn && arrowOn ? score?.best : undefined;
  const go = (to: number) => onShow(game.id, to);
  const player = (who: Finalist | null, clock: string | undefined, note: string) => (
    <div className="lv-player">
      <span className={who === 'gukesh' ? 'gold' : 'blue'}>{NAMES[who!]}</span>
      <span className="mono">
        {clock && <span className="lv-clock">{clock}</span>} {note}
      </span>
    </div>
  );
  return (
    <section className="lv-boardcol" aria-labelledby="lv-board-h">
      <div className="lv-head">
        <h2 id="lv-board-h">Match board</h2>
        <label>
          <span className="sr-only">Game on the board</span>
          <select value={game.id} onChange={(e) => onShow(Number(e.target.value), null)}>
            {games.map((g) => {
              const w = winnerOf(g);
              return (
                <option key={g.id} value={g.id}>
                  {g.label}, {w === 'draw' ? 'draw' : `${NAMES[w!]} won`}
                </option>
              );
            })}
          </select>
        </label>
      </div>
      {/* Keys only act while this area has focus: a click or tap on the board or its buttons gives it focus, so the
          arrows never take over page scrolling. */}
      <div
        ref={area}
        className="lv-boardarea"
        tabIndex={-1}
        role="group"
        aria-label="Board. Left and right arrows step through the moves, Home and End jump to the start and end."
        aria-keyshortcuts="ArrowLeft ArrowRight Home End"
        onPointerDown={() => {
          if (!area.current?.contains(document.activeElement)) area.current?.focus({ preventScroll: true });
        }}
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          const to = stepKey(e.key, ply, sans.length);
          if (to === undefined) return;
          e.preventDefault();
          go(to);
        }}
      >
        {player(game.black, clocks.b, ply === sans.length ? (game.result ?? '').replaceAll('1/2', '½').replace('-', '–') : '')}
        <div className="lv-board-eval">
          <EvalBar score={score} busy={!!analysis.state?.local} />
          <div className="lv-board">
            <Board fen={pos.fen} orientation="w" movable={null} lastMove={pos.lastMove} shapes={best ? [{ orig: best.slice(0, 2) as never, dest: best.slice(2, 4) as never, brush: 'green' }] : []} />
          </div>
        </div>
        {player(game.white, clocks.w, moveLabel(sans, ply))}
        <div className="lv-nav" role="group" aria-label="Move through the game">
          <button onClick={() => go(0)} aria-label="First move">«</button>
          <button onClick={() => go(Math.max(0, ply - 1))} aria-label="Previous move">‹</button>
          <button onClick={() => go(Math.min(sans.length, ply + 1))} aria-label="Next move">›</button>
          <button onClick={() => go(sans.length)} aria-label="Last move">»</button>
          <a className="lv-review-link" {...reviewLink(game.id)}>
            Review the game →
          </a>
        </div>
        <div className="lv-switches">
          <label>
            <input type="checkbox" checked={engineOn} onChange={(e) => setEngineOn(e.target.checked)} /> Engine
          </label>
          <label>
            <input type="checkbox" checked={arrowOn} onChange={(e) => setArrowOn(e.target.checked)} disabled={!engineOn} /> Best move arrow
          </label>
          {engineOn && (analysis.state?.needsLocal || !!analysis.state?.capped) && !analysis.state?.local && (
            <button className="lv-chip-btn" onClick={analysis.startLocal}>
              Analyse in this browser (2 MB)
            </button>
          )}
          {analysis.state?.local && <span className="lv-muted-text">Analysing…</span>}
        </div>
      </div>
    </section>
  );
}

function Openings({ games }: { games: LiveGame[] }) {
  const st = useMemo(() => matchStats(games), [games]);
  const once = st.openings.filter((o) => o.count === 1).map((o) => o.name);
  const counts = (rows: Count[]) => (
    <ul className="lv-counts">
      {rows.map((r) => (
        <li key={r.name}>
          <span>{r.name}</span>
          <span className="mono">{r.count}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="lv-card lv-stats" aria-labelledby="lv-stats-h">
      <h2 id="lv-stats-h">Openings and length</h2>
      <ul className="lv-tiles">
        <li>
          <strong>{st.average}</strong> moves on average
        </li>
        <li>
          <strong>{st.shortest.moves}</strong> in the shortest, game {st.shortest.id}
        </li>
        <li>
          <strong>{st.longest.moves}</strong> in the longest, game {st.longest.id}
        </li>
      </ul>
      <div className="lv-two">
        <div>
          <h3>Openings</h3>
          {counts(st.openings.filter((o) => o.count > 1))}
        </div>
        <div>
          <h3>First moves</h3>
          {counts(st.firstMoves)}
        </div>
      </div>
      {once.length > 0 && <p className="lv-muted">Once each: {once.join(', ')}.</p>}
    </section>
  );
}

function Leaderboard({ leaders }: { leaders: api.Leader[] }) {
  return (
    <section className="lv-card" aria-labelledby="lv-lb-h">
      <h2 id="lv-lb-h">Leaderboard</h2>
      <p className="lv-muted">1 point for a correct call, 2 if fewer than a third of voters made it, and 3 for picking the match winner.</p>
      <ol className="lv-leaders">
        {leaders.map((l, i) => (
          <li key={l.username}>
            <span className="mono rank">{i + 1}</span>
            <span className="who">{l.username}</span>
            <span className="mono">{l.points}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What was written during the match. It can be read and reported, and an admin can hide it. */
function Chat({
  games,
  messages,
  reactions,
  me,
  notice,
  onShow,
  onReport,
  onHide,
  onBan,
}: {
  games: LiveGame[];
  messages: Message[];
  reactions: Reaction[];
  me: Me | null;
  notice: string;
  /** Shows the position a message was written at. */
  onShow: (id: number, ply: number) => void;
  onReport: (messageId: number) => void;
  onHide: (id: number) => void;
  onBan: (lichessId: string) => void;
}) {
  const chips = useMemo(() => reactionsByMessage(reactions, me?.id), [reactions, me?.id]);
  const sans = useMemo(() => new Map(games.map((g) => [g.id, pgnSans(g.pgn)])), [games]);
  const [reporting, setReporting] = useState<number | null>(null);
  return (
    <section className="lv-card" aria-labelledby="lv-chat-h">
      <h2 id="lv-chat-h">Match chat</h2>
      <p className="lv-muted">Written during the match. Press a move to see it on the board.</p>
      <ul className="lv-lines">
        {messages.map((m) => {
          const moves = sans.get(m.game_id ?? 0);
          return (
            <li key={m.id} className={`lv-line${m.lichess_id === me?.id ? ' own' : mentions(m.body, me?.username) ? ' mentioned' : ''}`}>
              {moves && (
                <button className="tag" onClick={() => onShow(m.game_id!, m.ply)}>
                  Game {m.game_id}, {moveLabel(moves, m.ply)}
                </button>
              )}
              <span className="time">{new Date(m.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              <span className="nick">{m.username}</span>
              <span className="text">
                {segments(m.body).map((seg, i) =>
                  seg.mention ? (
                    <strong key={i} className={seg.mention === me?.username.toLowerCase() ? 'at me' : 'at'}>
                      {seg.text}
                    </strong>
                  ) : (
                    <span key={i}>{seg.text}</span>
                  ),
                )}
                {(chips.get(m.id) ?? []).map((c) => (
                  <span key={c.glyph} role="img" className={`chip${c.mine ? ' mine' : ''}`} title={GLYPH_MEANING[c.glyph]} aria-label={`${GLYPH_MEANING[c.glyph]}: ${c.count}`}>
                    {c.glyph} {c.count}
                  </span>
                ))}
              </span>
              {me && m.lichess_id !== me.id && !me.admin && (
                <span className="mod">
                  {reporting === m.id ? (
                    <>
                      <button
                        onClick={() => {
                          onReport(m.id);
                          setReporting(null);
                        }}
                      >
                        confirm report
                      </button>
                      <button onClick={() => setReporting(null)}>cancel</button>
                    </>
                  ) : (
                    <button className="quiet" onClick={() => setReporting(m.id)} aria-label={`Report message from ${m.username}`}>
                      report
                    </button>
                  )}
                </span>
              )}
              {me?.admin && (
                <span className="mod">
                  <button onClick={() => onHide(m.id)}>hide</button>
                  <button onClick={() => onBan(m.lichess_id)}>ban</button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {notice && (
        <p className="lv-notice" role="alert">
          {notice}
        </p>
      )}
    </section>
  );
}

function ModerationPanel({ problem, onChange }: { problem: (e: unknown) => string; onChange: () => void }) {
  const [winner, setWinner] = useState<Finalist | null>(null);
  const [list, setList] = useState<api.ReportedMessage[] | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    api.loadMatchWinner().then(setWinner, () => {});
  }, []);
  const attempt = async (fn: () => Promise<unknown>) => {
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setNotice(problem(e));
    }
  };
  const load = async () => setList((await api.adminReports()).messages);
  // Hiding, restoring and banning change what the chat shows too.
  const moderate = (fn: () => Promise<unknown>) =>
    attempt(async () => {
      await fn();
      onChange();
      await load();
    });
  return (
    <section className="lv-card lv-admin" aria-labelledby="lv-mod-h">
      <h2 id="lv-mod-h">Moderation and result</h2>
      <div className="lv-form">
        <button className="btn small" onClick={() => attempt(load)}>
          {list ? 'Refresh reports' : 'Show reported messages'}
        </button>
        <label className="lv-input" style={{ flex: '0 1 280px' }}>
          <span className="sr-only">Match winner</span>
          <select
            value={winner ?? ''}
            onChange={(e) => {
              const w = (e.target.value || null) as Finalist | null;
              attempt(async () => {
                await api.adminMatchWinner(w);
                setWinner(w);
                onChange();
              });
            }}
          >
            <option value="">Match winner: not decided</option>
            <option value="gukesh">Match winner: Gukesh</option>
            <option value="sindarov">Match winner: Sindarov</option>
          </select>
        </label>
      </div>
      {notice && (
        <p className="lv-notice" role="alert">
          {notice}
        </p>
      )}
      {list && (list.length ? (
        <ul className="lv-reports">
          {list.map((m) => (
            <li key={m.id}>
              <span className="mono">{m.username}</span> <span>{m.body}</span>
              <span className="lv-muted small">
                {' '}
                · {m.reports.length} {m.reports.length === 1 ? 'report' : 'reports'}
                {m.hidden ? ' · hidden' : ''}
              </span>
              <span className="lv-report-actions">
                {!m.hidden && <button className="lv-link" onClick={() => moderate(() => api.adminHide(m.id))}>Hide</button>}
                <button className="lv-link" onClick={() => moderate(() => api.adminDismiss(m.id))}>{m.hidden ? 'Restore' : 'Dismiss'}</button>
                <button className="lv-link" onClick={() => moderate(() => api.adminBan(m.lichess_id))}>Ban {m.username}</button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="lv-muted">No reports. Lovely crowd.</p>
      ))}
    </section>
  );
}

/** The way back to what you left here. The login is only for that: the menu it opens is in the top bar. */
function Took({ me, problem, said, onPrivacy }: { me: Me | null; problem: (e: unknown) => string; said: string; onPrivacy: () => void }) {
  const [failure, setFailure] = useState('');
  const notice = failure || said;
  return (
    <div className="lv-foot">
      {!me && (
        <p>
          Took part?{' '}
          <button className="lv-link" onClick={() => login().catch((e) => setFailure(problem(e)))}>
            Log in with Lichess
          </button>{' '}
          to download or delete your data.
        </p>
      )}
      {notice && (
        <p className="lv-notice" role="alert">
          {notice}
        </p>
      )}
      <p>
        <button className="lv-link" onClick={onPrivacy}>
          What we store
        </button>
        . Not affiliated with FIDE.
      </p>
    </div>
  );
}

function SparCard({ onScouted, presets }: { onScouted: (o: Opponent) => void; presets: PresetId[] }) {
  const [site, setSite] = useState<'chess.com' | 'lichess'>('chess.com');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setError('');
    setBusy('Reading games…');
    try {
      onScouted(await scout(site, name.trim(), { onProgress: setBusy }));
    } catch (err) {
      setError(whyNotRead(err));
    } finally {
      setBusy('');
    }
  }

  async function preset(id: PresetId) {
    setError('');
    setBusy(`Loading ${NAMES[id]}…`);
    try {
      onScouted(await loadPreset(id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  return (
    <section id="spar" className="lv-card lv-hero blue" aria-labelledby="lv-spar-h">
      <h2 id="lv-spar-h">Play against anyone</h2>
      <p>Type any chess.com or Lichess username. The bot opens the way that person does in their public games, then plays on like a human of their rating.</p>
      <form className="lv-form" onSubmit={go}>
        <div className="seg" role="group" aria-label="Site">
          {(['chess.com', 'lichess'] as const).map((s) => (
            <button type="button" key={s} aria-pressed={site === s} onClick={() => setSite(s)}>
              {s === 'lichess' ? 'Lichess' : s}
            </button>
          ))}
        </div>
        <label className="lv-input">
          <span className="sr-only">Username</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Any username" autoComplete="off" spellCheck={false} />
        </label>
        <button className="btn primary" disabled={!!busy}>
          {busy || 'Scout and spar'}
        </button>
      </form>
      <p className="sr-only" role="status">
        {busy}
      </p>
      {error && (
        <p className="lv-notice" role="alert">
          {error}
        </p>
      )}
      <div className="lv-chips">
        <span className="lv-muted">Or try</span>
        <button className="lv-chip-btn" onClick={() => onScouted(demoOpponent())}>
          the demo player
        </button>
        {presets.map((id) => (
          <button key={id} className="lv-chip-btn" disabled={!!busy} onClick={() => preset(id)}>
            {NAMES[id]}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A drawn stand-in for a portrait: initials, the flag's colours and the country code. No photos, so no photo rights. */
function PlayerMark({ tone, initials, country, label, bands }: { tone: 'gold' | 'blue'; initials: string; country: string; label: string; bands: string[] }) {
  return (
    <div className={`lv-mark ${tone}`} role="img" aria-label={label}>
      <span className="lv-mark-badge">{initials}</span>
      <span className="lv-mark-flag">
        {bands.map((c) => (
          <i key={c} style={{ background: c }} />
        ))}
      </span>
      <span className="lv-mark-country">{country}</span>
    </div>
  );
}
