// Addresses for sparring: whose bot it is and which page, after "#play/". A report can be linked to, and Back, Forward
// and a reload stay in the game. What follows "#" never leaves the browser, and visit counting only sees countedPath().
import type { Opponent } from './opponent';
import { PRESET_IDS } from './presets';

export type PlayPage = 'report' | 'game' | 'debrief';

export interface PlayRoute {
  /** "lichess/<name>", "chess.com/<name>", "demo", a finalist ("sindarov") or "pgn", which only this open tab knows. */
  who: string;
  page: PlayPage;
}

const NAME = /^[\w-]{2,30}$/;
const WITHOUT_NAME: string[] = ['demo', 'pgn', ...PRESET_IDS];

export function parsePlay(hash: string): PlayRoute | null {
  const [start, site, ...rest] = hash.split('/');
  if (start !== '#play') return null;
  const named = site === 'chess.com' || site === 'lichess';
  if (named ? !NAME.test(rest[0] ?? '') : !WITHOUT_NAME.includes(site)) return null;
  const page = rest[named ? 1 : 0];
  return { who: named ? `${site}/${rest[0]}` : site, page: page === 'game' || page === 'debrief' ? page : 'report' };
}

export const playHash = ({ who, page }: PlayRoute) => `#play/${who}${page === 'report' ? '' : `/${page}`}`;

/** The opponent as an address names them. */
export const whoIs = (o: Opponent): string => o.preset?.id ?? (o.site === 'chess.com' || o.site === 'lichess' ? `${o.site}/${o.username}` : o.site);

/** The sites do not tell capitals from small letters in a name. */
export const samePlayer = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** What visit counting is told: the page, never who it is about. */
export const countedPath = (view: string, pathname: string) => (view === 'match' ? pathname : view === 'home' ? '/' : `/${view}`);
