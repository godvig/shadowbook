// The Debrief's line about your own book: where this game left it, and one step to act on that.
import { useEffect, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { playUci } from '../lib/chess';
import type { Color } from '../lib/types';
import type { LibraryStart } from '../views/Library';
import { loadLibrary } from './db';
import { bookExit, lineThroughYourMove, openingOf, type BookExit } from './leftBook';
import { ownMoveIndex } from './model/deck';

const colorName = (c: Color) => (c === 'w' ? 'White' : 'Black');

export function YourBook({ you, ucis, sans, fens, name, onLibrary }: {
  you: Color;
  ucis: string[];
  sans: string[];
  /** Position before each ply, and the final one. */
  fens: string[];
  /** Default name for an opening saved from this game. */
  name: string;
  onLibrary(start: LibraryStart): void;
}) {
  const [exit, setExit] = useState<BookExit | null>(null);
  useEffect(() => {
    let alive = true;
    loadLibrary(new Date().toISOString().slice(0, 10))
      .then((lib) => alive && setExit(bookExit(ownMoveIndex(lib.decks, lib.edges), you, ucis)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [you, ucis]);
  if (!exit) return null;

  const label = (ply: number, san = sans[ply]) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'}${san}`;
  const moveNo = (ply: number) => Math.floor(ply / 2) + 1;
  const add = (line: string[]) => onLibrary({ add: { color: you, line, name } });
  const addButton = (line: string[]) =>
    line.length && (line.length % 2 === 1 ? 'w' : 'b') === you ? (
      <button className="btn small" onClick={() => add(line)}>
        Add this move to my book
      </button>
    ) : null;

  let text: string;
  let actions: ReactNode = null;
  if (exit.kind === 'empty') {
    text = `Your Library has no ${colorName(you)} opening yet.`;
    actions = (
      <button className="btn small" onClick={() => add(openingOf(ucis, you))}>
        Save this opening to your Library
      </button>
    );
  } else if (exit.kind === 'left') {
    const book = playUci(new Chess(fens[exit.ply]), exit.book[0]).san;
    text = `You left your book at move ${moveNo(exit.ply)} (you played ${label(exit.ply)}, your book says ${label(exit.ply, book)}).`;
    actions = (
      <>
        <button className="btn small" onClick={() => onLibrary({ train: { color: you, line: ucis.slice(0, exit.ply) } })}>
          Train this position
        </button>
        {addButton(ucis.slice(0, exit.ply + 1))}
      </>
    );
  } else if (exit.kind === 'ended') {
    text = exit.ply ? `Your book ends at move ${moveNo(exit.ply - 1)}, after ${label(exit.ply - 1)}.` : 'Your book has no first move here.';
    actions = addButton(lineThroughYourMove(ucis, exit.ply, you));
  } else if (exit.kind === 'theyLeft') {
    text = `You stayed in your book. They left it at move ${moveNo(exit.ply)} with ${label(exit.ply)}.`;
    actions = addButton(lineThroughYourMove(ucis, exit.ply, you));
  } else text = 'You stayed in your book the whole game. Well prepared.';

  return (
    <div className="line-item">
      <span className="tag">Your book</span>
      <div style={{ flex: 1 }}>
        {text}
        {actions && (
          <div className="row" style={{ marginTop: 8 }}>
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
