// Real, crawlable addresses for the match hub, one per language. The old #match link redirects to the English one.
// The pages themselves are written by scripts/match-pages.mjs; a test keeps paths and titles in step with it.
export type MatchLang = 'en' | 'sv';

export interface MatchPageInfo {
  path: string;
  /** Browser tab title, the same as the page's <title>. */
  title: string;
  /** Shown above the hub on the translated page: the app is in English, the description further down is not. */
  note?: string;
}

export const MATCH_PAGES: Record<MatchLang, MatchPageInfo> = {
  en: {
    path: '/world-chess-championship-2026/',
    title: 'Sindarov beat Gukesh 7½–5½: World Chess Championship 2026',
  },
  sv: {
    path: '/sv/schack-vm-2026/',
    title: 'Schack-VM 2026: Sindarov slog Gukesh med 7½–5½',
    note: 'Läs om matchen på svenska ↓',
  },
};

export const MATCH_PATH = MATCH_PAGES.en.path;

/** Which language's match page this address is, or null when it is not a match page. */
export function matchLang(pathname: string): MatchLang | null {
  const withSlash = pathname.endsWith('/') ? pathname : `${pathname}/`;
  for (const lang of Object.keys(MATCH_PAGES) as MatchLang[]) if (MATCH_PAGES[lang].path === withSlash) return lang;
  return null;
}

export const isMatchPath = (pathname: string) => matchLang(pathname) !== null;
