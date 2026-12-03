import { describe, expect, it } from 'vitest';
import { sansToUcis } from '../lib/chess';
import { addPath, newDeck, ownMoveIndex } from './model/deck';
import { bookExit, lineThroughYourMove, openingOf } from './leftBook';

const u = (...sans: string[]) => sansToUcis(sans);
const white = newDeck({ name: 'Italian', color: 'w', source: { kind: 'board' } });
const black = newDeck({ name: 'Caro-Kann', color: 'b', source: { kind: 'board' } });
// White: 1.e4 e5 2.Nf3 Nc6 3.Bc4. Black: 1.e4 c6 2.d4 d5.
const wEdges = [...addPath([], white, u('e4', 'e5', 'Nf3', 'Nc6', 'Bc4'))];
const bEdges = addPath([], black, u('e4', 'c6', 'd4', 'd5'));
const own = ownMoveIndex([white, black], [...wEdges, ...bEdges]);

describe('bookExit', () => {
  it('finds the first move of yours that is not in your book', () => {
    expect(bookExit(own, 'w', u('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'))).toEqual({ kind: 'left', ply: 4, played: 'f1b5', book: ['f1c4'] });
  });

  it('says where your book ends', () => {
    // Your last book move is 3.Bc4: the book has no reply of theirs after it.
    expect(bookExit(own, 'w', u('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'))).toEqual({ kind: 'ended', ply: 5 });
  });

  it('counts a transposition as in book', () => {
    // 1.Nf3 Nc6 2.e4 e5 reaches the book's position after 2.Nf3 Nc6 by another order, but 1.Nf3 is not a book move.
    expect(bookExit(own, 'w', u('Nf3', 'Nc6', 'e4', 'e5', 'Bc4')).kind).toBe('left');
    // As Black the book answers 1.e4 c6 2.d4 d5; 1.d4 c6 2.e4 d5 transposes: their 2.e4 lands in book.
    const both = ownMoveIndex([black], addPath(addPath([], black, u('e4', 'c6', 'd4', 'd5')), black, u('d4', 'c6')));
    expect(bookExit(both, 'b', u('d4', 'c6', 'e4', 'd5'))).toEqual({ kind: 'stayed' });
    // 3.Nc3 is past the end of that line.
    expect(bookExit(both, 'b', u('d4', 'c6', 'e4', 'd5', 'Nc3'))).toEqual({ kind: 'ended', ply: 4 });
  });

  it('notices when the opponent leaves first', () => {
    expect(bookExit(own, 'b', u('e4', 'c6', 'Nc3', 'd5'))).toEqual({ kind: 'theyLeft', ply: 2, played: 'b1c3' });
    expect(bookExit(own, 'b', u('d4', 'd5'))).toEqual({ kind: 'theyLeft', ply: 0, played: 'd2d4' });
  });

  it('works for both colours and for a game shorter than the book', () => {
    expect(bookExit(own, 'w', u('e4', 'e5', 'Nf3'))).toEqual({ kind: 'stayed' });
    expect(bookExit(own, 'b', u('e4', 'c6', 'd4', 'e6'))).toEqual({ kind: 'left', ply: 3, played: 'e7e6', book: ['d7d5'] });
  });

  it('is empty without an opening of that colour', () => {
    expect(bookExit(ownMoveIndex([white], wEdges), 'b', u('e4', 'e5'))).toEqual({ kind: 'empty' });
  });
});

describe('lines to save', () => {
  const game = u('e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4');
  it('runs through your move', () => {
    expect(lineThroughYourMove(game, 2, 'b')).toEqual(game.slice(0, 4));
    expect(lineThroughYourMove(game, 3, 'b')).toEqual(game.slice(0, 4));
  });
  it('cuts the opening on your move', () => {
    expect(openingOf(game, 'w', 5)).toEqual(game.slice(0, 5));
    expect(openingOf(game, 'w', 4)).toEqual(game.slice(0, 3));
    expect(openingOf(game, 'b')).toEqual(game);
  });
});
