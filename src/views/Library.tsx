import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { fenKey, playUci, START_FEN } from '../lib/chess';
import type { Color } from '../lib/types';
import { AddDialog, type AddPanel } from '../rep/AddDialog';
import * as db from '../rep/db';
import { DeckView } from '../rep/DeckView';
import { backupJson, type Backup } from '../rep/model/backup';
import { cardId, deckCounts, deckDrills, drillQueue, gradeCard, isNew, resetDeck, syncCards, todaySummary, trainAllOrder, withEdges, type Drill } from '../rep/model/cards';
import { addPath, bookDecks, isBook, makeMain, newDeck, ownMoveIndex, practiceDecks, removeEdge, signatureFen } from '../rep/model/deck';
import { commitBuild, type GamesSite } from '../rep/model/fromGames';
import type { Habit } from '../rep/model/insights';
import { Insights } from '../rep/Insights';
import { V1_DECK_NAME } from '../rep/model/migrateV1';
import { serializeDeck, serializePractice } from '../rep/model/pgn';
import { practiceLines, removeLine } from '../rep/model/practice';
import { linesFor, positionsFor, type Effect } from '../rep/model/session';
import type { BookDeck, Deck, Edge, LibraryData, Settings } from '../rep/model/types';
import { meet, prepQueue } from '../rep/meet';
import { MeetPanel } from '../rep/MeetPanel';
import { PracticeView } from '../rep/PracticeView';
import { isLibraryHash, parseRoute, routeHash, type LibraryRoute } from '../rep/route';
import { Progress } from '../rep/Progress';
import { SettingsPage } from '../rep/SettingsPage';
import { Share } from '../rep/Share';
import { Shelf, type DeckInfo } from '../rep/Shelf';
import { STARTERS, starterDeck, type Starter } from '../rep/starters';
import { Train } from '../rep/Train';
import type { Opponent } from '../lib/opponent';
import { loadBackupState, saveBackupState, saveTodaySummary, useIdentity } from '../lib/storage';
import { shouldRemind, snoozed, type BackupState } from '../rep/model/backupReminder';
import { DEFAULT_SECONDS_PER_MOVE, secondsPerMove, today as todayOf } from '../rep/model/today';
import { isLibraryOAuthReturn } from '../live/lichessAuth';
import '../rep/rep.css';

const today = () => new Date().toISOString().slice(0, 10);
const BACK_LABEL = { insights: 'Back to Insights', progress: 'Back to Progress', shelf: 'Back to Library' } as const;

function positionAfter(line: string[]) {
  const c = new Chess(START_FEN);
  for (const u of line) playUci(c, u);
  return { fen: c.fen(), turn: c.turn() as Color };
}

/** Lies in the history entry over a reload (App.tsx), so a new version of the site may read what the one before wrote. */
export interface LibraryStart {
  prep?: Color;
  /** Show a position, in the opening `deckId` when that is known. */
  fill?: { color: Color; line: string[]; deckId?: string };
  /** "Train this opening" from a match game: the moves (UCI), practised as one line, saved nowhere. */
  drill?: { color: Color; line: string[]; title: string };
  /** "Add to my repertoire" from a match game: the line goes into a deck the user picks, or a new one. */
  add?: { color: Color; line: string[]; name: string };
  /** "Train this position" from the Debrief: the position after `line`, where your book has a move. */
  train?: { color: Color; line: string[] };
  /** The Today box on Home: start "Train all". */
  trainAll?: boolean;
  /** "Build openings from my games" from Report's empty "Your book vs theirs". */
  build?: boolean;
}

/** "Add a move" from Report: the deck of that colour that has the position, else the one trained last. */
function deckFor(decks: Deck[], edges: Edge[], color: Color, line: string[]): BookDeck | undefined {
  const key = fenKey(positionAfter(line).fen);
  const mine = bookDecks(decks).filter((d) => d.color === color);
  const has = mine.find((d) => edges.some((e) => e.deckId === d.id && (e.to === key || e.from === key)));
  const recent = (d: Deck) => d.lastTrainedAt ?? d.updatedAt;
  return has ?? [...mine].sort((a, b) => recent(b).localeCompare(recent(a)))[0];
}

export function Library({ opponent, start }: { opponent?: Opponent | null; start?: LibraryStart }) {
  const [lib, setLib] = useState<db.Stored | null>(null);
  const you = useIdentity();
  // Back from the Lichess login for Send to Lichess, the address has no #library yet.
  const [route, setRoute] = useState<LibraryRoute>(() => (isLibraryOAuthReturn() ? { page: 'share' } : parseRoute(location.hash)));
  /** Where the deck view opens, e.g. the position from "add a move" in the Report. */
  const [deckLine, setDeckLine] = useState<string[]>([]);
  /** Which side to train against the opponent. It lies in that page's own history entry, where Back and Forward find it. */
  const [prepColor, setPrepColor] = useState<Color | undefined>(() => history.state?.prep);
  const [adding, setAdding] = useState<AddPanel | 'menu' | null>(null);
  /** A message for the shelf, e.g. what was just saved. */
  const [notice, setNotice] = useState('');
  /** "Start at move" changed in training without "Remember": for this visit only. */
  const [startFor, setStartFor] = useState<Record<string, number>>({});
  /** "Train this position" from Insights or Progress: one card, trained on its own, then back there. */
  const [single, setSingle] = useState<{ title: string; drills: Drill[]; back: 'insights' | 'progress' | 'shelf' } | null>(null);
  /** "Train all": the decks in order, and how far along. */
  const [allOrder, setAllOrder] = useState<{ ids: string[]; at: number } | null>(null);
  const [error, setError] = useState('');
  const handledStart = useRef(false);

  /** Moves to a page inside the Library; Back returns to the page before. */
  const go = (r: LibraryRoute, line: string[] = [], prep?: Color) => {
    setDeckLine(line);
    setPrepColor(prep);
    setNotice('');
    if (routeHash(r) !== location.hash) history.pushState({ prep }, '', `/${routeHash(r)}`);
    setRoute(r);
    window.scrollTo(0, 0);
  };
  const trainAgainst = (color: Color) => {
    setSingle(null);
    go({ page: 'prep' }, [], color);
  };

  useEffect(() => {
    const onPop = () => {
      if (!isLibraryHash(location.hash)) return;
      setDeckLine([]);
      setPrepColor(history.state?.prep);
      // Back, forward or a link (such as "Settings" in the games form) leaves the add dialog behind.
      setAdding(null);
      setRoute(parseRoute(location.hash));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const save = (next: db.Stored, change: db.Change) => {
    setLib(next);
    db.apply(change).catch(() => setError('Could not save to this browser.'));
  };

  const editDeck = (base: db.Stored, deck: Deck, edges: Edge[]) => {
    const r = withEdges(base, deck, edges);
    save(r.next, r.change);
  };

  // Training sends several effects at once; each builds on the library the one before left.
  const latest = useRef(lib);
  latest.current = lib;
  const applyEffects = (effects: Effect[]) => {
    if (!latest.current) return;
    let base: db.Stored = latest.current;
    for (const ef of effects) {
      if (ef.type === 'grade') {
        const card = base.cards.find((c) => c.id === ef.cardId);
        if (!card) continue;
        const at = new Date();
        const r = gradeCard(card, ef.rating, { deckId: ef.deckId, mode: ef.mode, retention: base.settings.retention }, at);
        const wasNew = isNew(card);
        const decks = base.decks.map((x) => (x.id === ef.deckId ? { ...x, lastTrainedAt: at.toISOString() } : x));
        const newToday = base.newToday + (wasNew ? 1 : 0);
        base = { ...base, decks, newToday, cards: base.cards.map((c) => (c.id === r.card.id ? r.card : c)) };
        db.apply({ cards: [r.card], reviews: [r.review], decks: decks.filter((x) => x.id === ef.deckId), newToday: wasNew ? { day: today(), n: newToday } : undefined }).catch(() => setError('Could not save to this browser.'));
      } else {
        const deck = base.decks.find((d) => d.id === ef.deckId);
        if (!deck || !isBook(deck)) continue;
        let edges = addPath(base.edges.filter((e) => e.deckId === deck.id), deck, ef.path);
        if (ef.type === 'makeMain') edges = makeMain(edges, ef.from, ef.uci);
        const r = withEdges(base, deck, edges);
        base = r.next;
        db.apply(r.change).catch(() => setError('Could not save to this browser.'));
      }
    }
    latest.current = base;
    setLib(base);
  };

  const changeSettings = (patch: Partial<Settings>) => {
    const base = latest.current;
    if (!base) return;
    const settings = { ...base.settings, ...patch };
    latest.current = { ...base, settings };
    setLib(latest.current);
    db.saveSettings(settings).catch(() => setError('Could not save to this browser.'));
  };

  const updateDeck = (base: db.Stored, deck: Deck, patch: Partial<Pick<Deck, 'name' | 'startMove'>>) => {
    const d = { ...deck, ...patch, updatedAt: new Date().toISOString() };
    save({ ...base, decks: base.decks.map((x) => (x.id === d.id ? d : x)) }, { decks: [d] });
  };

  const createDeck = (base: db.Stored, color: Color) => {
    const d = newDeck({ name: V1_DECK_NAME[color], color, source: { kind: 'board' } });
    save({ ...base, decks: [...base.decks, d] }, { decks: [d] });
    return d;
  };

  const addStarter = (base: db.Stored, s: Starter) => {
    const r = commitBuild(base, [{ ...starterDeck(s), isNew: true }]);
    save({ ...base, ...r.lib }, r.write);
    return r.write.decks[0];
  };

  const deleteDeck = (base: db.Stored, deck: Deck) => {
    const decks = base.decks.filter((d) => d.id !== deck.id);
    const edges = base.edges.filter((e) => e.deckId !== deck.id);
    const synced = syncCards(decks, edges, base.cards);
    save({ ...base, decks, edges, cards: synced.cards }, { deleteDecks: [deck.id], deleteCards: synced.removed });
  };

  const download = (name: string, text: string, type: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  useEffect(() => {
    db.loadLibrary(today())
      .then(setLib)
      .catch((err) => setError(err instanceof Error && err.message.includes('another tab') ? err.message : 'This browser does not allow local storage, so the library cannot be saved here.'));
    // Another tab may have saved something meanwhile, such as a move from the debrief. A change here writes the whole
    // opening, so coming back to this tab reads it again, unless something was changed here before the answer came.
    const readAgain = () => {
      const before = latest.current;
      if (document.visibilityState === 'visible' && before) db.loadLibrary(today()).then((l) => latest.current === before && setLib(l), () => undefined);
    };
    document.addEventListener('visibilitychange', readAgain); // Another tab.
    window.addEventListener('focus', readAgain); // Another window beside this one.
    return () => {
      document.removeEventListener('visibilitychange', readAgain);
      window.removeEventListener('focus', readAgain);
    };
  }, []);

  // Coming from the Report view: drill what the opponent reaches, or add a move where they leave your book.
  useEffect(() => {
    if (!lib || handledStart.current || !start) return;
    handledStart.current = true;
    history.replaceState(null, ''); // Done once, and not again when the page is reloaded.
    if (start.prep) trainAgainst(start.prep);
    if (start.drill) go({ page: 'drill' });
    if (start.add) go({ page: 'add' });
    if (start.build) setAdding('games');
    if (start.trainAll) trainAll();
    if (start.train) {
      const { color, line } = start.train;
      const d = drillAt(color, fenKey(positionAfter(line).fen));
      if (d) {
        setSingle({ title: 'A position from your game', drills: [d], back: 'shelf' });
        go({ page: 'prep' });
      } else {
        // No move of yours to train there yet: show the position in the opening that has it.
        const deck = deckFor(lib.decks, lib.edges, color, line);
        if (deck) go({ page: 'deck', id: deck.id }, line);
      }
    }
    if (start.fill) {
      const { color, line, deckId } = start.fill;
      const d = lib.decks.find((x) => x.id === deckId) ?? deckFor(lib.decks, lib.edges, color, line) ?? createDeck(lib, color);
      go({ page: 'deck', id: d.id }, line);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib]);

  const own = useMemo(() => (lib ? ownMoveIndex(lib.decks, lib.edges) : null), [lib]);
  const cards = useMemo(() => new Map((lib?.cards ?? []).map((c) => [c.id, c])), [lib]);
  const edgesBy = useMemo(() => {
    const m = new Map<string, Edge[]>();
    for (const e of lib?.edges ?? []) m.set(e.deckId, [...(m.get(e.deckId) ?? []), e]);
    return m;
  }, [lib]);
  // The review log's times, read once: your own pace for the Today estimate, and the backup reminder.
  const [reviewTimes, setReviewTimes] = useState<string[] | null>(null);
  const readReviewTimes = () => db.loadReviews().then((r) => setReviewTimes(r.map((x) => x.at)), () => setReviewTimes([]));
  useEffect(() => {
    void readReviewTimes();
  }, []);
  const pace = useMemo(() => (reviewTimes ? secondsPerMove(reviewTimes) : DEFAULT_SECONDS_PER_MOVE), [reviewTimes]);
  const [backupState, setBackupState] = useState(loadBackupState);
  const changeBackupState = (s: BackupState) => {
    saveBackupState(s);
    setBackupState(s);
  };
  // "Today", counted once per move across openings, as Train all asks it. A copy goes to localStorage after every
  // change, for the Home page.
  const summary = useMemo(() => (lib ? todaySummary(lib, today(), pace) : null), [lib, pace]);
  useEffect(() => saveTodaySummary(summary), [summary]);

  // Computed once per prep session, so grading cards doesn't reshuffle it.
  const prepDrills = useMemo(() => {
    if (route.page !== 'prep' || !prepColor || !opponent || !lib || !own) return [];
    return prepQueue(meet(own, opponent.book, prepColor, opponent.bookPlies)).flatMap((m): Drill[] => {
      const id = cardId(prepColor, m.key, m.moves[0]);
      const card = cards.get(id);
      const home = lib.edges.find((e) => e.from === m.key && e.uci === m.moves[0] && e.mine && e.rank === 0 && bookDecks(lib.decks).some((d) => d.id === e.deckId && d.color === prepColor));
      return card && home ? [{ card, deckId: home.deckId, key: m.key, move: Math.floor(m.line.length / 2) + 1, path: m.line, moves: m.moves }] : [];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.page, prepColor, opponent, lib === null]);

  // A match opening to practise: a deck that exists only here, never saved, so grading changes nothing.
  const matchDrill = useMemo(() => {
    if (!start?.drill) return null;
    const { color, line, title } = start.drill;
    const deck = newDeck({ name: title, color, source: { kind: 'pgn' } });
    const edges = addPath([], deck, line);
    // Fresh cards in memory only, so the line counts as new and is taught first.
    const now = new Date();
    const cards = syncCards([deck], edges, [], now).cards;
    return { deck, edges, cards, items: linesFor(deck, edges, Object.fromEntries(cards.map((c) => [c.id, c])), now) };
  }, [start]);

  if (error) return <div className="card rep-wrap"><p className="err" role="alert">{error}</p></div>;
  if (!lib || !own) return <div className="card rep-wrap"><p className="muted" role="status">Loading your library…</p></div>;

  const now = new Date();
  const newLeft = Math.max(0, lib.settings.newPerDay - lib.newToday);
  const drillsOf = (d: Deck) => deckDrills(d, edgesBy.get(d.id) ?? [], cards);

  const dueOf = (d: Deck) => deckCounts(drillsOf(d), now, newLeft, d.startMove).due;
  const edgesRecord = () => Object.fromEntries(lib.decks.map((d) => [d.id, edgesBy.get(d.id) ?? []]));

  /** The training screen for one deck, in the mode last used. */
  const trainDeck = (d0: Deck, after?: { label: string; next(): void }) => {
    const d = { ...d0, startMove: startFor[d0.id] ?? d0.startMove };
    // A practice deck has no lines to play through, whatever mode was used last.
    const mode = isBook(d) ? lib.settings.mode : 'positions';
    const cardMap = Object.fromEntries(lib.cards.map((c) => [c.id, c]));
    const items = isBook(d) && mode === 'lines' ? linesFor(d, edgesBy.get(d.id) ?? [], cardMap, now) : positionsFor(drillQueue(drillsOf(d), now, newLeft, d.startMove), edgesRecord());
    return (
      <Train
        key={`${d.id}|${mode}|${d.startMove}`}
        mode={mode}
        title={d.name}
        items={items}
        edges={edgesRecord()}
        cards={lib.cards}
        newLeft={newLeft}
        settings={lib.settings}
        decks={lib.decks}
        allEdges={lib.edges}
        deck={d}
        dueBy={new Map(lib.decks.map((x) => [x.id, deckCounts(drillsOf(x), now, newLeft, x.startMove).review]))}
        onEffects={applyEffects}
        onSettings={changeSettings}
        onOpenSettings={() => go({ page: 'settings' })}
        onDeck={(id) => {
          setAllOrder(null);
          go({ page: 'train', id });
        }}
        onStartMove={(n, remember) => {
          if (remember) {
            updateDeck(lib, d0, { startMove: n });
            setStartFor((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== d0.id)));
          } else setStartFor({ ...startFor, [d0.id]: n });
        }}
        onDone={after ? after.next : toShelf}
        nextLabel={after?.label}
      />
    );
  };

  const onImported = (next: LibraryData, change: db.Change) => save({ ...lib, ...next }, change);
  const pgnOf = (d: Deck, edges: Edge[]) => (isBook(d) ? serializeDeck(d, edges) : serializePractice(practiceLines(edges)));
  const exportDeck = (d: Deck, edges: Edge[]) =>
    // Importing a practice deck suggests the file's name, so the deck keeps its own there.
    download(`${(isBook(d) ? d.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') : d.name.replace(/[\\/:*?"<>|]+/g, ' ').trim()) || 'deck'}.pgn`, pgnOf(d, edges), 'application/x-chess-pgn');
  const copyDeck = (d: Deck, edges: Edge[]) =>
    navigator.clipboard.writeText(pgnOf(d, edges)).then(
      () => setNotice(`Copied ${d.name} as PGN.`),
      () => setNotice('This browser did not allow copying. Use Export PGN instead.'),
    );
  const toShelf = () => go({ page: 'shelf' });
  const trainAll = () => {
    setAllOrder(null);
    go({ page: 'train', id: ALL });
  };
  const backup = async () => {
    download(`shadowbook-library-${today()}.json`, backupJson(await db.loadBackup()), 'application/json');
    changeBackupState({ lastAt: new Date().toISOString() });
  };
  const restoreBackup = async (b: Backup) => {
    await db.restore(b);
    setLib(await db.loadLibrary(today()));
    // The restored log replaces the old one: the Today estimate and the backup reminder count from it.
    await readReviewTimes();
  };
  /** The drill for a card in the first deck that has it, for "Train this position". */
  const drillFor = (id: string): Drill | undefined => {
    for (const d of [...bookDecks(lib.decks), ...practiceDecks(lib.decks)]) {
      const found = drillsOf(d).find((x) => x.card.id === id);
      if (found) return found;
    }
  };
  /** "Reset progress" from Settings, after a confirm that names the decks sharing those cards. */
  const resetProgress = (deck: Deck): string | undefined => {
    const r = resetDeck(deck, lib.decks, lib.edges, lib.cards);
    const also = r.shared.length ? ` Moves it shares with ${r.shared.map((d) => d.name).join(', ')} start over there too.` : '';
    if (!window.confirm(`Reset progress for ${deck.name}? Its ${r.reset.length} move${r.reset.length === 1 ? '' : 's'} become new again.${also} This cannot be undone; download a backup first if you might want it back.`)) return;
    save({ ...lib, cards: r.cards }, { cards: r.reset });
    return `${deck.name} starts over: ${r.reset.length} move${r.reset.length === 1 ? ' is' : 's are'} new again.`;
  };

  /** Who fills in the games forms: the saved identity, else the player of the decks built from games most recently. */
  const lastPlayer = (): { site: GamesSite; username: string } | undefined => {
    if (you) return you;
    const built = lib.decks.flatMap((d) => (d.source.kind === 'games' ? [d.source] : [])).sort((a, b) => b.builtAt.localeCompare(a.builtAt))[0];
    return built && { site: built.site, username: built.username };
  };
  /** The deck of that colour with your main move in this position, and the card's drill there. */
  const drillAt = (color: Color, key: string): Drill | undefined => {
    for (const d of bookDecks(lib.decks).filter((x) => x.color === color)) {
      const found = drillsOf(d).find((x) => x.key === key);
      if (found) return found;
    }
  };
  /**
   * "Fix it": the better move becomes your main move, and the old move leaves every deck of that colour that plays
   * it there, with the lines after it, after a confirm. With no deck playing it, the deck that has the position.
   */
  const fixHabit = (h: Habit, better: string) => {
    const ply = h.path.length;
    const san = (u: string) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}${playUci(new Chess(positionAfter(h.path).fen), u).san}`;
    const playing = bookDecks(lib.decks).filter((d) => d.color === h.color && lib.edges.some((e) => e.deckId === d.id && e.from === h.key && e.uci === h.uci && e.mine));
    const targets = playing.length ? playing : [deckFor(lib.decks, lib.edges, h.color, h.path) ?? createDeck(lib, h.color)];
    const plans = targets.map((d) => {
      const edges = lib.edges.filter((e) => e.deckId === d.id);
      const next = edges.some((e) => e.from === h.key && e.uci === h.uci) ? removeEdge(edges, h.key, h.uci) : edges;
      return { d, next, gone: edges.length - next.length };
    });
    const removed = plans.filter((x) => x.gone > 0);
    if (removed.length) {
      const where = removed.map((x) => `${x.d.name}${x.gone > 1 ? ` (with the ${x.gone - 1} move${x.gone === 2 ? '' : 's'} after it)` : ''}`).join(', ');
      if (!window.confirm(`Remove ${san(h.uci)} from ${where}? ${san(better)} becomes your main move there, as a new move to learn.`)) return;
    }
    let base = latest.current ?? lib;
    for (const x of plans) {
      const r = withEdges(base, x.d, makeMain(addPath(x.next, x.d, [...h.path, better]), h.key, better));
      base = r.next;
      db.apply(r.change).catch(() => setError('Could not save to this browser.'));
    }
    latest.current = base;
    setLib(base);
    go({ page: 'deck', id: targets[0].id }, [...h.path, better]);
    setNotice(`${san(better)} is now your main move in ${targets.map((d) => d.name).join(', ')}, as a new move to learn.`);
  };
  const deck = route.page === 'deck' || route.page === 'train' ? lib.decks.find((d) => d.id === route.id) : undefined;
  const starter = route.page === 'starter' ? STARTERS.find((s) => s.id === route.id) : undefined;
  const starterCopy = (id: string) => lib.decks.find((d) => d.source.kind === 'starter' && d.source.starterId === id);

  let page: ReactNode;
  if (route.page === 'deck' && deck?.kind === 'practice') {
    const edges = edgesBy.get(deck.id) ?? [];
    const { review, learn, due } = deckCounts(drillsOf(deck), now, newLeft);
    page = (
      <PracticeView
        deck={deck}
        edges={edges}
        review={review}
        learn={learn}
        due={due > 0}
        onBack={toShelf}
        onRename={(name) => updateDeck(lib, deck, { name })}
        onTrain={() => go({ page: 'train', id: deck.id })}
        onExport={() => exportDeck(deck, edges)}
        onCopy={() => copyDeck(deck, edges)}
        onRemove={(line) => {
          if (!window.confirm(`Remove ${line.label ? `“${line.label}”` : 'this line'} from ${deck.name}? Your progress on its move is lost.`)) return;
          editDeck(lib, deck, removeLine(edges, line));
        }}
        onReset={() => {
          const said = resetProgress(deck);
          if (said) setNotice(said);
        }}
        onDelete={() => {
          if (!window.confirm(`Delete ${deck.name}? Your progress on its ${edges.length} line${edges.length === 1 ? '' : 's'} will be lost. Download a backup first if you might want it back.`)) return;
          deleteDeck(lib, deck);
          toShelf();
        }}
      />
    );
  } else if (route.page === 'deck' && deck && isBook(deck)) {
    const edges = edgesBy.get(deck.id) ?? [];
    page = (
      <DeckView
        key={deck.id + deckLine.join(' ')}
        deck={deck}
        edges={edges}
        cards={cards}
        start={deckLine}
        onBack={toShelf}
        onChange={(next) => editDeck(lib, deck, next)}
        onUpdate={(patch) => updateDeck(lib, deck, patch)}
        onTrain={() => go({ page: 'train', id: deck.id })}
        onExport={() => exportDeck(deck, edges)}
        onCopy={() => copyDeck(deck, edges)}
        onShare={() => go({ page: 'share', id: deck.id })}
        onDelete={() => {
          const n = edges.filter((e) => e.mine).length;
          if (!window.confirm(`Delete ${deck.name}? Your progress on its ${n} move${n === 1 ? '' : 's'} will be lost. Download a backup first if you might want it back.`)) return;
          deleteDeck(lib, deck);
          toShelf();
        }}
      />
    );
  } else if (route.page === 'starter' && starter) {
    const preview = starterDeck(starter);
    const copy = starterCopy(starter.id);
    page = (
      <DeckView
        deck={preview.deck}
        edges={preview.edges}
        cards={new Map()}
        readOnly
        onBack={toShelf}
        onExport={() => exportDeck(preview.deck, preview.edges)}
        onCopy={() => copyDeck(preview.deck, preview.edges)}
        starter={{
          inLibrary: !!copy,
          onAdd: () => go({ page: 'deck', id: addStarter(lib, starter).id }),
          onOpen: () => copy && go({ page: 'deck', id: copy.id }),
        }}
      />
    );
  } else if (route.page === 'train' && deck) {
    page = trainDeck(deck);
  } else if (route.page === 'train' && route.id === ALL) {
    // "Train all": the decks one after another.
    const order = allOrder ?? { ids: trainAllOrder(lib.decks, dueOf).map((d) => d.id), at: 0 };
    if (!allOrder) queueMicrotask(() => setAllOrder(order));
    const current = lib.decks.find((d) => d.id === order.ids[order.at]);
    const nextDeck = lib.decks.find((d) => d.id === order.ids[order.at + 1]);
    page = current ? (
      trainDeck(current, { label: nextDeck ? `Next: ${nextDeck.name}` : 'Back to Library', next: () => (nextDeck ? setAllOrder({ ...order, at: order.at + 1 }) : toShelf()) })
    ) : (
      <div className="card rep-done">
        <h2>Nothing to review right now</h2>
        <p>Training brings back the moves you are about to forget, and right now you know them all.</p>
        <button className="btn primary" onClick={toShelf}>
          Back to Library
        </button>
      </div>
    );
  } else if (route.page === 'insights') {
    page = (
      <Insights
        decks={bookDecks(lib.decks)}
        edges={lib.edges}
        initial={lastPlayer()}
        engine={lib.settings.engine}
        hasCard={(color, key) => !!drillAt(color, key)}
        onBuild={() => setAdding('games')}
        onBack={toShelf}
        onFix={fixHabit}
        onTrain={(color, key) => {
          const d = drillAt(color, key);
          if (!d) return;
          setSingle({ title: 'A position from your games', drills: [d], back: 'insights' });
          go({ page: 'prep' });
        }}
        onAddMove={(color, path) => {
          const d = deckFor(lib.decks, lib.edges, color, path) ?? createDeck(lib, color);
          go({ page: 'deck', id: d.id }, path);
        }}
      />
    );
  } else if (route.page === 'settings') {
    page = <SettingsPage settings={lib.settings} decks={lib.decks} lastBackup={backupState.lastAt} onSettings={changeSettings} onReset={resetProgress} onBackup={backup} onRestore={restoreBackup} onBack={toShelf} />;
  } else if (route.page === 'progress') {
    page = (
      <Progress
        decks={lib.decks}
        cards={lib.cards}
        target={lib.settings.retention}
        drillsOf={drillsOf}
        dueOf={(d) => deckCounts(drillsOf(d), now, newLeft, d.startMove).review}
        drillFor={drillFor}
        onTrain={(d) => {
          setSingle({ title: 'A move you often miss', drills: [d], back: 'progress' });
          go({ page: 'prep' });
        }}
        onOpenDeck={(id) => go({ page: 'deck', id })}
        onTrainAll={trainAll}
        onBuild={() => setAdding('games')}
        onBack={toShelf}
      />
    );
  } else if (route.page === 'share') {
    page = (
      <Share
        decks={bookDecks(lib.decks).filter((d) => (edgesBy.get(d.id) ?? []).length)}
        ticked={route.id ? [route.id] : undefined}
        pgnOf={(d) => serializeDeck(d, edgesBy.get(d.id) ?? [], { studyTags: false })}
        backLabel={route.id ? (lib.decks.find((d) => d.id === route.id)?.name ?? 'Your library') : 'Your library'}
        onBuild={() => setAdding('games')}
        onBack={() => (route.id ? go({ page: 'deck', id: route.id }) : toShelf())}
      />
    );
  } else if (route.page === 'prep' && single) {
    page = (
      <Train
        key={'single' + single.drills[0].card.id}
        mode="positions"
        fixed
        title={single.title}
        items={positionsFor(single.drills, edgesRecord())}
        edges={edgesRecord()}
        cards={lib.cards}
        newLeft={newLeft}
        practice
        nextLabel={BACK_LABEL[single.back]}
        stopLabel={BACK_LABEL[single.back]}
        settings={lib.settings}
        decks={lib.decks}
        allEdges={lib.edges}
        dueBy={new Map()}
        onEffects={applyEffects}
        onSettings={changeSettings}
        onDone={() => {
          setSingle(null);
          go({ page: single.back });
        }}
      />
    );
  } else if (route.page === 'drill' && matchDrill) {
    page = (
      <Train
        key={'drill' + matchDrill.deck.id}
        mode="lines"
        fixed
        title={`${matchDrill.deck.name} (as ${matchDrill.deck.color === 'w' ? 'White' : 'Black'})`}
        items={matchDrill.items}
        edges={{ [matchDrill.deck.id]: matchDrill.edges }}
        cards={matchDrill.cards}
        newLeft={matchDrill.cards.length}
        practice
        settings={lib.settings}
        decks={lib.decks}
        allEdges={lib.edges}
        dueBy={new Map()}
        onEffects={() => {}}
        onSettings={changeSettings}
        stopLabel="Back to Library"
        nextLabel="Back to Library"
        onDone={toShelf}
      />
    );
  } else if (route.page === 'add' && start?.add) {
    const { color, line, name } = start.add;
    page = (
      <AddLine
        color={color}
        line={line}
        name={name}
        decks={bookDecks(lib.decks).filter((d) => d.color === color)}
        onPick={(d) => {
          editDeck(lib, d, addPath(edgesBy.get(d.id) ?? [], d, line));
          go({ page: 'deck', id: d.id }, line);
        }}
        onNew={(deckName) => {
          const deck = newDeck({ name: deckName, color, source: { kind: 'pgn' } });
          const r = commitBuild(lib, [{ deck, edges: addPath([], deck, line), isNew: true }]);
          save({ ...lib, ...r.lib }, r.write);
          go({ page: 'deck', id: deck.id }, line);
        }}
        onCancel={toShelf}
      />
    );
  } else if (route.page === 'prep' && opponent && prepColor) {
    page = (
      <Train
        key={'prep' + prepColor}
        mode="positions"
        fixed
        title={`Positions ${opponent.username} steers into`}
        items={positionsFor(prepDrills, edgesRecord())}
        edges={edgesRecord()}
        cards={lib.cards}
        newLeft={newLeft}
        settings={lib.settings}
        decks={lib.decks}
        allEdges={lib.edges}
        dueBy={new Map()}
        onEffects={applyEffects}
        onSettings={changeSettings}
        onDone={toShelf}
      />
    );
  } else {
    const infos: DeckInfo[] = bookDecks(lib.decks).map((d) => ({ deck: d, ...deckCounts(drillsOf(d), now, newLeft, d.startMove), signature: signatureFen(edgesBy.get(d.id) ?? []) }));
    page = (
      <>
        <Shelf
          decks={infos}
          practice={practiceDecks(lib.decks).map((d) => ({ deck: d, lines: (edgesBy.get(d.id) ?? []).length, ...deckCounts(drillsOf(d), now, newLeft) }))}
          moves={lib.cards.length}
          today={todayOf(summary!, now)}
          remindBackup={!!reviewTimes && shouldRemind(reviewTimes, backupState, now)}
          onLater={() => changeBackupState({ ...backupState, ...snoozed(new Date()) })}
          starters={STARTERS.map((s) => ({ ...s, signature: signatureFen(starterDeck(s).edges), moves: s.edges.filter((e) => e.from.split(' ')[1] === s.color).length, deckId: starterCopy(s.id)?.id }))}
          onOpen={(id) => go({ page: 'deck', id })}
          onTrain={(id) => go({ page: 'train', id })}
          onInsights={() => go({ page: 'insights' })}
          onShare={() => go({ page: 'share' })}
          onProgress={() => go({ page: 'progress' })}
          onSettings={() => go({ page: 'settings' })}
          onTrainAll={trainAll}
          onAdd={(p) => setAdding(p ?? 'menu')}
          onAddStarter={(id) => addStarter(lib, STARTERS.find((s) => s.id === id)!)}
          onPreviewStarter={(id) => go({ page: 'starter', id })}
          onBackup={backup}
        />
        {opponent && (
          <MeetPanel
            className="shelf-meet"
            hideWhenEmpty
            opponent={opponent}
            own={own}
            onTrain={trainAgainst}
            onFill={(c, line) => {
              const d = deckFor(lib.decks, lib.edges, c, line) ?? createDeck(lib, c);
              go({ page: 'deck', id: d.id }, line);
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="rep-wrap">
      {notice && (
        <div className="notice shelf-notice" role="status">
          <span>{notice}</span>
          <button className="btn small ghost" onClick={() => setNotice('')} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}
      {page}
      <AddDialog
        open={adding}
        initial={lastPlayer()}
        lib={lib}
        cards={cards}
        onClose={() => setAdding(null)}
        onImported={onImported}
        onBuilt={(next, change, message) => {
          onImported(next, change);
          setAdding(null);
          go({ page: 'shelf' });
          setNotice(message);
        }}
        onNewDeck={(c) => {
          setAdding(null);
          go({ page: 'deck', id: createDeck(lib, c).id });
        }}
        onRestore={restoreBackup}
      />
    </div>
  );
}

/** The train page for all decks at once. */
const ALL = 'all';

/** "Add to my repertoire" from a match game: into one of your decks of that colour, or a new deck. */
function AddLine({ color, line, name, decks, onPick, onNew, onCancel }: { color: Color; line: string[]; name: string; decks: BookDeck[]; onPick(d: BookDeck): void; onNew(name: string): void; onCancel(): void }) {
  const [deckName, setDeckName] = useState(name);
  const sans = useMemo(() => {
    const c = new Chess(START_FEN);
    return line.map((u, i) => `${i % 2 === 0 ? `${i / 2 + 1}.` : ''}${playUci(c, u).san}`).join(' ');
  }, [line]);
  const side = color === 'w' ? 'White' : 'Black';
  return (
    <div className="card rep-wrap rep-addline">
      <h2>Add to my book</h2>
      <p className="muted">
        As {side}: <span className="mono">{sans}</span>
      </p>
      {decks.length > 0 && (
        <>
          <h3>Into one of your {side} openings</h3>
          <ul className="rep-addline-decks">
            {decks.map((d) => (
              <li key={d.id}>
                <button className="btn" onClick={() => onPick(d)}>
                  {d.name}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Or a new opening</h3>
      <form
        className="rep-addline-new"
        onSubmit={(e) => {
          e.preventDefault();
          if (deckName.trim()) onNew(deckName.trim());
        }}
      >
        <input aria-label="Name of the new opening" value={deckName} onChange={(e) => setDeckName(e.target.value)} maxLength={80} />
        <button className="btn primary" type="submit" disabled={!deckName.trim()}>
          Create opening
        </button>
      </form>
      <p>
        <button className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </p>
    </div>
  );
}
