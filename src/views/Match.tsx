import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Board } from '../components/Board';
import { sansToUcis } from '../lib/chess';
import { MAIA_ELO_MAX } from '../lib/maia';
import { demoOpponent, scout, type Opponent } from '../lib/opponent';
import { availablePresets, bookExit, loadPreset, type PresetId } from '../lib/presets';
import { SourceError } from '../lib/sources';
import * as api from '../live/api';
import { completeLogin, getToken, isOAuthReturn, login, logout } from '../live/lichessAuth';
import { championOf, clocksAt, countdown, pointsFor, fmtScore, isOpen, loadState, matchScore, moveLabel, nextGame, percentages, positionAt, sanMoves, stepKey, winnerOf } from '../live/match';
import { NAMES, type Finalist, type LiveGame, type Me, type Message, type Pick, type SyncSettings } from '../live/types';
import type { Color } from '../lib/types';
import type { GameSettings } from './Game';
import { canvasBlob, drawCard, loadCardFonts, shareText, shareUrl, xIntent, type CardData } from '../live/share';
import { buildIcs, downloadIcs } from '../live/calendar';
import { matchLang } from '../live/routes';
import { matchStats } from '../live/stats';
import { GLYPHS, GLYPH_MEANING, mentions, reactionsByMessage, segments, type Glyph, type Reaction } from '../live/chat';
import { CallCell, PlayerName, PREF, useStoredFlag } from '../live/bits';
import { EvalBar } from '../live/EvalBar';
import { useAnalysis } from '../live/useAnalysis';
import { openingLine, repertoireLine, reviewHash, reviewIdFrom } from '../live/review';
import type { ReviewActions } from './GameReview';
import type { LibraryStart } from './Library';
import '../live/live.css';

// The review page loads only when a game is opened.
const GameReview = lazy(() => import('./GameReview'));

const FONTS = 'https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@600;800&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap';
const PICKS: { pick: Pick; label: string }[] = [
  { pick: 'gukesh', label: 'Gukesh wins' },
  { pick: 'draw', label: 'Draw' },
  { pick: 'sindarov', label: 'Sindarov wins' },
];
const PAWN =
  'M-50,0 L-50,-12 Q-50,-18 -44,-18 L44,-18 Q50,-18 50,-12 L50,0 Z M-34,-18 C-30,-50 -22,-74 -14,-96 L14,-96 C22,-74 30,-50 34,-18 Z M-30,-100 Q-30,-108 -22,-108 L22,-108 Q30,-108 30,-100 Q30,-94 22,-94 L-22,-94 Q-30,-94 -30,-100 Z M-12,-108 L12,-108 L10,-116 L-10,-116 Z M-24,-132 a24,24 0 1,0 48,0 a24,24 0 1,0 -48,0 Z';

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function Match({
  onScouted,
  onSpar,
  onPrivacy,
  onLibrary,
}: {
  onScouted: (o: Opponent) => void;
  onSpar: (o: Opponent, settings: GameSettings, startUcis: string[]) => void;
  onPrivacy: () => void;
  /** "Train this opening" and "Add to my repertoire" from the review page. */
  onLibrary: (start: LibraryStart) => void;
}) {
  const [games, setGames] = useState<LiveGame[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [matchTally, setMatchTally] = useState<Partial<Record<Finalist, number>>>({});
  const [matchWinner, setMatchWinner] = useState<Finalist | null>(null);
  // The login control lives in the app's top bar, in a slot App renders on the match view.
  const [accountSlot, setAccountSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setAccountSlot(document.getElementById('topbar-account')), []);
  const [tally, setTally] = useState<Record<number, Partial<Record<Pick, number>>>>({});
  const [leaders, setLeaders] = useState<{ username: string; points: number; correct: number }[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const [offline, setOffline] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Bumped by "Try again" to fetch the games and messages once more.
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const [presets, setPresets] = useState<PresetId[]>([]);

  useEffect(() => {
    availablePresets().then(setPresets);
  }, []);
  const [sparRow, setSparRow] = useState<number | null>(null);
  const now = useNow();

  useEffect(() => {
    if (document.querySelector(`link[href="${FONTS}"]`)) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = FONTS;
    document.head.appendChild(l);
  }, []);

  const refreshMe = useCallback(async () => {
    if (!getToken()) return setMe(null);
    try {
      setMe(await api.whoami());
    } catch (e) {
      setNotice((e as Error).message);
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (isOAuthReturn()) {
        try {
          await completeLogin();
        } catch (e) {
          setNotice((e as Error).message);
        }
      }
      refreshMe();
    })();
  }, [refreshMe]);

  const refreshStats = useCallback(() => {
    api.loadTally().then(setTally).catch(() => {});
    api.loadMatchTally().then(setMatchTally).catch(() => {});
    api.loadMatchWinner().then(setMatchWinner).catch(() => {});
    api.loadLeaderboard().then(setLeaders).catch(() => {});
  }, []);

  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setOffline(false);
    setLoaded(false);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), 12_000);
    });
    Promise.race([Promise.all([api.loadGames(), api.loadMessages()]), timeout])
      .then(([g, m]) => {
        if (!current) return;
        setGames(g);
        setMessages(m);
        if (!g.length) setOffline(true);
      })
      .catch(() => current && setOffline(true))
      .finally(() => {
        clearTimeout(timer);
        if (current) setLoaded(true);
      });
    api.loadReactions().then((r) => current && setReactions(r)).catch(() => {});
    if (attempt) refreshStats();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [attempt, refreshStats]);
  const status = loadState(loaded, offline);
  const failedNote = (
    <div className="lv-notice lv-failed" role="alert">
      <p>The match data could not be fetched. Check your connection and try again.</p>
      <button className="lv-btn ghost" onClick={() => setAttempt((n) => n + 1)}>
        Try again
      </button>
    </div>
  );

  useEffect(() => {
    refreshStats();
    const poll = setInterval(refreshStats, 20_000);
    const ch = api.supabase
      .channel('match-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, (p) => {
        const g = p.new as LiveGame;
        setGames((gs) => gs.map((x) => (x.id === g.id ? g : x)));
        refreshStats();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => {
        setMessages((ms) => [...ms, p.new as Message].slice(-500));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'reactions' }, (p) => {
        setReactions((rs) => [...rs, p.new as Reaction]);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'reactions' }, (p) => {
        const o = p.old as Partial<Reaction>;
        setReactions((rs) => {
          const i = rs.findIndex((r) => r.message_id === o.message_id && r.lichess_id === o.lichess_id && r.glyph === o.glyph);
          return i < 0 ? rs : [...rs.slice(0, i), ...rs.slice(i + 1)];
        });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, (p) => {
        const m = p.new as Message & { hidden: boolean };
        if (m.hidden) setMessages((ms) => ms.filter((x) => x.id !== m.id));
      })
      .subscribe();
    return () => {
      clearInterval(poll);
      api.supabase.removeChannel(ch);
    };
  }, [refreshStats]);

  const score = matchScore(games);
  const next = nextGame(games, now);
  const played = games.filter((g) => g.status === 'finished').length;
  const champion = championOf(score, matchWinner);
  const live = games.find((g) => g.status === 'live') ?? null;

  // Start a sparring game from a match game: the moves up to where it left the bot's pre-match book
  // (at most SPAR_START_CAP plies), against the bot of whoever had the other colour.
  const sparOpening = async (g: LiveGame, you: Color) => {
    const bot = you === 'w' ? g.black : g.white;
    if (!bot) return;
    try {
      setNotice('');
      const ucis = sansToUcis(sanMoves(g.pgn));
      const [before, withMatch] = await Promise.all([loadPreset(bot), loadPreset(bot, games)]);
      const n = bookExit(before.book, you === 'w' ? 'b' : 'w', ucis);
      onSpar(withMatch, { you, elo: MAIA_ELO_MAX, yourElo: 1500, useBook: true }, ucis.slice(0, n));
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  const account =
    accountSlot &&
        createPortal(
          <AccountMenu
            me={me}
            onLogout={async () => {
              await logout();
              setMe(null);
            }}
            onDownload={() =>
              guard(async () => {
                const data = await api.myData();
                const a = document.createElement('a');
                a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
                a.download = `shadowbook-${me!.username}.json`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              })
            }
            onDelete={() =>
              guard(async () => {
                await api.deleteMe();
                await logout();
                setMe(null);
                setNotice('Your account and everything in it has been deleted.');
                refreshStats();
              })
            }
            onPrivacy={onPrivacy}
          />,
          accountSlot,
        );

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
  };
  const leaveReview = () => {
    // Back to the hub the way we came, so Forward still works; a review opened from a link replaces itself.
    if ((history.state as { fromHub?: boolean } | null)?.fromHub) history.back();
    else {
      history.replaceState(null, '', `${location.pathname}${location.search}`);
      setReviewId(null);
    }
  };

  const reviewActions: ReviewActions = {
    onBack: leaveReview,
    onSparOpening: sparOpening,
    onSparFrom: async (g, ucis, bot) => {
      try {
        setNotice('');
        const you: Color = g.white === bot ? 'b' : 'w';
        onSpar(await loadPreset(bot, games), { you, elo: MAIA_ELO_MAX, yourElo: 1500, useBook: true }, ucis);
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
            return bookExit((await loadPreset(bot)).book, c, ucis);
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
    return (
      <div className="live">
        {account}
        {notice && (
          <p className="lv-notice" role="alert">
            {notice}
          </p>
        )}
        {g ? (
          <Suspense fallback={<p className="lv-muted">Opening the game…</p>}>
            <GameReview game={g} tally={tally[g.id] ?? {}} presets={presets} actions={reviewActions} />
          </Suspense>
        ) : (
          <div className="lv-card">
            {status === 'failed' ? (
              failedNote
            ) : (
              <p className="lv-muted" role="status">
                {status === 'loading' ? 'Loading the game…' : `There is no game ${reviewId} yet.`}
              </p>
            )}
            <button className="lv-link" onClick={leaveReview}>
              ← Match hub
            </button>
          </div>
        )}
      </div>
    );
  }

  const guard = async (fn: () => Promise<unknown>) => {
    if (!getToken()) return login();
    try {
      setNotice('');
      await fn();
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  return (
    <div className="live">
      <section className="lv-banner" aria-label="Match">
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
        {champion && (
          <div className={`lv-champion ${champion === 'gukesh' ? 'gold' : 'blue'}`} role="status">
            <p className="lv-champion-eyebrow">New world champion</p>
            <p className="lv-champion-name">{NAMES[champion]}</p>
          </div>
        )}
        <div className="lv-side lv-left">
          <p className="lv-eyebrow">Geneva · {next ? `${next.label} next` : played ? `${played} of 14 played` : '14 games'}</p>
          <h1 className="lv-name gold">Gukesh</h1>
          <PlayerMark tone="gold" initials="GD" country="IND" label="Gukesh Dommaraju, India" bands={['#ff9933', '#ffffff', '#138808']} />
          <span className="lv-score">{status === 'ready' ? fmtScore(score.gukesh) : '–'}</span>
        </div>
        <div className="lv-side lv-right">
          <p className="lv-eyebrow">World Championship 2026</p>
          <h1 className="lv-name blue">Sindarov</h1>
          <PlayerMark tone="blue" initials="JS" country="UZB" label="Javokhir Sindarov, Uzbekistan" bands={['#0099b5', '#ffffff', '#1eb53a']} />
          <span className="lv-score">{status === 'ready' ? fmtScore(score.sindarov) : '–'}</span>
        </div>
        <div className="lv-cta">
          <a className="lv-btn gold" href="#predict">
            {next ? `Predict ${next.label.toLowerCase()}` : 'Predictions'}
          </a>
          <a className="lv-btn ghost" href="#spar">
            Play against anyone
          </a>
        </div>
      </section>

      <ol className="lv-strip" aria-label="Game results">
        {games.map((g) => {
          const w = winnerOf(g);
          const cls = g.status === 'finished' ? (w === 'draw' ? 'd' : w === 'gukesh' ? 'g' : 's') : g.status === 'live' ? 'live' : g.id === next?.id ? 'next' : '';
          const label = g.status === 'finished' ? (w === 'draw' ? '½' : w === 'gukesh' ? 'G' : 'S') : String(g.id);
          const aria = `${g.label}: ${g.status === 'finished' ? (w === 'draw' ? 'draw' : `${NAMES[w as 'gukesh']} won`) : g.status}`;
          return (
            <li key={g.id} className={cls}>
              {g.status === 'scheduled' ? (
                <span aria-label={aria}>{label}</span>
              ) : (
                <a href={reviewHash(g.id)} onClick={openReview(g.id)} aria-label={`${aria}. Review the game`}>
                  {label}
                </a>
              )}
            </li>
          );
        })}
      </ol>

      {status === 'failed' && failedNote}
      {status === 'ready' && played === 0 && <BeforeTheMatch />}

      {notice && (
        <p className="lv-notice" role="alert">
          {notice}
        </p>
      )}

      {account}
      {!me && (
        <p className="lv-account">
          Guests can follow everything. Log in with Lichess at the top right to predict and chat.{' '}
          <button className="lv-link" onClick={onPrivacy}>
            What we store
          </button>
        </p>
      )}

      <CalledIt games={games} me={me} tally={tally} />

      <div className="lv-pair">
        <PredictCard loaded={loaded && !offline} game={next} tally={next ? tally[next.id] : undefined} me={me} now={now} onPick={(p) => guard(async () => { await api.predict(next!.id, p); await refreshMe(); refreshStats(); })} />
        <SparCard onScouted={onScouted} games={games} presets={presets} />
      </div>

      <MatchWinnerCard
        games={games}
        tally={matchTally}
        winner={matchWinner}
        me={me}
        now={now}
        onPick={(p) =>
          guard(async () => {
            await api.predictMatch(p);
            await refreshMe();
            api.loadMatchTally().then(setMatchTally);
          })
        }
      />

      <LiveRoom
        games={games}
        live={live}
        messages={messages}
        reactions={reactions}
        onReport={(id) => guard(async () => { await api.report(id); setNotice('Thanks. The report was sent to the moderators.'); })}
        onReact={(id, glyph) =>
          guard(async () => {
            const { on } = await api.react(id, glyph);
            // Optimistic for the reactor; realtime brings everyone else's.
            setReactions((rs) => {
              const mine = (r: Reaction) => r.message_id === id && r.lichess_id === me?.id && r.glyph === glyph;
              if (on) return rs.some(mine) ? rs : [...rs, { message_id: id, lichess_id: me!.id, glyph }];
              return rs.filter((r) => !mine(r));
            });
          })
        }
        reviewLink={(id) => ({ href: reviewHash(id), onClick: openReview(id) })}
        me={me} onPost={(gid, ply, body) => guard(() => api.post(gid, ply, body))} onHide={(id) => guard(() => api.adminHide(id))} onBan={(id) => guard(() => api.adminBan(id))} />

      <StatsSection games={games} tally={tally} me={me} />

      <section className="lv-card lv-games" aria-labelledby="lv-games-h">
        <div className="lv-head">
          <h2 id="lv-games-h">Game summaries</h2>
          <RemindButton games={games.filter((g) => g.status === 'scheduled')} label="Add all games to my calendar" file="shadowbook-world-championship.ics" />
        </div>
        <div className="lv-scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>White</th>
                <th>Result</th>
                <th className="op">Opening</th>
                <th>Community call</th>
                <th className="spar">Spar</th>
              </tr>
            </thead>
            <tbody>
              {games.map((g) => {
                const w = winnerOf(g);
                const opening = g.opening ?? '–';
                const canSpar = g.status !== 'scheduled' && !!g.pgn && !!g.white && !!g.black && presets.includes(g.white) && presets.includes(g.black);
                const spar = !canSpar ? (
                  '–'
                ) : sparRow === g.id ? (
                  <span className="lv-chips">
                    <button className="lv-chip-btn" onClick={() => sparOpening(g, 'w')} title={`You play White against ${NAMES[g.black!]}’s bot`}>
                      as White
                    </button>
                    <button className="lv-chip-btn" onClick={() => sparOpening(g, 'b')} title={`You play Black against ${NAMES[g.white!]}’s bot`}>
                      as Black
                    </button>
                  </span>
                ) : (
                  <button className="lv-chip-btn" onClick={() => setSparRow(g.id)}>
                    Spar this opening
                  </button>
                );
                const underRow = !!g.opening || canSpar;
                return (
                  <Fragment key={g.id}>
                    <tr className={underRow ? 'has-op' : undefined}>
                      <td className="mono">
                        {g.status === 'scheduled' ? (
                          g.id
                        ) : (
                          <a className="lv-review-link" href={reviewHash(g.id)} onClick={openReview(g.id)} aria-label={`Review ${g.label}`}>
                            {g.id}
                          </a>
                        )}
                      </td>
                      <td>{g.white ? <PlayerName who={g.white} /> : '–'}</td>
                      <td>
                        {g.status === 'finished' ? (
                          w === 'draw' ? (
                            <strong className="lv-pname">Draw</strong>
                          ) : w ? (
                            <>
                              <PlayerName who={w} /> won
                            </>
                          ) : (
                            g.result
                          )
                        ) : g.status === 'live' ? (
                          'Live now'
                        ) : g.starts_at ? (
                          new Date(g.starts_at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                        ) : (
                          'Scheduled'
                        )}
                      </td>
                      <td className="op">{opening}</td>
                      <td>
                        <CallCell votes={tally[g.id] ?? {}} />
                      </td>
                      <td className="spar">
                        {spar}
                      </td>
                    </tr>
                    {/* Narrow screens: the opening on its own line under the row, with the Spar button on the right. */}
                    {underRow && (
                      <tr className="lv-op-row">
                        <td />
                        <td colSpan={5}>
                          <div className="lv-op-line">
                            <span aria-hidden="true">{g.opening}</span>
                            {spar}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="lv-card" aria-labelledby="lv-lb-h">
        <h2 id="lv-lb-h">Leaderboard</h2>
        <p className="lv-muted">1 point per correct call, 2 when fewer than a third of voters saw it coming.</p>
        {leaders.length ? (
          <ol className="lv-leaders">
            {leaders.map((l, i) => (
              <li key={l.username}>
                <span className="mono rank">{i + 1}</span>
                <span className="who">{l.username}</span>
                <span className="mono">{l.points}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="lv-muted">The table fills up after game 1.</p>
        )}
      </section>


      {me?.admin && <ModerationPanel guard={guard} winner={matchWinner} onWinner={setMatchWinner} />}
      {me?.admin && <SyncPanel guard={guard} />}
      {me?.admin && <AdminPanel games={games} onSave={(id, patch) => guard(() => api.adminGame(id, patch))} />}

      <p className="lv-foot">
        No money, only points. Be kind on the board. Not affiliated with FIDE.{' '}
        <button className="lv-link" onClick={onPrivacy}>
          Privacy
        </button>
      </p>
    </div>
  );
}

function PredictCard({ loaded, game, tally, me, now, onPick }: { loaded: boolean; game: LiveGame | null; tally?: Partial<Record<Pick, number>>; me: Me | null; now: number; onPick: (p: Pick) => void }) {
  const pct = percentages(tally ?? {});
  const total = (tally?.gukesh ?? 0) + (tally?.draw ?? 0) + (tally?.sindarov ?? 0);
  const mine = game && me?.predictions.find((p) => p.game_id === game.id)?.pick;
  return (
    <section id="predict" className="lv-card lv-hero gold" aria-labelledby="lv-pred-h">
      <div className="lv-head">
        <h2 id="lv-pred-h">{game ? `Predict ${game.label.toLowerCase()}` : loaded ? 'Predictions closed' : 'Predict the games'}</h2>
        {game?.starts_at && isOpen(game, now) && (
          <span className="mono">
            locks in <strong className="gold">{countdown(new Date(game.starts_at).getTime() - now)}</strong>
          </span>
        )}
      </div>
      {game?.starts_at && isOpen(game, now) && <RemindButton games={[game]} label={`Remind me before ${game.label.toLowerCase()}`} file={`shadowbook-game-${game.id}.ics`} />}
      {game ? (
        <div className="lv-picks" role="group" aria-label="Your prediction">
          {PICKS.map(({ pick, label }) => (
            <button key={pick} className={`lv-pick ${pick}${mine === pick ? ' mine' : ''}`} aria-pressed={mine === pick} onClick={() => onPick(pick)}>
              <span className="lv-bar" style={{ width: `${pct[pick]}%` }} aria-hidden="true" />
              <span className="lbl">
                {label}
                {mine === pick && ' · your call'}
              </span>
              <span className="mono">{pct[pick]}%</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="lv-muted">{loaded ? 'The next game opens for predictions as soon as the current one ends.' : 'Call every game: Gukesh, draw or Sindarov. Voting opens when the match hub is online.'}</p>
      )}
      {game && mine && <ShareCall data={{ game: game.id, pick: mine, pct }} label="Share your call" />}
      <p className="lv-muted">
        {total.toLocaleString()} predictions · Locks when the game starts. {me ? 'You can change your call until then.' : 'Log in with Lichess to vote.'}
      </p>
    </section>
  );
}

function SparCard({ onScouted, games, presets }: { onScouted: (o: Opponent) => void; games: LiveGame[]; presets: PresetId[] }) {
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
      setError(err instanceof SourceError ? err.message : 'Something went wrong while reading the games.');
    } finally {
      setBusy('');
    }
  }

  async function preset(id: PresetId) {
    setError('');
    setBusy(`Loading ${NAMES[id]}…`);
    try {
      onScouted(await loadPreset(id, games));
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
        <div className="lv-seg" role="group" aria-label="Site">
          {(['chess.com', 'lichess'] as const).map((s) => (
            <button type="button" key={s} aria-pressed={site === s} className={site === s ? 'on' : ''} onClick={() => setSite(s)}>
              {s === 'lichess' ? 'Lichess' : s}
            </button>
          ))}
        </div>
        <label className="lv-input">
          <span className="sr-only">Username</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Any username" autoComplete="off" spellCheck={false} />
        </label>
        <button className="lv-btn gold" disabled={!!busy}>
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

function LiveRoom({
  games,
  live,
  messages,
  reactions,
  onReact,
  onReport,
  me,
  onPost,
  onHide,
  onBan,
  reviewLink,
}: {
  reviewLink: (id: number) => { href: string; onClick: (e: React.MouseEvent) => void };
  games: LiveGame[];
  live: LiveGame | null;
  messages: Message[];
  reactions: Reaction[];
  onReact: (messageId: number, glyph: Glyph) => void;
  onReport: (messageId: number) => void;
  me: Me | null;
  onPost: (gameId: number | null, ply: number, body: string) => Promise<void>;
  onHide: (id: number) => void;
  onBan: (lichessId: string) => void;
}) {
  const started = games.filter((g) => g.status !== 'scheduled' || g.pgn);
  const defaultChannel = live?.id ?? started.at(-1)?.id ?? null;
  const [channel, setChannel] = useState<number | null | undefined>(undefined);
  const active = channel === undefined ? defaultChannel : channel;
  const game = games.find((g) => g.id === active) ?? null;
  const sans = useMemo(() => sanMoves(game?.pgn ?? ''), [game?.pgn]);
  const [pinned, setPinned] = useState<number | null>(null);
  const boardArea = useRef<HTMLDivElement>(null);
  const ply = pinned ?? sans.length;
  // Evaluation beside the board: the broadcast's and the cloud's; Stockfish only after "Analyse in this browser".
  const [engineOn, setEngineOn] = useStoredFlag(PREF.engine, true);
  const [arrowLive, setArrowLive] = useStoredFlag(PREF.arrowLive, false);
  const [arrowDone, setArrowDone] = useStoredFlag(PREF.arrowFinished, true);
  const isLive = game?.status === 'live';
  const [arrowOn, setArrowOn] = isLive ? [arrowLive, setArrowLive] : [arrowDone, setArrowDone];
  const analysis = useAnalysis(game?.id ?? null, game?.pgn ?? '', ply, { engineOn, autoLocal: false });
  const shownEval = analysis.state?.evals[ply];
  const best = engineOn && arrowOn ? shownEval?.best : undefined;
  const pos = positionAt(sans, ply);
  const clocks = clocksAt(game?.pgn ?? '', ply);
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const shown = messages.filter((m) => m.game_id === active);
  const chips = useMemo(() => reactionsByMessage(reactions, me?.id), [reactions, me?.id]);
  const [picker, setPicker] = useState<number | null>(null);
  const [reporting, setReporting] = useState<number | null>(null);

  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown.length, active]);

  const channels: { id: number | null; name: string; live?: boolean }[] = [{ id: null, name: '#match' }, ...started.map((g) => ({ id: g.id, name: `#game-${g.id}`, live: g.status === 'live' }))];
  const white = game?.white ? NAMES[game.white] : 'White';
  const black = game?.black ? NAMES[game.black] : 'Black';

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    await onPost(active, game ? sans.length : 0, text);
    setDraft('');
  }

  return (
    <section className="lv-room" aria-labelledby="lv-room-h">
      <div className="lv-boardcol">
        {game ? (
          // Keys only act while this area has focus: a click or tap on the board or its buttons gives it focus,
          // so the arrows never take over page scrolling or the chat input.
          <div
            ref={boardArea}
            className="lv-boardarea"
            tabIndex={-1}
            role="group"
            aria-label="Board. Left and right arrows step through the moves, Home and End jump to the start and end."
            aria-keyshortcuts="ArrowLeft ArrowRight Home End"
            onPointerDown={() => {
              if (!boardArea.current?.contains(document.activeElement)) boardArea.current?.focus({ preventScroll: true });
            }}
            onKeyDown={(e) => {
              if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
              const to = stepKey(e.key, ply, sans.length);
              if (to === undefined) return;
              e.preventDefault();
              // End is the same as the Last move / Follow live button.
              setPinned(e.key === 'End' ? null : to);
            }}
          >
            <div className="lv-player">
              <span className={game.black === 'gukesh' ? 'gold' : 'blue'}>{black}</span>
              <span className="mono">
                {clocks.b && <span className="lv-clock">{clocks.b}</span>} {game.status === 'live' ? 'LIVE' : game.result ?? ''}
              </span>
            </div>
            <div className="lv-board-eval">
              <EvalBar score={shownEval} busy={!!analysis.state?.local} />
              <div className="lv-board">
                <Board fen={pos.fen} orientation="w" movable={null} lastMove={pos.lastMove} shapes={best ? [{ orig: best.slice(0, 2) as never, dest: best.slice(2, 4) as never, brush: 'green' }] : []} />
              </div>
            </div>
            <div className="lv-player">
              <span className={game.white === 'gukesh' ? 'gold' : 'blue'}>{white}</span>
              <span className="mono">
                {clocks.w && <span className="lv-clock">{clocks.w}</span>} {moveLabel(sans, ply)}
              </span>
            </div>
            <div className="lv-nav" role="group" aria-label="Move through the game">
              <button onClick={() => setPinned(0)} aria-label="First move">«</button>
              <button onClick={() => setPinned(Math.max(0, ply - 1))} aria-label="Previous move">‹</button>
              <button onClick={() => setPinned(Math.min(sans.length, ply + 1))} aria-label="Next move">›</button>
              <button onClick={() => setPinned(null)} className={pinned === null ? 'on' : ''}>
                {game.status === 'live' ? 'Follow live' : 'Last move'}
              </button>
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
              <a className="lv-review-link grow-right" {...reviewLink(game.id)}>
                Review the game →
              </a>
            </div>
          </div>
        ) : (
          <div className="lv-empty">
            <p className="mono">The board comes alive when game 1 starts.</p>
            <p className="lv-muted">Every chat message is pinned to the move it was written at. Click a move tag to see the board at that moment.</p>
          </div>
        )}
      </div>

      <div className="lv-chat">
        <div className="lv-chat-top">
          <h2 id="lv-room-h">Match board</h2>
          <div role="tablist" aria-label="Channels" className="lv-tabs">
            {channels.map((c) => (
              <button
                key={c.name}
                role="tab"
                aria-selected={c.id === active}
                className={c.id === active ? 'on' : ''}
                onClick={() => {
                  setChannel(c.id);
                  setPinned(null);
                }}
              >
                {c.name}
                {c.live && <span className="dot" aria-label="live" />}
              </button>
            ))}
          </div>
        </div>
        <div className="lv-lines" ref={list} aria-live="polite">
          {shown.length === 0 && <p className="lv-line sys">No messages yet. Say something smart about the opening.</p>}
          {shown.map((m) => (
            <div
              key={m.id}
              className={`lv-line${m.ply === ply && game && pinned !== null ? ' hot' : ''}${m.lichess_id === me?.id ? ' own' : ''}${m.lichess_id !== me?.id && mentions(m.body, me?.username) ? ' mentioned' : ''}`}
            >
              {game && (
                <button className="tag" onClick={() => setPinned(m.ply)} title="Show the board at this move">
                  {moveLabel(sans, m.ply)}
                </button>
              )}
              <span className="time">{new Date(m.created_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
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
                  <button
                    key={c.glyph}
                    className={`chip${c.mine ? ' mine' : ''}`}
                    aria-pressed={c.mine}
                    aria-label={`${GLYPH_MEANING[c.glyph]}: ${c.count}`}
                    title={GLYPH_MEANING[c.glyph]}
                    onClick={() => onReact(m.id, c.glyph)}
                  >
                    {c.glyph} {c.count}
                  </button>
                ))}
                <button className="chip add" aria-label="React" aria-expanded={picker === m.id} onClick={() => setPicker(picker === m.id ? null : m.id)}>
                  +
                </button>
                {picker === m.id && (
                  <span className="picker" role="group" aria-label="Pick a reaction">
                    {GLYPHS.map((g) => (
                      <button
                        key={g}
                        title={GLYPH_MEANING[g]}
                        aria-label={GLYPH_MEANING[g]}
                        onClick={() => {
                          onReact(m.id, g);
                          setPicker(null);
                        }}
                      >
                        {g}
                      </button>
                    ))}
                  </span>
                )}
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
            </div>
          ))}
        </div>
        <form className="lv-send" onSubmit={send}>
          {game && <span className="tag">@ {moveLabel(sans, sans.length)}</span>}
          {me ? (
            <>
              <label className="lv-input grow">
                <span className="sr-only">Message</span>
                <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={500} placeholder={`Message ${channels.find((c) => c.id === active)?.name ?? ''}`} />
              </label>
              <button className="lv-btn gold small">Send</button>
            </>
          ) : (
            <>
              <span className="lv-muted grow">Guests can read. Log in to post.</span>
              <button type="button" className="lv-btn gold small" onClick={() => login()}>
                Log in with Lichess
              </button>
            </>
          )}
        </form>
      </div>
    </section>
  );
}

function AdminPanel({ games, onSave }: { games: LiveGame[]; onSave: (id: number, patch: Partial<LiveGame>) => void }) {
  const [id, setId] = useState(1);
  const g = games.find((x) => x.id === id);
  const [form, setForm] = useState<Partial<LiveGame>>({});
  useEffect(() => {
    if (g) setForm({ white: g.white, black: g.black, starts_at: g.starts_at, status: g.status, result: g.result, opening: g.opening, pgn: g.pgn });
  }, [g]);
  if (!g) return null;
  const set = (k: keyof LiveGame) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });
  const local = form.starts_at ? new Date(form.starts_at).toISOString().slice(0, 16) : '';
  return (
    <section className="lv-card lv-admin" aria-labelledby="lv-admin-h">
      <h2 id="lv-admin-h">Admin</h2>
      <div className="lv-admin-grid">
        <label>
          Game
          <select value={id} onChange={(e) => setId(Number(e.target.value))}>
            {games.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          White
          <select value={form.white ?? ''} onChange={(e) => setForm({ ...form, white: (e.target.value || null) as LiveGame['white'], black: e.target.value === 'gukesh' ? 'sindarov' : e.target.value === 'sindarov' ? 'gukesh' : null })}>
            <option value="">–</option>
            <option value="gukesh">Gukesh</option>
            <option value="sindarov">Sindarov</option>
          </select>
        </label>
        <label>
          Starts (UTC)
          <input type="datetime-local" value={local} onChange={(e) => setForm({ ...form, starts_at: e.target.value ? new Date(e.target.value + 'Z').toISOString() : null })} />
        </label>
        <label>
          Status
          <select value={form.status} onChange={set('status')}>
            <option value="scheduled">scheduled</option>
            <option value="live">live</option>
            <option value="finished">finished</option>
          </select>
        </label>
        <label>
          Result
          <select value={form.result ?? ''} onChange={set('result')}>
            <option value="">–</option>
            <option value="1-0">1-0</option>
            <option value="1/2-1/2">½-½</option>
            <option value="0-1">0-1</option>
          </select>
        </label>
        <label>
          Opening
          <input value={form.opening ?? ''} onChange={set('opening')} />
        </label>
      </div>
      <label className="lv-pgn">
        PGN (paste the moves so far; the board and move tags follow it)
        <textarea rows={4} value={form.pgn ?? ''} onChange={set('pgn')} />
      </label>
      <button className="lv-btn gold" onClick={() => onSave(id, form)}>
        Save {g.label}
      </button>
    </section>
  );
}

function SyncPanel({ guard }: { guard: (fn: () => Promise<unknown>) => Promise<unknown> }) {
  const [sync, setSync] = useState<SyncSettings | null>(null);
  const [link, setLink] = useState('');
  const [result, setResult] = useState('');
  const reload = useCallback(() => {
    api.loadSync().then((s) => {
      setSync(s);
      if (s?.broadcast_id) setLink((l) => l || s.broadcast_id || '');
    });
  }, []);
  useEffect(() => {
    reload();
    const t = setInterval(reload, 15_000);
    return () => clearInterval(t);
  }, [reload]);

  return (
    <section className="lv-card lv-admin" aria-labelledby="lv-sync-h">
      <h2 id="lv-sync-h">Live sync from Lichess</h2>
      <p className="lv-muted">
        Paste the Lichess broadcast link for the match. Every 30 seconds the hub then copies start times, colours, moves, clocks and results from it.
        You can still correct any game below; a game you mark finished is never reopened.
      </p>
      <div className="lv-form">
        <label className="lv-input">
          <span className="sr-only">Broadcast link</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://lichess.org/broadcast/<name>/<id>" />
        </label>
        <button className="lv-btn small gold" onClick={() => guard(async () => { await api.adminSyncSettings({ broadcast: link }); reload(); })}>
          Save link
        </button>
        <button
          className="lv-btn small ghost"
          aria-pressed={!!sync?.enabled}
          onClick={() => guard(async () => { await api.adminSyncSettings({ enabled: !sync?.enabled }); reload(); })}
        >
          {sync?.enabled ? 'Sync is on – turn off' : 'Turn sync on'}
        </button>
        <button className="lv-btn small ghost" onClick={() => guard(async () => { setResult((await api.adminSyncNow()).summary); reload(); })}>
          Sync now
        </button>
      </div>
      <p className="mono lv-muted">
        {sync ? (
          <>
            Broadcast: {sync.broadcast_id ?? 'none'} · {sync.enabled ? 'on' : 'off'} · last run {sync.last_run ? new Date(sync.last_run).toLocaleTimeString() : 'never'}
            {sync.last_summary && ` · ${sync.last_summary}`}
          </>
        ) : (
          'Sync table not found: run the broadcast_sync migration.'
        )}
      </p>
      {(sync?.last_error || result) && <p className="lv-notice">{sync?.last_error ? `Last error: ${sync.last_error}` : result}</p>}
    </section>
  );
}

/** "You called game N": shown for the latest finished game the user got right. */
function CalledIt({ games, me, tally }: { games: LiveGame[]; me: Me | null; tally: Record<number, Partial<Record<Pick, number>>> }) {
  if (!me) return null;
  const hit = [...games]
    .reverse()
    .find((g) => g.status === 'finished' && me.predictions.some((p) => p.game_id === g.id && p.pick === winnerOf(g)));
  if (!hit) return null;
  const pick = winnerOf(hit) as Pick;
  const pct = percentages(tally[hit.id] ?? {});
  const data: CardData = { game: hit.id, pick, pct, called: true, points: pointsFor(pick, pick, pct[pick] / 100) };
  return (
    <section className="lv-card lv-called" aria-labelledby="lv-called-h">
      <h2 id="lv-called-h">You called game {hit.id}</h2>
      <p className="lv-muted">
        {pick === 'draw' ? 'A draw' : `${NAMES[pick]} won`}, just like you said. {pct[pick] < 34 ? `Only ${pct[pick]}% saw it coming.` : `${pct[pick]}% agreed with you.`}
      </p>
      <ShareCall data={data} label="Share it" />
    </section>
  );
}

function ShareCall({ data, label }: { data: CardData; label: string }) {
  const [open, setOpen] = useState(false);
  const [img, setImg] = useState<{ url: string; file: File } | null>(null);
  const [copied, setCopied] = useState(false);
  const text = shareText(data);
  const url = shareUrl(location.origin, matchLang(location.pathname) ?? 'en');
  const key = `${data.game}-${data.pick}-${data.called ? 1 : 0}-${data.pct.gukesh}-${data.pct.draw}-${data.pct.sindarov}`;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    let objectUrl = '';
    (async () => {
      await loadCardFonts();
      const canvas = document.createElement('canvas');
      drawCard(canvas, data);
      const blob = await canvasBlob(canvas);
      if (!blob || !alive) return;
      objectUrl = URL.createObjectURL(blob);
      setImg({ url: objectUrl, file: new File([blob], `shadowbook-game-${data.game}.png`, { type: 'image/png' }) });
    })();
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);

  const canShareFile = !!img && typeof navigator.canShare === 'function' && navigator.canShare({ files: [img.file] });
  const canShare = typeof navigator.share === 'function';

  async function nativeShare() {
    try {
      if (canShareFile && img) await navigator.share({ files: [img.file], text: `${text} ${url}` });
      else await navigator.share({ text, url });
    } catch {
      /* the user closed the share sheet */
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  }

  if (!open)
    return (
      <button className="lv-btn small ghost lv-share-open" onClick={() => setOpen(true)}>
        {label}
      </button>
    );

  return (
    <div className="lv-share">
      {img ? <img src={img.url} alt={text} width={1080} height={1080} /> : <div className="lv-share-ph" aria-hidden="true" />}
      <div className="lv-share-actions">
        {canShare && (
          <button className="lv-btn small gold" onClick={nativeShare}>
            Share
          </button>
        )}
        <a className="lv-btn small ghost" href={xIntent(text, url)} target="_blank" rel="noopener noreferrer">
          Post on X
        </a>
        <button className="lv-btn small ghost" onClick={copy}>
          {copied ? 'Copied' : 'Copy text'}
        </button>
        {img && (
          <a className="lv-btn small ghost" href={img.url} download={img.file.name}>
            Download image
          </a>
        )}
        <button className="lv-link" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </div>
  );
}

function RemindButton({ games, label, file }: { games: LiveGame[]; label: string; file: string }) {
  const ics = buildIcs(games, shareUrl(location.origin, matchLang(location.pathname) ?? 'en'));
  if (!ics) return null;
  return (
    <button className="lv-link lv-remind" onClick={() => downloadIcs(ics, file)}>
      {label}
    </button>
  );
}

function StatsSection({ games, tally, me }: { games: LiveGame[]; tally: Record<number, Partial<Record<Pick, number>>>; me: Me | null }) {
  const st = useMemo(() => matchStats(games, tally, me?.predictions), [games, tally, me]);
  if (!st.played)
    return (
      <section className="lv-card lv-stats" aria-labelledby="lv-stats-h">
        <h2 id="lv-stats-h">Match stats</h2>
        <p className="lv-muted">Results, openings and how often the crowd got it right appear here after game 1.</p>
      </section>
    );
  const unclearNote = st.unclearCalls ? ` · ${st.unclearCalls} ${st.unclearCalls === 1 ? 'game' : 'games'} had no clear call` : '';
  const tiles: { label: string; value: ReactNode; note: string }[] = [
    {
      label: 'Results',
      value: (
        <span className="lv-results">
          <span className="gold">
            <b>{st.results.gukesh}</b> Gukesh
          </span>
          <span>
            <b>{st.results.draw}</b> {st.results.draw === 1 ? 'Draw' : 'Draws'}
          </span>
          <span className="blue">
            <b>{st.results.sindarov}</b> Sindarov
          </span>
        </span>
      ),
      note: `after ${st.played} ${st.played === 1 ? 'game' : 'games'}`,
    },
    // Every finished game counts; a game without a clear crowd call (a tie, or a single call) is not "right".
    // While no finished game has a clear crowd call, "0 of 6" would read as a miss, so show a dash instead.
    st.unclearCalls === st.played
      ? { label: 'Crowd was right', value: '–', note: `no clear crowd call yet · ${st.played} ${st.played === 1 ? 'game' : 'games'} played` }
      : { label: 'Crowd was right', value: `${st.crowdRight} of ${st.played}`, note: `games where the most picked call came true${unclearNote}` },
    { label: 'Average length', value: st.avgMoves ? `${st.avgMoves} moves` : '–', note: `over ${st.played} ${st.played === 1 ? 'game' : 'games'}` },
    me && st.me
      ? { label: 'Your record', value: `${st.me.correct} of ${st.me.calls}`, note: `${st.me.points} ${st.me.points === 1 ? 'point' : 'points'} so far` }
      : { label: 'Your record', value: '–', note: 'log in and predict to track it' },
  ];
  return (
    <section className="lv-card lv-stats" aria-labelledby="lv-stats-h">
      <h2 id="lv-stats-h">Match stats</h2>
      <div className="lv-tiles">
        {tiles.map((t) => (
          <div key={t.label} className="lv-tile">
            <span className="lv-muted">{t.label}</span>
            <strong>{t.value}</strong>
            <span className="lv-muted small">{t.note}</span>
          </div>
        ))}
      </div>

      <h3>Crowd calls, game by game</h3>
      <ol className="lv-crowd">
        {st.games.map((g) => (
          <li key={g.id}>
            <span className="mono">G{g.id}</span>
            <span className="lv-split" role="img" aria-label={`Gukesh ${g.pct.gukesh}%, draw ${g.pct.draw}%, Sindarov ${g.pct.sindarov}%`}>
              <span className="g" style={{ width: `${g.pct.gukesh}%` }} />
              <span className="d" style={{ width: `${g.pct.draw}%` }} />
              <span className="s" style={{ width: `${g.pct.sindarov}%` }} />
            </span>
            <span className={`res ${g.winner}`}>{g.winner === 'draw' ? 'Draw' : `${NAMES[g.winner]} won`}</span>
            <span className={`mono verdict${g.crowd && !g.crowdRight ? '' : ' ok'}`}>{g.crowd ? (g.crowdRight ? 'crowd right' : 'upset') : g.unclear === 'tie' ? 'split' : g.unclear === 'few' ? 'one call only' : 'no votes'}</span>
          </li>
        ))}
      </ol>

      <div className="lv-pair">
        <div>
          <h3>Openings</h3>
          <ul className="lv-counts">
            {st.openings.length ? st.openings.map((o) => <li key={o.name}><span>{o.name}</span><span className="mono">{o.count}</span></li>) : <li className="lv-muted">No names yet</li>}
          </ul>
        </div>
        <div>
          <h3>First moves</h3>
          <ul className="lv-counts">
            {st.firstMoves.length ? st.firstMoves.map((f) => <li key={f.move}><span className="mono">{f.move}</span><span className="mono">{f.count}</span></li>) : <li className="lv-muted">No moves yet</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}

function MatchWinnerCard({
  games,
  tally,
  winner,
  me,
  now,
  onPick,
}: {
  games: LiveGame[];
  tally: Partial<Record<Finalist, number>>;
  winner: Finalist | null;
  me: Me | null;
  now: number;
  onPick: (p: Finalist) => void;
}) {
  const g1 = games.find((g) => g.id === 1);
  const open = !!g1 && isOpen(g1, now);
  const total = (tally.gukesh ?? 0) + (tally.sindarov ?? 0);
  const pct = (p: Finalist) => (total ? Math.round((100 * (tally[p] ?? 0)) / total) : 0);
  const mine = me?.matchPick ?? null;
  return (
    <section className="lv-card lv-winner" aria-labelledby="lv-winner-h">
      <div className="lv-head">
        <h2 id="lv-winner-h">{winner ? `${NAMES[winner]} is world champion` : 'Who wins the match?'}</h2>
        <span className="mono">
          {winner ? (mine ? (mine === winner ? 'you called it · +3 points' : 'not this time') : '') : open ? 'locks at game 1 · +3 points if right' : 'locked'}
        </span>
      </div>
      <div className="lv-winner-picks" role="group" aria-label="Match winner">
        {(['gukesh', 'sindarov'] as Finalist[]).map((p) => (
          <button
            key={p}
            className={`lv-winner-pick ${p}${mine === p ? ' mine' : ''}${winner === p ? ' won' : ''}`}
            aria-pressed={mine === p}
            disabled={!open}
            onClick={() => onPick(p)}
          >
            <span className="name">{NAMES[p]}</span>
            <span className="mono">{pct(p)}%</span>
            {mine === p && <span className="tag">your pick</span>}
          </button>
        ))}
      </div>
      <p className="lv-muted">
        {total.toLocaleString()} {total === 1 ? 'pick' : 'picks'}. {open ? (me ? 'You can change your pick until game 1 starts.' : 'Log in with Lichess to pick.') : ''}
      </p>
    </section>
  );
}

function ModerationPanel({ guard, winner, onWinner }: { guard: (fn: () => Promise<unknown>) => Promise<unknown>; winner: Finalist | null; onWinner: (w: Finalist | null) => void }) {
  const [list, setList] = useState<api.ReportedMessage[] | null>(null);
  const load = () => guard(async () => setList((await api.adminReports()).messages));
  return (
    <section className="lv-card lv-admin" aria-labelledby="lv-mod-h">
      <h2 id="lv-mod-h">Moderation and result</h2>
      <div className="lv-form">
        <button className="lv-btn small ghost" onClick={load}>
          {list ? 'Refresh reports' : 'Show reported messages'}
        </button>
        <label className="lv-input" style={{ flex: '0 1 280px' }}>
          <span className="sr-only">Match winner</span>
          <select
            value={winner ?? ''}
            onChange={(e) => {
              const w = (e.target.value || null) as Finalist | null;
              guard(async () => {
                await api.adminMatchWinner(w);
                onWinner(w);
              });
            }}
          >
            <option value="">Match winner: not decided</option>
            <option value="gukesh">Match winner: Gukesh</option>
            <option value="sindarov">Match winner: Sindarov</option>
          </select>
        </label>
      </div>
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
                {!m.hidden && <button className="lv-link" onClick={() => guard(async () => { await api.adminHide(m.id); await load(); })}>Hide</button>}
                <button className="lv-link" onClick={() => guard(async () => { await api.adminDismiss(m.id); await load(); })}>{m.hidden ? 'Restore' : 'Dismiss'}</button>
                <button className="lv-link" onClick={() => guard(async () => { await api.adminBan(m.lichess_id); await load(); })}>Ban {m.username}</button>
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

/** A drawn stand-in for a portrait: initials, the flag's colours and the country code. No photos, so no photo rights. */
/** Top right of the page header: "Log in with Lichess", or the username with a small menu. */
function AccountMenu({ me, onLogout, onDownload, onDelete, onPrivacy }: { me: Me | null; onLogout: () => void; onDownload: () => void; onDelete: () => void; onPrivacy: () => void }) {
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

  if (!me)
    return (
      <button className="acct-login" onClick={() => login()}>
        Log in with Lichess
      </button>
    );
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div className="acct" ref={root}>
      <button ref={toggle} className="acct-toggle" aria-haspopup="true" aria-expanded={open} aria-controls="acct-menu" onClick={() => setOpen((o) => !o)}>
        <span className="acct-name">{me.username}</span>
        {me.admin && <span className="acct-chip">admin</span>}
        <span aria-hidden="true" className="acct-caret">▾</span>
      </button>
      {open && (
        <div id="acct-menu" className="acct-menu">
          <p className="acct-who">
            Logged in with Lichess as <strong>{me.username}</strong>
          </p>
          <button onClick={pick(onDownload)}>Download my data</button>
          <button onClick={pick(onPrivacy)}>What we store</button>
          {confirmDelete ? (
            <div className="acct-confirm">
              <p>Delete your profile, predictions, messages and reactions for good?</p>
              <button className="danger" onClick={pick(onDelete)}>
                Yes, delete
              </button>
              <button onClick={() => setConfirmDelete(false)}>Cancel</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)}>Delete my account</button>
          )}
          <button className="acct-out" onClick={pick(onLogout)}>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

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


/** Their earlier games at standard chess. Checked against 365chess.com on 2026-11-19; shown until game 1 is finished. */
const MEETINGS: { year: number; event: string; kind: 'Classical' | 'Rapid' | 'Blitz'; white: 'gukesh' | 'sindarov'; result: '1-0' | '0-1' | '½-½' }[] = [
  { year: 2018, event: 'Moscow Open', kind: 'Classical', white: 'gukesh', result: '0-1' },
  { year: 2022, event: 'Sharjah Masters', kind: 'Classical', white: 'sindarov', result: '1-0' },
  { year: 2026, event: 'Tata Steel Masters', kind: 'Classical', white: 'sindarov', result: '½-½' },
  { year: 2026, event: 'GCT Super Rapid Poland', kind: 'Rapid', white: 'sindarov', result: '0-1' },
  { year: 2026, event: 'GCT Super Blitz Poland', kind: 'Blitz', white: 'sindarov', result: '1-0' },
  { year: 2026, event: 'GCT Super Blitz Poland', kind: 'Blitz', white: 'gukesh', result: '0-1' },
];

function BeforeTheMatch() {
  const won = (who: 'gukesh' | 'sindarov', classical: boolean) =>
    MEETINGS.filter((m) => (m.kind === 'Classical') === classical && m.result !== '½-½' && (m.result === '1-0') === (m.white === who)).length;
  return (
    <section className="lv-card" aria-labelledby="lv-before-h">
      <div className="lv-head">
        <h2 id="lv-before-h">Before the first move</h2>
        <span className="lv-muted">Both players are 20. No world championship match has been younger.</span>
      </div>
      <div className="lv-tiles">
        <div className="lv-tile">
          <strong className="blue">
            {won('gukesh', true)}–{won('sindarov', true)}
          </strong>
          <span>Classical wins, Gukesh–Sindarov</span>
          <span className="lv-muted small">Three games, one drawn. The champion has never beaten the challenger at classical chess.</span>
        </div>
        <div className="lv-tile">
          <strong>
            {won('gukesh', false)}–{won('sindarov', false)}
          </strong>
          <span>Rapid and blitz wins</span>
          <span className="lv-muted small">All three in Poland this year, their first games as champion and challenger.</span>
        </div>
        <div className="lv-tile">
          <strong>14</strong>
          <span>Classical games in Geneva</span>
          <span className="lv-muted small">First to 7½ points. Game 1 is on 24 November.</span>
        </div>
      </div>
      <table className="lv-meet">
        <caption className="lv-muted small">Every earlier game at standard chess</caption>
        <tbody>
          {MEETINGS.map((m, i) => (
            <tr key={i}>
              <td>{m.year}</td>
              <td>{m.event}</td>
              <td className="lv-muted">{m.kind}</td>
              <td>
                {NAMES[m.white]} – {NAMES[m.white === 'gukesh' ? 'sindarov' : 'gukesh']}
              </td>
              <td>{m.result}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="lv-muted small">
        Want a feel for how they open? <a href="#spar">Play their openings</a> before they do.
      </p>
    </section>
  );
}
