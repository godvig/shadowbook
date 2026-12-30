// The "Import a practice deck" panel in "+ Add". What becomes a line, and what is left out, is in model/practice.ts.
import { useState } from 'react';
import type * as db from './db';
import { importPractice, nameFromFile, practiceMessage } from './model/practice';
import type { LibraryData } from './model/types';
import { PgnFile } from './PgnFile';

export function PracticeImport({ lib, onImported, onNotes }: { lib: LibraryData; onImported(next: LibraryData, change: db.Change): void; onNotes(lines: string[]): void }) {
  const [name, setName] = useState('');
  const [pgn, setPgn] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const r = importPractice(lib, pgn, name);
        if (r.write) onImported(r.lib, r.write);
        onNotes(practiceMessage(r));
        if (r.added.w + r.added.b + r.already) setPgn('');
      }}
    >
      <p className="muted small">
        Each game becomes a line, and only its last move is asked. The moves before it are played for you and never count as your book. A deck with the same name gets the
        new lines.
      </p>
      <PgnFile
        onError={(text) => onNotes([text])}
        onRead={(text, file) => {
          setPgn(text);
          setName(nameFromFile(file));
          onNotes([]);
        }}
      />
      <textarea className="rep-pgn" value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder="Or paste the games here" rows={6} aria-label="PGN" />
      <div className="row practice-import">
        <label>
          <span className="muted small">Name of the deck</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </label>
        <button className="btn" disabled={!pgn.trim() || !name.trim()}>
          Import
        </button>
      </div>
    </form>
  );
}
