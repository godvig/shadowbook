// Under one of your costly moves in the Debrief: the button that puts the better move into your book, or why there is
// none. What it does is in saveMove.ts.
import { useMemo, useRef, useState } from 'react';
import type { LibraryStart } from '../views/Library';
import type { Stored } from './db';
import { placeBetterMove, saveBetterMove, savedLine, whyNotSaved, type PlayedGame } from './saveMove';

const EMPTY = { decks: [], edges: [], cards: [] };

export function BetterMove({ lib, game, ply, better, label, onLib, onLibrary }: {
  /** Null when it could not be read. The button is still there: it tries again, and says why if it fails. */
  lib: Stored | null;
  game: PlayedGame;
  ply: number;
  better: string;
  /** "9.h3" for the move played at a ply, or for another move there. */
  label(ply: number, san?: string): string;
  /** The Library after a save, or as another tab left it. */
  onLib(lib: Stored): void;
  onLibrary(start: LibraryStart): void;
}) {
  const [saved, setSaved] = useState<{ text: string; deckId: string; line: string[] } | null>(null);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const place = useMemo(() => placeBetterMove(lib ?? EMPTY, game, ply, better), [lib, game, ply, better]);
  const move = label(ply, better);

  const save = async () => {
    if (busy.current || saved) return;
    busy.current = true;
    setError('');
    try {
      const r = await saveBetterMove(game, ply, better);
      if (r.place?.kind === 'add') setSaved({ text: savedLine({ ...r.place, learn: r.learn, move }), deckId: r.place.deck.id, line: r.place.line });
      onLib(r.lib);
    } catch (e) {
      setError(`Could not add ${move} to your book. ${whyNotSaved(e)}`);
    }
    busy.current = false;
  };
  const show = ({ deckId, line }: { deckId: string; line: string[] }) => (
    <button className="btn small ghost" onClick={() => onLibrary({ fill: { color: game.color, line, deckId } })}>
      Show in Library
    </button>
  );

  if (!saved && !place) return null;
  const canAdd = saved || place?.kind === 'add';
  let text = '';
  if (saved) text = saved.text;
  else if (place?.kind === 'inBook') text = `${move} is in your book already.`;
  else if (place?.kind === 'otherMove') text = `Your book says ${label(ply, place.san)} here.`;
  else if (place?.kind === 'afterCostly') text = `This position came from ${label(place.ply)}, which also cost you, so it does not belong in your book.`;
  return (
    <>
      {canAdd && (
        <div className="row mt-2">
          {/* It stays in its place when it is done: the focus is kept, and a second click does nothing. */}
          <button className="btn small" aria-disabled={saved ? true : undefined} onClick={save}>
            {saved ? 'Added' : `Add ${move} to my book`}
          </button>
          {saved && show(saved)}
        </div>
      )}
      <div role="status" className={canAdd && text ? 'mt-2' : undefined}>
        {text}
      </div>
      {!saved && place?.kind === 'otherMove' && <div className="row mt-2">{show(place)}</div>}
      {error && (
        <p className="notice error mt-2 mb-0" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
