// "Your library" (design B): deck cards, most due first, and the starter openings below.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Today } from './model/today';
import { TodayBox } from './TodayBox';
import { countDecks } from './model/deck';
import type { BookDeck, PracticeDeck } from './model/types';
import { MiniBoard } from './MiniBoard';
import { sourceLabel } from './DeckView';
import type { Starter } from './starters';
import { scrollBehavior } from '../lib/motion';

export interface DeckInfo {
  deck: BookDeck;
  /** Cards of the deck at or after its start move. */
  total: number;
  learned: number;
  /** Learned moves that are due. */
  review: number;
  /** Moves never trained. */
  learn: number;
  /** What training this opening now holds: the reviews and today's share of new moves. */
  due: number;
  signature: string;
}

export interface PracticeInfo {
  deck: PracticeDeck;
  lines: number;
  review: number;
  learn: number;
  due: number;
}

const colorName = (c: BookDeck['color']) => (c === 'w' ? 'White' : 'Black');
const STEP = 3;

export function Shelf(props: {
  /** The openings. */
  decks: DeckInfo[];
  practice: PracticeInfo[];
  /** Positions in the library, each counted once. */
  moves: number;
  today: Today;
  /** Show the quiet backup line; "Not now" calls onLater. */
  remindBackup: boolean;
  onLater(): void;
  starters: (Starter & { signature: string; moves: number; deckId?: string })[];
  onOpen(id: string): void;
  onTrain(id: string): void;
  onTrainAll(): void;
  onAdd(panel?: 'games' | 'practice'): void;
  onAddStarter(id: string): void;
  onPreviewStarter(id: string): void;
  onBackup(): void;
  onInsights(): void;
  onShare(): void;
  onProgress(): void;
  onSettings(): void;
}) {
  const [filter, setFilter] = useState<'all' | 'w' | 'b'>('all');
  const [shown, setShown] = useState(STEP * 2);
  const ordered = useMemo(() => {
    const recent = (d: BookDeck) => d.lastTrainedAt ?? '';
    return props.decks
      .filter((d) => filter === 'all' || d.deck.color === filter)
      .sort((a, b) => b.due - a.due || recent(b.deck).localeCompare(recent(a.deck)) || b.deck.updatedAt.localeCompare(a.deck.updatedAt));
  }, [props.decks, filter]);
  const empty = !props.decks.length && !props.practice.length;

  return (
    <div className="shelf">
      <div className="shelf-head">
        <div>
          <h1>Your library</h1>
          {!empty && (
            <p className="muted">
              {countDecks([...props.decks, ...props.practice].map((d) => d.deck))} · {props.moves} move{props.moves === 1 ? '' : 's'}
            </p>
          )}
        </div>
        <div className="row">
          <button className={`btn${empty ? '' : ' ghost'}`} onClick={() => props.onAdd()}>
            + Add
          </button>
          <button className="btn ghost" onClick={props.onInsights}>
            Insights
          </button>
          {!empty && (
            <button className="btn ghost" onClick={props.onProgress}>
              Progress
            </button>
          )}
        </div>
      </div>

      {!empty && <TodayBox today={props.today} onStart={props.onTrainAll} />}
      {!empty && props.remindBackup && (
        <p className="row small backup-nudge" role="status">
          <span>Your openings are stored only in this browser. Download a backup.</span>
          <button className="btn small" onClick={props.onBackup}>
            Download backup
          </button>
          <button className="btn small ghost" onClick={props.onLater}>
            Not now
          </button>
        </p>
      )}

      {!props.decks.length ? (
        <div className="card shelf-welcome">
          <h2>Start your library</h2>
          <p>Your library holds the openings you play and brings each of your moves back just before you would forget it.</p>
          <p>
            Made a mistake you keep repeating?{' '}
            <button className="text-link" onClick={() => props.onAdd('practice')}>
              Import a practice deck
            </button>{' '}
            and drill just that move.
          </p>
          <div className="row">
            <button className="btn primary" onClick={() => props.onAdd('games')}>
              Build openings from my games
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="row shelf-filter" role="group" aria-label="Show openings for">
            {(['all', 'w', 'b'] as const).map((f) => (
              <button key={f} className="btn small" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All' : colorName(f)}
              </button>
            ))}
            <span className="muted small">Most waiting first</span>
          </div>
          <ul className="shelf-grid">
            {ordered.slice(0, shown).map((d) => (
              <li key={d.deck.id} className="card deck-card">
                <button className="deck-card-board" onClick={() => props.onOpen(d.deck.id)} aria-label={`Open ${d.deck.name}`}>
                  <MiniBoard fen={d.signature} orientation={d.deck.color} label={`${d.deck.name}, ${colorName(d.deck.color)}`} />
                </button>
                <p className="eyebrow">{colorName(d.deck.color)}</p>
                <h2>{d.deck.name}</h2>
                <p className="muted small">
                  {d.total} move{d.total === 1 ? '' : 's'} · {sourceLabel(d.deck)}
                </p>
                <div className="bar" role="progressbar" aria-label="Learned" aria-valuenow={d.total ? Math.round((100 * d.learned) / d.total) : 0} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${d.total ? (100 * d.learned) / d.total : 0}%` }} />
                </div>
                <p className="small">
                  {d.total ? Math.round((100 * d.learned) / d.total) : 0}% learned · <b>{d.review}</b> to review · {d.learn} to learn
                </p>
                <div className="row">
                  <button className={`btn small${d.due ? ' primary' : ''}`} disabled={!d.due} onClick={() => props.onTrain(d.deck.id)}>
                    Train
                  </button>
                  <button className="btn small" onClick={() => props.onOpen(d.deck.id)}>
                    Open
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {ordered.length > STEP * 2 && (
            <div className="shelf-more">
              <button className="btn small ghost" onClick={() => setShown(shown >= ordered.length ? STEP * 2 : shown + STEP)}>
                {shown >= ordered.length ? 'Show less' : `Show ${Math.min(STEP, ordered.length - shown)} more`}
              </button>
            </div>
          )}
        </>
      )}

      {props.practice.length > 0 && <Practice decks={props.practice} onTrain={props.onTrain} onOpen={props.onOpen} />}

      <Starters starters={props.starters} onAdd={props.onAddStarter} onPreview={props.onPreviewStarter} onOpen={props.onOpen} />

      {!empty && (
        <p className="shelf-foot muted small">
          The library lives in this browser only.{' '}
          <button className="link" onClick={props.onBackup}>
            Download backup
          </button>{' '}
          ·{' '}
          <button className="link" onClick={props.onShare}>
            Send to Lichess
          </button>{' '}
          ·{' '}
          <button className="link" onClick={props.onSettings}>
            Settings
          </button>
        </p>
      )}
    </div>
  );
}

/** Practice decks have a heading of their own: they are positions to drill, not openings you play. */
function Practice({ decks, onTrain, onOpen }: { decks: PracticeInfo[]; onTrain(id: string): void; onOpen(id: string): void }) {
  return (
    <section className="shelf-practice" aria-labelledby="practice-title">
      <h2 id="practice-title">Practice</h2>
      <ul className="shelf-grid">
        {decks.map((d) => (
          <li key={d.deck.id} className="card deck-card">
            <h3>{d.deck.name}</h3>
            <p className="small">
              {d.lines} line{d.lines === 1 ? '' : 's'} · <b>{d.review}</b> to review · {d.learn} to learn
            </p>
            <div className="row">
              <button className={`btn small${d.due ? ' primary' : ''}`} disabled={!d.due} onClick={() => onTrain(d.deck.id)} aria-label={`Train ${d.deck.name}`}>
                Train
              </button>
              <button className="btn small" onClick={() => onOpen(d.deck.id)} aria-label={`Open ${d.deck.name}`}>
                Open
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Starters({ starters, onAdd, onPreview, onOpen }: { starters: Parameters<typeof Shelf>[0]['starters']; onAdd(id: string): void; onPreview(id: string): void; onOpen(id: string): void }) {
  const row = useRef<HTMLUListElement>(null);
  const [first, setFirst] = useState(0);
  const [perView, setPerView] = useState(3);
  const measure = () => {
    const el = row.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (!el || !card) return;
    const step = card.getBoundingClientRect().width + parseFloat(getComputedStyle(el).columnGap || '0');
    setFirst(Math.round(el.scrollLeft / step));
    setPerView(Math.max(1, Math.round((el.clientWidth + 1) / step)));
  };
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const page = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * row.current.clientWidth, behavior: scrollBehavior() });
  const last = Math.min(starters.length, first + perView);

  return (
    <section className="starters" aria-labelledby="starters-title">
      <div className="shelf-head">
        <div>
          <h2 id="starters-title">Start from a classic</h2>
          <p className="muted small">{starters.length} common openings with the main ideas explained.</p>
        </div>
        <div className="row">
          <span className="muted small" aria-live="polite">
            {last > first + 1 ? `${first + 1}–${last}` : first + 1} of {starters.length}
          </span>
          <button className="btn small icon" onClick={() => page(-1)} disabled={first === 0} aria-label="Previous openings">
            ‹
          </button>
          <button className="btn small icon" onClick={() => page(1)} disabled={last >= starters.length} aria-label="Next openings">
            ›
          </button>
        </div>
      </div>
      <ul className="starter-row" ref={row} onScroll={measure}>
        {starters.map((s) => (
          <li key={s.id} className="card deck-card">
            <button className="deck-card-board" onClick={() => onPreview(s.id)} aria-label={`Preview ${s.name}`}>
              <MiniBoard fen={s.signature} orientation={s.color} label={`${s.name}, ${colorName(s.color)}`} />
            </button>
            <p className="eyebrow">{colorName(s.color)}</p>
            <h3>{s.name}</h3>
            <p className="small">{s.pitch}</p>
            <p className="muted small">{s.moves} moves with the ideas explained</p>
            <div className="row">
              {s.deckId ? (
                <>
                  <span className="pill">In your library</span>
                  <button className="btn small" onClick={() => onOpen(s.deckId!)}>
                    Open
                  </button>
                </>
              ) : (
                <>
                  <button className="btn small primary" onClick={() => onAdd(s.id)}>
                    Add to my library
                  </button>
                  <button className="btn small" onClick={() => onPreview(s.id)}>
                    Preview
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

