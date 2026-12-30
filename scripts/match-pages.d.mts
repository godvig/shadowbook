// Types for match-pages.mjs, so the TypeScript tests can import it.
export interface MatchPage {
  lang: string;
  /** The language's own name, used in the links between the pages. */
  label: string;
  path: string;
  ogLocale: string;
  title: string;
  description: string;
  ogTitle: string;
  ogImageAlt: string;
  eventName: string;
  heading: string;
  intro: string[];
  /** The table of games. */
  games: { heading: string; columns: string[] };
  howHeading: string;
  /** [bold lead, rest of the line]; the rest may contain HTML. */
  how: [string, string][];
  faqHeading: string;
  faq: [string, string][];
  homeLink: string;
  sourceLink: string;
}

export const SITE: string;
export const PAGES: MatchPage[];
export const RETIRED: { path: string }[];
export function renderPage(page: MatchPage): string;
export function renderRedirect(): string;
export function renderSitemap(): string;
export function fileFor(page: { path: string }): string;
