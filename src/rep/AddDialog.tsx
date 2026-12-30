// "+ Add": every way into the Library, building from your own games first. A small menu; each choice opens its panel.
import { useEffect, useRef, useState } from 'react';
import type * as db from './db';
import { FromGames } from './FromGames';
import type { GamesSite } from './model/fromGames';
import { chapterSource, fetchStudy, pgnSource } from './lichessStudy';
import type { Backup } from './model/backup';
import { importMessage, importText } from './model/importer';
import { loadOpenings } from './model/openings';
import type { Card, Color, LibraryData } from './model/types';
import { PgnFile } from './PgnFile';
import { PracticeImport } from './PracticeImport';
import { restoreFile } from './restoreFile';

export type AddPanel = 'games' | 'study' | 'pgn' | 'practice' | 'board' | 'backup';

const CHOICES: { id: AddPanel; title: string; text: string }[] = [
  { id: 'games', title: 'Build openings from your games', text: 'From what you play on chess.com or Lichess. No study needed.' },
  { id: 'study', title: 'Import a Lichess study', text: 'Each chapter becomes an opening, with its notes and arrows.' },
  { id: 'pgn', title: 'Paste PGN', text: 'One or more games with variations.' },
  { id: 'practice', title: 'Import a practice deck', text: 'Positions to drill from a PGN file. Only the last move of each game is asked.' },
  { id: 'board', title: 'Start on the board', text: 'An empty opening you fill by playing moves.' },
  { id: 'backup', title: 'Restore a backup', text: 'A file from "Download backup".' },
];

export function AddDialog(props: {
  open: AddPanel | 'menu' | null;
  lib: LibraryData;
  cards: Map<string, Card>;
  /** Prefill for "Build decks from your games". */
  initial?: { site: GamesSite; username: string };
  onClose(): void;
  onImported(next: LibraryData, change: db.Change, firstId?: string): void;
  /** Decks built from games were saved: close, and say so on the shelf. */
  onBuilt(next: LibraryData, change: db.Change, message: string): void;
  onNewDeck(color: Color): void;
  onRestore(b: Backup): Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [panel, setPanel] = useState<AddPanel | 'menu'>('menu');
  const [busy, setBusy] = useState(false);
  const [study, setStudy] = useState('');
  const [pgn, setPgn] = useState('');
  const [color, setColor] = useState<Color>('w');
  const [notes, setNotes] = useState<string[]>([]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) {
      setPanel(props.open);
      setNotes([]);
      d.showModal();
    } else if (!props.open && d.open) d.close();
  }, [props.open]);

  /** True when something came in. */
  const runImport = async (text: string, source: Parameters<typeof importText>[2]['source']): Promise<boolean> => {
    const openings = await loadOpenings().catch(() => null);
    let r: ReturnType<typeof importText>;
    try {
      r = importText(props.lib, text, { color, source, openings: openings ?? {} });
    } catch {
      setNotes(['Could not read those moves, so nothing was imported.']);
      return false;
    }
    if (r.decks.length) props.onImported(r.lib, { decks: r.write.decks, edges: r.write.edges, cards: r.write.cardsAdded, deleteCards: r.write.cardsRemoved }, r.decks[0].deck.id);
    setNotes([...importMessage(r), ...(openings ? [] : ['The opening names did not load, so a new opening may be named by its first moves. You can change the name on its page.'])]);
    return r.decks.length > 0;
  };

  const show = (p: AddPanel | 'menu') => {
    setPanel(p);
    setNotes([]);
  };
  const choice = CHOICES.find((c) => c.id === panel);

  return (
    <dialog ref={ref} className="add-dialog" onClose={props.onClose} aria-labelledby="add-title">
      <div className="add-head">
        {panel !== 'menu' && (
          <button className="link" onClick={() => show('menu')}>
            ← All ways to add
          </button>
        )}
        <h2 id="add-title">{choice?.title ?? 'Add to your library'}</h2>
        <button className="btn small ghost add-close" onClick={props.onClose} aria-label="Close">
          ✕
        </button>
      </div>

      {panel === 'menu' && (
        <ul className="add-menu">
          {CHOICES.map((c, i) => (
            <li key={c.id}>
              <button className={`add-choice${i === 0 ? ' first' : ''}`} onClick={() => show(c.id)}>
                <b>{c.title}</b>
                <span className="muted small">{c.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {panel === 'games' && <FromGames lib={props.lib} cards={props.cards} initial={props.initial} onSaved={props.onBuilt} />}

      {panel === 'study' && (
        <form
          className="rep-study"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const { ref: at, pgn: text } = await fetchStudy(study);
              if (await runImport(text, (g) => chapterSource(g.tags, at))) setStudy('');
            } catch (err) {
              setNotes([(err as Error).message]);
            }
            setBusy(false);
          }}
        >
          <p className="muted small">
            Paste a link to a public or unlisted study, or to one chapter. Each chapter becomes an opening, White or Black by its board orientation. Importing the same
            study again updates those openings and never removes your moves.
          </p>
          <input value={study} onChange={(e) => setStudy(e.target.value)} placeholder="https://lichess.org/study/…" aria-label="Lichess study link" />
          <button className="btn" disabled={!study.trim() || busy}>
            {busy ? 'Importing…' : 'Import study'}
          </button>
        </form>
      )}

      {panel === 'pgn' && (
        <div>
          <p className="muted small">Each game becomes an opening; every variation, comment, sign and arrow is kept.</p>
          <PgnFile
            onError={(text) => setNotes([text])}
            onRead={(text) => {
              setPgn(text);
              setNotes([]);
            }}
          />
          <textarea className="rep-pgn" value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder={'1. e4 e5 2. Nf3 Nc6 3. Bb5 (3. Bc4 Bc5 4. c3) 3... a6 *'} rows={6} aria-label="PGN" />
          <div className="row">
            <label className="rep-check">
              <span className="muted small">Games without an Orientation tag are</span>
              <select value={color} onChange={(e) => setColor(e.target.value as Color)} aria-label="Colour for games without orientation">
                <option value="w">White</option>
                <option value="b">Black</option>
              </select>
            </label>
            <button
              className="btn"
              disabled={!pgn.trim() || busy}
              onClick={async () => {
                if (await runImport(pgn, (g) => pgnSource(g.tags))) setPgn('');
              }}
            >
              Import
            </button>
          </div>
        </div>
      )}

      {panel === 'practice' && <PracticeImport lib={props.lib} onImported={props.onImported} onNotes={setNotes} />}

      {panel === 'board' && (
        <div>
          <p className="muted small">Start an empty opening and add moves by playing them, for both sides.</p>
          <div className="row">
            <button className="btn" onClick={() => props.onNewDeck('w')}>
              New White opening
            </button>
            <button className="btn" onClick={() => props.onNewDeck('b')}>
              New Black opening
            </button>
          </div>
        </div>
      )}

      {panel === 'backup' && (
        <div>
          <p className="muted small">Restoring replaces your whole library with the backup.</p>
          <input
            type="file"
            accept="application/json"
            aria-label="Backup file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              const said = f && (await restoreFile(f, props.lib.decks, props.onRestore));
              if (said) setNotes([said]);
            }}
          />
        </div>
      )}

      <div role="status">
        {notes.length > 0 && (
          <ul className="rep-notes muted small">
            {notes.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
