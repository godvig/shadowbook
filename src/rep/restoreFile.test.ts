import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apply, closeForTests, loadBackup, loadLibrary, restore } from './db';
import { backupJson } from './model/backup';
import { cardId } from './model/cards';
import { newDeck } from './model/deck';
import { restoreFile } from './restoreFile';

const day = '2026-12-23';
const deck = newDeck({ name: 'Italian', color: 'w', source: { kind: 'pgn' } }, new Date('2026-12-01T10:00:00Z'));
const file = (text: string) => ({ text: async () => text }) as File;
const DAMAGED = 'That backup is damaged, so nothing was restored.';

describe('restoring a backup from a file', () => {
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.stubGlobal('window', { confirm: () => true });
    await apply({ decks: [deck] });
  });
  afterEach(() => {
    closeForTests();
    vi.unstubAllGlobals();
  });
  const names = async () => (await loadLibrary(day)).decks.map((d) => d.name);

  it('replaces the library after a yes, and changes nothing after a no', async () => {
    const other = backupJson({ ...(await loadBackup()), decks: [{ ...deck, id: 'other', name: 'Sicilian' }] });
    vi.stubGlobal('window', { confirm: () => false });
    expect(await restoreFile(file(other), [deck], restore)).toBeNull();
    expect(await names()).toEqual(['Italian']);
    vi.stubGlobal('window', { confirm: () => true });
    expect(await restoreFile(file(other), [deck], restore)).toBe('Restored 1 opening with 0 of your moves.');
    expect(await names()).toEqual(['Sicilian']);
  });

  it('leaves the library alone when the backup is damaged', async () => {
    const v2 = (parts: object) => file(JSON.stringify({ kind: 'library', version: 2, decks: [], edges: [], cards: [], ...parts }));
    const damaged = [
      v2({ decks: [{ name: 'No id' }] }),
      v2({ decks: [null] }),
      v2({ decks: [{ ...deck, createdAt: undefined }] }),
      v2({ decks: [{ ...deck, source: undefined }] }),
      v2({ decks: [deck], edges: [{ deckId: deck.id, from: 'x' }] }),
      v2({ decks: [deck], edges: [{ deckId: deck.id, from: 'x', uci: 'e2e4', san: 'e4', to: 'y', rank: 0 }] }),
      v2({ cards: [{ id: cardId('w', 'x', 'e2e4') }] }),
      v2({ cards: [{ id: cardId('w', 'x', 'e2e4'), fsrs: { due: 'soon' } }] }),
      file(JSON.stringify({ kind: 'repertoire', entries: [{ color: 'w' }] })),
    ];
    for (const f of damaged) {
      expect(await restoreFile(f, [deck], restore)).toBe(DAMAGED);
      expect(await names()).toEqual(['Italian']);
    }
  });

  it('says what went wrong, never in the browser’s words', async () => {
    const unreadable = { text: () => Promise.reject(new DOMException('The requested file could not be read', 'NotReadableError')) } as unknown as File;
    expect(await restoreFile(unreadable, [deck], restore)).toBe('Could not read that file. Choose it again.');
    expect(await restoreFile(file('hello'), [deck], restore)).toBe('That file is not a Shadowbook backup.');
    const full = () => Promise.reject(new DOMException('Encountered full disk', 'QuotaExceededError'));
    expect(await restoreFile(file(backupJson(await loadBackup())), [deck], full)).toBe('Could not restore the backup. This browser has no storage left for Shadowbook. Free up some space and try again.');
  });
});
