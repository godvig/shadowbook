#!/usr/bin/env node
// Smoke test: opens the built site in Chrome at phone width and fails when a page is blank or broken. The unit tests
// run without a browser, so they stay green even when the app never starts.
//
//   npm run build && npm run smoke      (CHROME_PATH=/path/to/chrome when Google Chrome is not installed)
//
// No request leaves this machine. The match database answers only in the cases with `data`, from smoke-fixture.json:
// a chat with invented usernames. The games are in the build, so the hub has to show them without the database too.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { PAGES } from './match-pages.mjs';

/* global window, document */

const HUB = PAGES[0].path;
const REVIEW = `${HUB}#game/3`;
const data = JSON.parse(readFileSync(new URL('./smoke-fixture.json', import.meta.url), 'utf8'));

/** Every kind of page, each with a text that shows only when its own view has rendered. */
const PAGES_TO_OPEN = [
  ['/', 'Play the person, not the engine.'],
  ['/#library', 'Your library'],
  ['/#privacy', 'Who runs this'],
  ...PAGES.map((page) => [page.path, 'Match board']),
  [REVIEW, 'Game 3'],
];
/** What a browser may lack, taken away before the page's own code runs. */
const BROWSERS = {
  'as usual': () => {},
  'without WebSocket': () => delete window.WebSocket,
  'with localStorage blocked': () =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    }),
};
const loggedIn = () => {
  localStorage.setItem('shadowbook.lichessToken', 'lio_pretend');
  localStorage.setItem('shadowbook.lichessName', 'RookRita');
};
/** The account menu without a mouse: every choice leaves the focus somewhere, and never on "Yes, delete". */
const menuByKeyboard = async (page) => {
  const choose = (name) => page.getByRole('button', { name }).press('Enter');
  const focusOn = (name) => page.waitForFunction((text) => document.activeElement.textContent.startsWith(text), name, { timeout: 5000 });
  await choose('RookRita');
  await choose('Delete my account');
  await focusOn('Cancel');
  await choose('Cancel');
  await focusOn('Delete my account');
  await choose('Download my data');
  await focusOn('RookRita');
  await choose('RookRita');
  await choose('What we store');
  await page.waitForFunction(() => document.activeElement.id === 'main');
};
const openMatch = (page) => page.getByRole('button', { name: 'Match', exact: true }).click();
/** Presses a button while the page is scrolled to its end, as with a button at the bottom of a phone's screen. */
const demoFromBelow = async (page) => {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole('button', { name: 'Try the demo player' }).evaluate((button) => button.click());
};
const addToBook = async (page) => {
  await page.getByRole('button', { name: 'Next move' }).click();
  await page.locator('.row', { hasText: 'Add to my book' }).getByRole('button', { name: 'as White' }).click();
};
const cases = [
  ...Object.entries(BROWSERS).flatMap(([browser, setup]) => PAGES_TO_OPEN.map(([address, shows]) => ({ name: `${address} ${browser}`, address, shows, setup }))),
  { name: `${HUB} with match data`, address: HUB, shows: data.messages[0].body, data },
  { name: `${HUB} when the games do not load`, address: HUB, gone: /\/match\/wcc2026\.json$/, shows: 'The games could not be loaded. Check your connection and try again.' },
  // A view you go to starts at its top. The hub has no heading of its own when it is not opened by its address.
  { name: 'Report from the end of the start page', address: '/', act: demoFromBelow, shows: 'Favourite lines', atTop: true },
  { name: 'Match by its tab', address: '/', data, act: openMatch, shows: 'Match board', atTop: true },
  // The name shows on every tab, but only the match hub asks the match server about it.
  ...['/', '/#library'].map((address) => ({ name: `${address} when logged in`, address, setup: loggedIn, shows: 'RookRita', never: /supabase\.co/ })),
  { name: 'The account menu by keyboard', address: '/', setup: loggedIn, act: menuByKeyboard, shows: 'Who runs this' },
  // A tab left open over a new deploy: the file the tab asks for is gone.
  { name: 'Match tab when its file is gone', address: '/', act: openMatch, gone: /\/assets\/Match-[^/]+\.js$/, shows: 'This part of Shadowbook did not load' },
  { name: `${REVIEW} when its file is gone`, address: REVIEW, gone: /\/assets\/GameReview-[^/]+\.js$/, shows: '← Match hub' },
  // The page loads again by itself, and still knows what it was asked to add.
  { name: 'Add to my book when the page has to load again', address: REVIEW, data, act: addToBook, gone: /\/assets\/Library-[^/]+\.js$/, times: 1, shows: 'Add to my book' },
];

// 'mpa': a page that was not built is a 404, as on GitHub Pages, instead of the start page.
const server = await preview({ logLevel: 'error', appType: 'mpa' });
const origin = new URL(server.resolvedUrls.local[0]).origin;
const { CHROME_PATH } = process.env;
const browser = await chromium.launch({
  executablePath: CHROME_PATH,
  channel: CHROME_PATH ? undefined : 'chrome',
  // The browser finds no other computer than this one, for WebSockets too.
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
});

/** Opens one case in a browser profile of its own and returns what is wrong with the page. */
async function problemsWith({ address, shows, setup, data, act, gone, times, never, atTop }) {
  const context = await browser.newContext({ viewport: { width: 375, height: 740 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`uncaught exception: ${e.message}`));
  page.on('request', (request) => never?.test(request.url()) && problems.push(`asked for ${request.url()}`));
  if (setup) await context.addInitScript(setup);
  if (data) await context.route(/\/rest\/v1\//, (route) => route.fulfill({ json: data[new URL(route.request().url()).pathname.split('/').at(-1)] ?? [] }));
  let missed = 0;
  if (gone) await context.route(gone, (route) => route.fulfill({ status: 404 }).then(() => missed++), { times });

  await page.goto(origin + address).catch((e) => problems.push(e.message.split('\n')[0]));
  if (act) await act(page);
  // Settle first: a page can show its text and then crash when its data arrives, or does not.
  await page.waitForLoadState('networkidle');
  await page.getByText(shows, { exact: true }).first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`never showed "${shows}"`));
  const seen = await page.evaluate(() => ({
    mains: document.querySelectorAll('main').length,
    headers: document.querySelectorAll('header.topbar').length,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    headings: [...document.querySelectorAll('h1')].filter((h1) => h1.checkVisibility()).length,
    top: window.scrollY === 0 && document.activeElement.id === 'main',
  }));
  if (gone && !missed) problems.push(`never asked for ${gone}`);
  if (seen.mains !== 1) problems.push(`${seen.mains} <main> elements instead of 1`);
  if (seen.headers !== 1) problems.push('no header');
  if (seen.headings !== 1 && !gone) problems.push(`${seen.headings} <h1> elements instead of 1`);
  if (atTop && !seen.top) problems.push('did not open at its top, with the focus on its content');
  if (seen.sideways > 0) problems.push(`scrolls ${seen.sideways}px sideways`);
  await context.close();
  return problems;
}

let failed = 0;
for (const c of cases) {
  const problems = await problemsWith(c);
  if (problems.length) failed++;
  console.log([`${problems.length ? 'FAIL' : 'ok  '} ${c.name}`, ...problems].join('\n       '));
}
await browser.close();
await server.close();
console.log(failed ? `${failed} of ${cases.length} pages failed.` : `All ${cases.length} pages are fine.`);
process.exitCode = failed ? 1 : 0;
