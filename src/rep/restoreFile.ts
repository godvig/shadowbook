// "Restore a backup", from the "+ Add" dialog and from Settings: read the file, ask first, and say how it went.
import { parseBackup, type Backup } from './model/backup';
import { countDecks } from './model/deck';
import type { Deck } from './model/types';
import { whyNotSaved } from './saveMove';

/** What to tell the person, or null when they said no. `have` is what the backup would replace. */
export async function restoreFile(file: File, have: Deck[], onRestore: (b: Backup) => Promise<void>): Promise<string | null> {
  const text = await file.text().catch(() => null);
  if (text === null) return 'Could not read that file. Choose it again.';
  let b: Backup;
  try {
    b = parseBackup(text);
  } catch (e) {
    return (e as Error).message;
  }
  const decks = countDecks(b.decks);
  if (have.length && !window.confirm(`Replace your library (${countDecks(have)}) with this backup (${decks})? This cannot be undone.`)) return null;
  try {
    await onRestore(b);
  } catch (e) {
    return `Could not restore the backup. ${whyNotSaved(e)}`;
  }
  return `Restored ${decks} with ${b.cards.length} of your moves.`;
}
