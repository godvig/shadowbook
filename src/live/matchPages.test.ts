import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAGES, RETIRED, SITE, fileFor, renderPage, renderRedirect, renderSitemap } from '../../scripts/match-pages.mjs';
import type { MatchArchive } from './archive';
import { MATCH_PAGES, isMatchPath, matchLang, type MatchLang } from './routes';

const root = resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');

describe('match pages', () => {
  it('has one written page per language the app knows', () => {
    expect(PAGES.map((p) => p.lang).sort()).toEqual(Object.keys(MATCH_PAGES).sort());
  });

  for (const page of PAGES) {
    const info = MATCH_PAGES[page.lang as MatchLang];

    it(`${page.lang}: is generated into a git-ignored folder`, () => {
      const top = fileFor(page).split('/')[0];
      expect(read('.gitignore')).toContain(`/${top}/`);
    });

    it(`${page.lang}: path and title match the app`, () => {
      expect(page.path).toBe(info.path);
      expect(page.title).toBe(info.title);
    });

    it(`${page.lang}: head tags point to itself and to every other language`, () => {
      const html = renderPage(page);
      expect(html).toContain(`<html lang="${page.lang}">`);
      expect(html).toContain(`<link rel="canonical" href="${SITE}${page.path}" />`);
      for (const other of PAGES) expect(html).toContain(`<link rel="alternate" hreflang="${other.lang}" href="${SITE}${other.path}" />`);
      expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${SITE}${MATCH_PAGES.en.path}" />`);
    });

    it(`${page.lang}: structured data is valid JSON with all five questions`, () => {
      const json = renderPage(page).match(/<script type="application\/ld\+json">\n([\s\S]*?)\n\s*<\/script>/)![1];
      const [event, faq] = JSON.parse(json) as [{ name: string; startDate: string; endDate: string; url: string }, { mainEntity: unknown[] }];
      expect(event.name).toBe(page.eventName);
      expect(event.startDate).toBe('2026-11-24');
      expect(event.endDate).toBe('2026-12-10');
      expect(event.url).toBe(`${SITE}${page.path}`);
      expect(faq.mainEntity).toHaveLength(5);
    });

    it(`${page.lang}: has one h1, the page heading, and skips no heading level`, () => {
      const html = renderPage(page);
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).toContain(`<h1 id="seo-h">`);
      const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
      levels.forEach((level, i) => i > 0 && expect(level).toBeLessThanOrEqual(levels[i - 1] + 1));
    });

    const text = [page.title, page.description, page.ogTitle, page.heading, ...page.intro, ...page.how.flat(), ...page.faq.flat()].join(' ');

    it(`${page.lang}: title and description fit a search result`, () => {
      expect(page.title.length).toBeLessThanOrEqual(60);
      expect(page.description.length).toBeGreaterThanOrEqual(70);
      expect(page.description.length).toBeLessThanOrEqual(160);
    });

    it(`${page.lang}: says how the match ended, and offers nothing that is over`, () => {
      for (const n of ['7½–5½', '13', '14', '24', '10', '11']) expect(text).toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
      expect(text).not.toMatch(/\b(live|locks|leaderboard|topplistan?)\b|predict every|tippa varje/i);
    });

    it(`${page.lang}: lists every game with a link to its review`, () => {
      const { games } = JSON.parse(read('public/match/wcc2026.json')) as MatchArchive;
      const body = renderPage(page).match(/<tbody>([\s\S]*)<\/tbody>/)![1];
      const rows = body.trim().split('\n').map((row) => row.replace(/<[^>]+>/g, '|').split('|').filter((cell) => cell.trim()));
      expect(rows).toHaveLength(13);
      expect(rows[0]).toEqual(['1', 'Sindarov', 'Gukesh', '½–½', "Ruy Lopez: Berlin Defense, l'Hermet Variation, Berlin Wall Defense"]);
      expect(rows[10]).toEqual(['11', 'Sindarov', 'Gukesh', '0–1', "King's Indian Attack"]);
      for (const g of games) expect(body).toContain(`<a href="#game/${g.id}">${g.id}</a>`);
    });

    it(`${page.lang}: is in the sitemap and in the build`, () => {
      expect(read('public/sitemap.xml')).toContain(`<loc>${SITE}${page.path}</loc>`);
    });
  }

  it('sends the retired addresses on to the English page, without starting the app', () => {
    expect(RETIRED.map((page) => page.path)).toEqual(['/uz/shaxmat-jahon-chempionati-2026/', '/hi/vishwa-shatranj-championship-2026/']);
    const html = renderRedirect();
    expect(html).toContain(`<link rel="canonical" href="${SITE}${MATCH_PAGES.en.path}" />`);
    expect(html).toContain(`<meta http-equiv="refresh" content="0; url=${MATCH_PAGES.en.path}" />`);
    // Google reads the redirect as a permanent move; a noindex beside it would say something else.
    expect(html).not.toContain('noindex');
    expect(html).toContain(`<a href="${MATCH_PAGES.en.path}">`);
    expect(html).not.toContain('<script');
  });

  it('nothing else links to a retired address', () => {
    const pages = [read('index.html'), renderSitemap(), ...PAGES.map(renderPage)].join('\n');
    for (const { path } of RETIRED) {
      expect(isMatchPath(path)).toBe(false);
      expect(pages).not.toContain(path);
      expect(read('.gitignore')).toContain(`/${path.split('/')[1]}/`);
    }
  });

  it('the start page and the match pages have a picture each, in the size they say', () => {
    const picture = (html: string) => html.match(/property="og:image" content="https:\/\/shadowbook\.godvig\.com\/([^"]+)"/)![1];
    expect(picture(read('index.html'))).toBe('og.png');
    for (const page of PAGES) expect(picture(renderPage(page))).toBe('og-match.png');
    for (const file of ['og.png', 'og-match.png']) {
      const png = readFileSync(resolve(root, 'public', file));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    }
  });

  it('the committed sitemap is what the script writes', () => {
    expect(read('public/sitemap.xml')).toBe(renderSitemap());
    // Google reads neither of these.
    expect(renderSitemap()).not.toMatch(/changefreq|priority/);
  });

  it('recognises every match address, with or without the trailing slash', () => {
    expect(matchLang('/world-chess-championship-2026/')).toBe('en');
    expect(matchLang('/world-chess-championship-2026')).toBe('en');
    expect(matchLang('/sv/schack-vm-2026/')).toBe('sv');
    expect(matchLang('/')).toBeNull();
    expect(isMatchPath('/sv/')).toBe(false);
  });
});
