import { useSyncExternalStore } from 'react';
import type { Game, Site } from './types';
import type { TodaySummary } from '../rep/model/today';
import type { BackupState } from '../rep/model/backupReminder';

/** Fetched games are cached per player in IndexedDB, so re-scouting is instant. */
export interface CachedPlayer {
  key: string;
  site: Site;
  username: string;
  fetchedAt: number;
  games: Game[];
}

const DB_NAME = 'shadowbook';
const STORE = 'players';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export const playerKey = (site: Site, username: string) => `${site}:${username.toLowerCase()}`;

export async function loadPlayer(site: Site, username: string): Promise<CachedPlayer | undefined> {
  try {
    return await run<CachedPlayer | undefined>('readonly', (s) => s.get(playerKey(site, username)));
  } catch {
    return undefined;
  }
}

export async function savePlayer(p: Omit<CachedPlayer, 'key'>): Promise<void> {
  try {
    await run('readwrite', (s) => s.put({ ...p, key: playerKey(p.site, p.username) }));
  } catch {
    // Private browsing or storage full: sparring still works, just without the cache.
  }
}

export async function recentPlayers(): Promise<Omit<CachedPlayer, 'games'>[]> {
  try {
    const all = await run<CachedPlayer[]>('readonly', (s) => s.getAll());
    return all
      .sort((a, b) => b.fetchedAt - a.fetchedAt)
      .slice(0, 6)
      .map(({ key, site, username, fetchedAt }) => ({ key, site, username, fetchedAt }));
  } catch {
    return [];
  }
}

/**
 * Who "you" are: a site and a username, told once and kept only in this browser (localStorage). The forms that ask for
 * your own games are filled in from it; forms about an opponent never are. This is not the match hub's "Log in with
 * Lichess" (src/live/lichessAuth.ts) and is never linked to it: that is an OAuth token for posting, this is only a name
 * typed in to fetch public games.
 */
export interface Identity {
  site: 'chesscom' | 'lichess';
  username: string;
}

const IDENTITY_KEY = 'shadowbook.you';
const IDENTITY_EVENT = 'shadowbook-identity';

function local(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function readIdentity(raw: string | null): Identity | null {
  try {
    const v = JSON.parse(raw ?? 'null');
    if ((v?.site === 'chesscom' || v?.site === 'lichess') && typeof v.username === 'string' && v.username.trim()) return { site: v.site, username: v.username.trim() };
  } catch {
    // Not ours, or edited by hand: as if nothing were saved.
  }
  return null;
}

export const loadIdentity = (): Identity | null => readIdentity(local()?.getItem(IDENTITY_KEY) ?? null);

/** Saves, or with null removes, the identity. Nothing else is touched. */
export function saveIdentity(i: Identity | null): void {
  try {
    if (i) local()?.setItem(IDENTITY_KEY, JSON.stringify({ site: i.site, username: i.username.trim() }));
    else local()?.removeItem(IDENTITY_KEY);
  } catch {
    // Storage blocked or full: the forms still work, they just are not filled in next time.
  }
  window.dispatchEvent(new Event(IDENTITY_EVENT));
}

let cached: { raw: string | null; value: Identity | null } = { raw: null, value: null };
const subscribe = (fn: () => void) => {
  window.addEventListener(IDENTITY_EVENT, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(IDENTITY_EVENT, fn);
    window.removeEventListener('storage', fn);
  };
};
const snapshot = () => {
  const raw = local()?.getItem(IDENTITY_KEY) ?? null;
  if (raw !== cached.raw) cached = { raw, value: readIdentity(raw) };
  return cached.value;
};

/** The identity, kept current when it is saved or removed here or in another tab. */
export const useIdentity = () => useSyncExternalStore(subscribe, snapshot, () => null);

/** Your rating, as last chosen in a report: the bot and the debrief judge positions for players like you. */
const YOUR_ELO_KEY = 'shadowbook.rating';

export const loadYourElo = (): number => Number(local()?.getItem(YOUR_ELO_KEY)) || 1500;

export function saveYourElo(elo: number): void {
  try {
    local()?.setItem(YOUR_ELO_KEY, String(elo));
  } catch {
    // Storage blocked or full: it has to be chosen again next time.
  }
}

/**
 * The Library's "Today" summary (see rep/model/today.ts), written by the Library after every change. Home reads only
 * this key, so showing the box never opens the Library's database or loads its code.
 */
const TODAY_KEY = 'shadowbook.today';

export function loadTodaySummary(): TodaySummary | null {
  try {
    const v = JSON.parse(local()?.getItem(TODAY_KEY) ?? 'null');
    return v?.v === 1 && Array.isArray(v.due) ? (v as TodaySummary) : null;
  } catch {
    return null;
  }
}

export function saveTodaySummary(s: TodaySummary | null): void {
  try {
    if (s) local()?.setItem(TODAY_KEY, JSON.stringify(s));
    else local()?.removeItem(TODAY_KEY);
  } catch {
    // Storage blocked or full: Home simply shows no box.
  }
}

/** When a Library backup was last downloaded, and whether its reminder is hidden (see rep/model/backupReminder.ts). */
const BACKUP_KEY = 'shadowbook.backup';

export function loadBackupState(): BackupState {
  try {
    const v = JSON.parse(local()?.getItem(BACKUP_KEY) ?? 'null');
    return v && typeof v === 'object' ? { lastAt: typeof v.lastAt === 'string' ? v.lastAt : undefined, snoozeUntil: typeof v.snoozeUntil === 'string' ? v.snoozeUntil : undefined } : {};
  } catch {
    return {};
  }
}

export function saveBackupState(s: BackupState): void {
  try {
    local()?.setItem(BACKUP_KEY, JSON.stringify(s));
  } catch {
    // Storage blocked or full: the reminder may come back, nothing else changes.
  }
}
