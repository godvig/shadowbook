import { lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Home } from './views/Home';
import { OpenPlayer } from './views/OpenPlayer';
import { Report } from './views/Report';
import { Game } from './views/Game';
import { Debrief } from './views/Debrief';
import type { Opponent } from './lib/opponent';
import { countedPath, playHash, whoIs } from './lib/playRoute';
import { about, dropGame, isAgainst, keptGame, newGame, opponentOf, playView, type PlayView } from './lib/savedGame';
import { Logo } from './components/Logo';
import { Privacy } from './views/Privacy';
import type { LibraryStart } from './views/Library';
import { isLibraryOAuthReturn, isOAuthReturn } from './live/lichessAuth';
import { MATCH_PAGES, MATCH_PATH, isMatchPath, matchLang } from './live/routes';
import { countEvent, countView } from './lib/counter';
import { isLibraryHash } from './rep/route';
import { reviewIdFrom } from './live/review';
import { useAccount } from './live/useAccount';
import { AccountMenu } from './components/AccountMenu';
import { ErrorBoundary } from './components/ErrorBoundary';
import { focusContent, openAtTop } from './lib/scroll';
import { reloadOnce } from './lib/reloadOnce';

// The Library (and its opening names) loads only when opened, so Spar and Match do not carry it.
const Library = lazy(reloadOnce(() => import('./views/Library').then((m) => ({ default: m.Library }))));
// The match hub loads only on the match view.
const Match = lazy(reloadOnce(() => import('./views/Match').then((m) => ({ default: m.Match }))));

type View =
  | { name: 'home' }
  | { name: 'match' }
  | { name: 'privacy' }
  | { name: 'library'; start?: LibraryStart; key?: number }
  | PlayView;
const isPlay = (v: View): v is PlayView => v.name === 'report' || v.name === 'game' || v.name === 'debrief';

function viewFromLocation(): View {
  if (location.hash === '#privacy') return { name: 'privacy' };
  const play = playView(location.hash, history.state);
  if (play) return play;
  // What the Library was opened to do is still there after a reload (setView below, and lib/reloadOnce.ts).
  if (isLibraryHash(location.hash) || isLibraryOAuthReturn()) return { name: 'library', start: history.state?.start };
  if (isMatchPath(location.pathname) || location.hash === '#match' || reviewIdFrom(location.hash) !== null || isOAuthReturn()) return { name: 'match' };
  return { name: 'home' };
}

/** The match hub has its own address; everything else lives on the root. */
function addressOf(v: View): string {
  if (v.name === 'match') return MATCH_PATH;
  if (v.name === 'privacy') return '/#privacy';
  // The Library keeps its own address below #library (rep/route.ts) when it is already showing.
  if (v.name === 'library') return v.start || v.key || !isLibraryHash(location.hash) ? '/#library' : `/${location.hash}`;
  return v.name === 'home' ? '/' : `/${playHash({ who: about(v).who, page: v.name })}`;
}

export default function App() {
  const [view, setViewRaw] = useState<View>(() => viewFromLocation());
  // Read on the first render: the match view clears the login parameters from the address before the effects below run.
  const [backFromLogin] = useState(() => isOAuthReturn() || isLibraryOAuthReturn());
  const account = useAccount(view.name === 'match');
  const { say } = account;
  /** What to do about the scroll and the focus once the next view shows. */
  const arrive = useRef<(() => void) | null>(null);
  /**
   * Goes to a view: one step on in the browser's history, or in the place of the view that is showing. Back, Forward and
   * the first load do not come this way.
   */
  const setView = (v: View, { replace = false } = {}) => {
    arrive.current = openAtTop;
    setViewRaw(v);
    if (v.name === 'match' && isMatchPath(location.pathname)) {
      if (reviewIdFrom(location.hash) === null) return;
      // From a game's review to the hub, which follows the address.
      history.pushState(null, '', `${location.pathname}${location.search}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
      return;
    }
    const address = addressOf(v);
    // `from` is the view that Back leads to. It stays true, because a start page or a report never becomes another view.
    const from = replace ? history.state?.from : view.name;
    const state = { from, start: v.name === 'library' ? v.start : undefined, finished: v.name === 'debrief' ? v.game : undefined, player: isPlay(v) ? about(v).player : undefined };
    if (replace) history.replaceState(state, '', address);
    else if (`${location.pathname}${location.hash}` !== address) history.pushState(state, '', address);
  };
  /** Leaves for the view this one was opened from: a step back when Back leads there, so that Forward still works, else a step on. */
  const leaveTo = (v: View, isBack = history.state?.from === v.name) => {
    if (!isBack) return setView(v);
    arrive.current = focusContent;
    history.back();
  };
  const onScreen = useRef(view.name);
  useLayoutEffect(() => {
    onScreen.current = view.name;
  }, [view.name]);
  /** For what a view has to wait for, such as a player's games: if you have gone on when it comes, it does not take you back. */
  const whileHere =
    <A extends unknown[]>(go: (...args: A) => void) =>
    (...args: A) => {
      if (onScreen.current === view.name) go(...args);
    };

  useEffect(() => {
    // Old links (and the OAuth return) used /#match: move them to the real address.
    if (!isMatchPath(location.pathname) && (location.hash === '#match' || isOAuthReturn())) {
      history.replaceState(null, '', `${MATCH_PATH}${location.search}`);
    } else if (!isMatchPath(location.pathname) && reviewIdFrom(location.hash) !== null) {
      // A game review link without the match path (/#game/6) lands on the same review page.
      history.replaceState(null, '', `${MATCH_PATH}${location.hash}`);
    }
    // Back and Forward inside the Library are handled by the Library itself, without loading it again.
    const onPop = () => setViewRaw((v) => (v.name === 'library' && isLibraryHash(location.hash) ? v : viewFromLocation()));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Whose bot it is. Uploaded files are kept beside it: unlike a player with an address, they cannot be read again.
  const [opponent, setOpponent] = useState<Opponent | null>(null);
  const [files, setFiles] = useState<Opponent[]>([]);
  const against = isPlay(view) ? about(view) : null;
  const shown = isPlay(view) ? opponentOf(view, opponent ? [opponent, ...files] : files) : null;
  if (shown && shown !== opponent) setOpponent(shown);
  const meet = (o: Opponent) => {
    setOpponent(o);
    if (o.site === 'pgn') setFiles((all) => [o, ...all.filter((f) => f.username !== o.username)]);
  };
  const scouted = whileHere((o: Opponent) => {
    meet(o);
    setView({ name: 'report', who: whoIs(o), player: o.username });
  });
  const openLibrary = whileHere((start?: LibraryStart) => setView({ name: 'library', start, key: Date.now() }));

  useEffect(() => {
    // The address of a game that is gone shows the report, and then says so.
    if (isPlay(view) && `${location.pathname}${location.hash}` !== addressOf(view)) history.replaceState(history.state, '', addressOf(view));
  }, [view]);
  useLayoutEffect(() => {
    arrive.current?.();
    arrive.current = null;
  }, [view, shown]);
  // A message about the account belongs to the view it was shown in.
  useLayoutEffect(() => () => say(null), [view.name, say]);

  useEffect(() => {
    // The crawlable text on the match pages is only shown with the match view.
    document.body.dataset.view = view.name;
    // A translated match page declares its own language; every other view is in English.
    document.documentElement.lang = view.name === 'match' ? (matchLang(location.pathname) ?? 'en') : 'en';
    // The title is sent when the view is counted, so it never names the player. Google reads the start page once the app has
    // started, so the last one is the <title> of index.html.
    document.title =
      view.name === 'match'
        ? MATCH_PAGES[matchLang(location.pathname) ?? 'en'].title
        : view.name === 'library'
          ? 'Library – Shadowbook'
          : view.name === 'privacy'
          ? 'Privacy | Shadowbook'
          : 'Chess opponent prep: spar their openings | Shadowbook';
    // Count the view anonymously (lib/counter.ts). Match pages keep their own address; the other views are named.
    // Coming back from the Lichess login is not a visit from lichess.org, so that referrer is left out.
    countView(countedPath(view.name, location.pathname), { referrer: !backFromLogin });
  }, [view.name, backFromLogin]);

  const spar = view.name !== 'match' && view.name !== 'library';
  // On a translated match page, point to the description in that language (it sits below the English app).
  const pageLang = matchLang(location.pathname);
  const noteLang = pageLang && MATCH_PAGES[pageLang].note && document.getElementById('seo-h') ? pageLang : null;

  return (
    <>
      {/* Hash routes would treat "#main" as an address, so the link moves focus itself. */}
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="topbar">
        <button className="logo" onClick={() => setView({ name: 'home' })} aria-label="Shadowbook – home">
          <Logo /> Shadowbook
        </button>
        <span className="tag">beta</span>
        <nav className="tabs" aria-label="Sections">
          <button aria-current={spar ? 'page' : undefined} onClick={() => setView({ name: 'home' })}>
            Spar
          </button>
          <button
            aria-current={view.name === 'library' ? 'page' : undefined}
            onClick={() => setView({ name: 'library', key: view.name === 'library' ? Date.now() : undefined })}
          >
            Library
          </button>
          <button aria-current={view.name === 'match' ? 'page' : undefined} onClick={() => setView({ name: 'match' })}>
            Match
          </button>
        </nav>
        <span className="spacer" />
        {account.me && (
          <span className="topbar-account">
            <AccountMenu me={account.me} account={account} onPrivacy={() => setView({ name: 'privacy' })} />
          </span>
        )}
        <a className="gh" href="https://github.com/godvig/shadowbook">GitHub</a>
      </header>
      <main className="page" id="main" tabIndex={-1}>
        {account.notice && (
          <p className={`notice account-notice${account.notice.error ? ' error' : ''}`} role={account.notice.error ? 'alert' : 'status'}>
            {account.notice.text}
            {account.notice.retry && (
              <button className="btn small" onClick={account.refresh}>
                Try again
              </button>
            )}
          </p>
        )}
        {view.name === 'library' && (
          <ErrorBoundary key={view.key} loading={<div className="card rep-wrap"><p className="muted" role="status">Loading your library…</p></div>}>
            <Library opponent={opponent} start={view.start} />
          </ErrorBoundary>
        )}
        {view.name === 'privacy' && <Privacy onBack={() => leaveTo({ name: 'home' }, !!history.state?.from)} />}
        {view.name === 'match' && noteLang && (
          <p className="lang-note" lang={noteLang}>
            <a href="#seo-h">{MATCH_PAGES[noteLang].note}</a>
          </p>
        )}
        {view.name === 'match' && (
          <ErrorBoundary loading={<p className="muted match-loading" role="status">Loading the match…</p>}>
            <Match
              account={account}
              onPrivacy={() => setView({ name: 'privacy' })}
              onScouted={scouted}
              onSpar={whileHere((o, settings, startUcis) => {
                meet(o);
                setView({ name: 'game', game: newGame(o, settings, startUcis) });
              })}
              onLibrary={openLibrary}
            />
          </ErrorBoundary>
        )}
        {view.name === 'home' && <Home onLibrary={openLibrary} onScouted={scouted} />}
        {against && !shown && (
          <OpenPlayer
            key={against.who}
            who={against.who}
            wanted={against.player ?? keptGame(against.who)?.player}
            inGame={view.name !== 'report'}
            onOpened={(o, asked) => {
              if (asked) arrive.current = openAtTop;
              meet(o);
              // A file may have another player than the one the page was about. From here on it is about the one it has.
              if (o.site === 'pgn' && (view.name === 'report' || !isAgainst(against, o))) setView({ name: 'report', who: whoIs(o), player: o.username }, { replace: true });
            }}
            onHome={() => leaveTo({ name: 'home' })}
          />
        )}
        {view.name === 'report' && shown && (
          <Report
            key={`${shown.site}/${shown.username}`}
            opponent={shown}
            onChange={setOpponent}
            onStart={(settings) => setView({ name: 'game', game: newGame(shown, settings) })}
            onContinue={(game) => setView({ name: 'game', game })}
            onBack={() => leaveTo({ name: 'home' })}
            onLibrary={openLibrary}
          />
        )}
        {view.name === 'game' && shown && (
          <Game
            opponent={shown}
            game={view.game}
            onFinish={(end) => {
              dropGame();
              setView({ name: 'debrief', game: { ...view.game, ...end } }, { replace: true });
            }}
            onBack={() => leaveTo({ name: 'report', ...about(view) })}
          />
        )}
        {view.name === 'debrief' && shown && (
          <Debrief
            opponent={shown}
            settings={view.game.settings}
            game={view.game}
            onRematch={(ucis) => setView({ name: 'game', game: newGame(shown, view.game.settings, ucis) }, { replace: true })}
            onNewOpponent={() => setView({ name: 'home' })}
            onReport={() => leaveTo({ name: 'report', ...about(view) })}
            onLibrary={openLibrary}
          />
        )}
        <footer className="footer">
          <span className="about-spar">
            Openings come from the player’s public games. After that the bot is{' '}
            <a href="https://github.com/CSSLab/maia3">Maia3</a>, a neural network trained to play like humans of a given rating.{' '}
          </span>
          Everything runs in your browser. Free and open source (AGPL-3.0), <a href="https://github.com/godvig/shadowbook">on GitHub</a>. Built by{' '}
          <a href="https://adamenglund.eu/">Adam Englund</a>. If it helps your chess, you can{' '}
          <a href="https://ko-fi.com/godvig?ref=shadowbook" onClick={() => countEvent('ko-fi', 'Support link')}>
            buy me a coffee
          </a>
          .{' '}
          <a
            href="/#privacy"
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return; // Opens in a tab or window of its own.
              e.preventDefault();
              setView({ name: 'privacy' });
            }}
          >
            Privacy
          </a>
          .
        </footer>
      </main>
    </>
  );
}
