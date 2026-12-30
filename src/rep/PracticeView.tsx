// The page of a practice deck: its lines with the move to find in each. There is no move tree, since the deck holds
// only those moves (see model/practice.ts).
import { ucisToSanLine } from '../lib/chess';
import { DeckName } from './DeckName';
import { GlyphMark } from './marks';
import { turnOf } from './model/deck';
import { practiceLines } from './model/practice';
import type { Edge, PracticeDeck } from './model/types';
import { moveNumber } from './tree';

export function PracticeView(props: {
  deck: PracticeDeck;
  edges: Edge[];
  review: number;
  learn: number;
  /** Whether training has anything to ask now. */
  due: boolean;
  onBack(): void;
  onRename(name: string): void;
  onTrain(): void;
  onExport(): void;
  onCopy(): void;
  onRemove(line: Edge): void;
  onReset(): void;
  onDelete(): void;
}) {
  const { deck, edges } = props;
  return (
    <div className="deck-view practice-view">
      <div className="deck-head">
        <button className="link" onClick={props.onBack}>
          ← Your library
        </button>
        <DeckName name={deck.name} label="Practice deck name" onRename={props.onRename} />
        <span className="muted small">
          Practice deck · {edges.length} line{edges.length === 1 ? '' : 's'} · {props.review} to review · {props.learn} to learn
        </span>
      </div>
      <div className="row deck-controls">
        <button className="btn small primary" disabled={!props.due} onClick={props.onTrain}>
          Train
        </button>
        <button className="btn small" disabled={!edges.length} onClick={props.onExport}>
          Export PGN
        </button>
        <button className="btn small" disabled={!edges.length} onClick={props.onCopy}>
          Copy PGN
        </button>
      </div>
      <div className="card">
        <h2>Lines</h2>
        <p className="muted small">Only the last move of each line is asked. None of the moves count as your book.</p>
        {edges.length ? (
          <ul className="practice-lines">
            {practiceLines(edges).map((e) => (
              <li key={`${e.from}|${e.uci}`}>
                <div>
                  <p>
                    <b>{e.label ?? 'Line without a name'}</b>
                  </p>
                  <p className="small">
                    {turnOf(e.from) === 'w' ? 'White' : 'Black'} finds{' '}
                    <b>
                      {moveNumber(e.path!.length + 1)}
                      {e.san}
                    </b>
                    <GlyphMark glyph={e.glyph} />
                  </p>
                  <p className="rep-line">{ucisToSanLine([...e.path!, e.uci])}</p>
                </div>
                <button className="btn small ghost" onClick={() => props.onRemove(e)} aria-label={`Remove ${e.label ?? `the line to ${e.san}`}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small">This deck has no lines left. Import a PGN file with the same name to fill it again.</p>
        )}
        <div className="deck-settings">
          <button className="btn small ghost" disabled={!edges.length} onClick={props.onReset}>
            Reset progress
          </button>
          <button className="btn small ghost" onClick={props.onDelete}>
            Delete practice deck
          </button>
        </div>
      </div>
    </div>
  );
}
