#!/usr/bin/env node
// Smoke test: opens the built site in Chrome at phone width and fails when a page is blank or broken. The unit tests
// run without a browser, so they stay green even when the app never starts.
//
//   npm run build && npm run smoke      (CHROME_PATH=/path/to/chrome when Google Chrome is not installed)
//
// No request leaves this machine. The match database answers only in the cases with `data`, from smoke-fixture.json:
// a chat with invented usernames. The games are in the build, so the hub has to show them without the database too.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { PAGES, RETIRED } from './match-pages.mjs';

/* global window, document */

const HUB = PAGES[0].path;
const REVIEW = `${HUB}#game/3`;
const data = JSON.parse(readFileSync(new URL('./smoke-fixture.json', import.meta.url), 'utf8'));

/** Every kind of page, each with a text that shows only when its own view has rendered. */
const PAGES_TO_OPEN = [
  ['/', 'Play the person, not the engine.'],
  ['/#play/demo', 'Favourite lines'],
  ['/#play/sindarov', 'Where the games come from'],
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
/** "Download my data" from the account menu, with the connection down first when `offline`. */
const download =
  (offline = false) =>
  async (page) => {
    if (offline) await page.context().setOffline(true);
    await page.getByRole('button', { name: 'RookRita' }).click();
    await page.getByRole('button', { name: 'Download my data' }).click();
  };
const openMatch = (page) => page.getByRole('button', { name: 'Match', exact: true }).click();
/** What a new visitor reads first: that this is about chess. The title is still the one in index.html once the app has started. */
const saysChess = async (page) => {
  await page.getByText('Chess opening practice', { exact: true }).waitFor({ timeout: 5000 });
  const html = await (await page.request.get(page.url())).text();
  const title = await page.title();
  if (!html.includes(`<title>${title}</title>`)) throw new Error(`the app changes the title to "${title}"`);
};
/** The strip under the top of the start page leads where the tab does. */
const openLibrary = (page) => page.getByRole('button', { name: 'Open Library' }).click();
/** An empty Library says what a practice deck is for, and the words in the middle of it open the import. */
const offersPractice = async (page) => {
  await page.getByText('Made a mistake you keep repeating? Import a practice deck and drill just that move.', { exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Import a practice deck' }).click();
  await page.getByRole('dialog').getByRole('heading', { name: 'Import a practice deck' }).waitFor({ timeout: 5000 });
};
/** Waits until the pieces on the board stand as in `fen`, of which this is the first field. */
const position = (page, fen) =>
  page.waitForFunction((want) => {
    const pieces = [...document.querySelectorAll('cg-board piece')].map((piece) => {
      const [color, role] = piece.className.split(' ');
      const letter = role === 'knight' ? 'n' : role[0];
      return [piece.cgKey, color === 'white' ? letter.toUpperCase() : letter];
    });
    const on = Object.fromEntries(pieces);
    const ranks = [8, 7, 6, 5, 4, 3, 2, 1].map((rank) => [...'abcdefgh'].map((file) => on[file + rank] ?? 1).join(''));
    return ranks.join('/').replace(/1+/g, (empty) => empty.length) === want;
  }, fen);
/** Clicks two squares of the board, from the side it is seen from. */
const move = async (page, ...squares) => {
  const { x, y, width } = await page.locator('cg-board').boundingBox();
  const turned = await page.locator('.orientation-black').count();
  for (const [file, rank] of squares) {
    const [across, down] = ['abcdefgh'.indexOf(file), 8 - rank].map((n) => (turned ? 7 - n : n));
    await page.mouse.click(x + ((across + 0.5) * width) / 8, y + ((down + 0.5) * width) / 8);
  }
};
const ONE_MOVE = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR';
const TWO_MOVES = 'rnbqkbnr/pp1p1ppp/4p3/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R';
/** Two moves against the demo player, who has only ever given one answer to each. The game outlives a reload, and Back. */
const playAndReload = async (page) => {
  await page.getByRole('button', { name: 'Start sparring' }).click();
  await move(page, 'e2', 'e4');
  await position(page, ONE_MOVE);
  await move(page, 'g1', 'f3');
  await position(page, TWO_MOVES);
  await page.reload();
  await position(page, TWO_MOVES);
  await page.goBack();
  await page.getByRole('button', { name: 'Continue your game (move 3)' }).waitFor();
  await page.goForward();
  await position(page, TWO_MOVES);
  // "Back to report" is a step back, so Forward still leads to the game. The report was opened by its address, with no
  // start page before it: there "Another player" is a step on, and Back leads to the report again.
  await page.getByRole('button', { name: 'Back to report' }).click();
  await page.getByRole('button', { name: 'Continue your game (move 3)' }).waitFor();
  await page.goForward();
  await position(page, TWO_MOVES);
  await page.goBack();
  await page.getByRole('button', { name: '← Another player' }).click();
  await page.getByText('Play the person, not the engine.').waitFor();
  await page.goBack();
  await page.getByRole('button', { name: 'Continue your game (move 3)' }).click();
  await position(page, TWO_MOVES);
};
/** From the start page "Another player" is a step back, so Forward leads to the report. */
const anotherPlayer = async (page) => {
  await demoFromBelow(page);
  await page.getByRole('button', { name: '← Another player' }).click();
  await page.getByText('Play the person, not the engine.').waitFor();
  await page.goForward();
};
/** Asks for a bot whose games are slow to come, and goes on to the Library meanwhile. */
const goOnMeanwhile = async (page) => {
  const button = page.locator('#spar').getByRole('button', { name: 'Sindarov' });
  await button.waitFor();
  let send;
  const wait = new Promise((resolve) => (send = resolve));
  await page.route(/\/presets\/sindarov\.json$/, (route) => wait.then(() => route.continue()));
  await button.click();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByText('Your library', { exact: true }).waitFor();
  send();
  const taken = await page.getByText('Favourite lines').waitFor({ timeout: 2000 }).then(() => true, () => false);
  if (taken) throw new Error('was taken to the report');
};
/** Presses a button while the page is scrolled to its end, as with a button at the bottom of a phone's screen. */
const demoFromBelow = async (page) => {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole('button', { name: 'BishopBjörn, a made-up 1540' }).evaluate((button) => button.click());
};
const addToBook = async (page) => {
  await page.getByRole('button', { name: 'Next move' }).click();
  await page.locator('.row', { hasText: 'Add to my book' }).getByRole('button', { name: 'as White' }).click();
};
/** A game with the bot's own moves only, where the engine is needed at once. The connection is down until "Try again". */
const tryAgain = async (page) => {
  const file = /\/assets\/ort-wasm-[^/]+\.wasm$/;
  await page.route(file, (route) => route.abort());
  await page.getByLabel('Play their openings from their games').uncheck();
  await page.getByRole('button', { name: 'Start sparring' }).click();
  await move(page, 'e2', 'e4');
  await page.getByText("The bot's engine did not load. Check your connection.").waitFor();
  await page.unroute(file);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText('Your move', { exact: true }).waitFor({ timeout: 60_000 });
};
/** A retired address leads to the English match page, and starts nothing of its own on the way. */
const sentOn = (address) => async (page) => {
  await page.waitForURL((url) => url.pathname === HUB, { timeout: 5000 });
  const html = await (await page.request.get(new URL(address, page.url()).href)).text();
  if (/<script|modulepreload|stylesheet/.test(html)) throw new Error('loads the app on the way');
};
/** A player from a file who has only had White: the report says so before the game, and the debrief after it. */
const ONLY_WHITE = [1, 2].map((n) => `[Event "Club night"]\n[White "WhiteOnlyWilma"]\n[Black "RookRita${n}"]\n[Result "1-0"]\n\n1. d4 d5 2. c4 e6 3. Nc3 Nf6 1-0\n`).join('\n');
const onlyWhite = async (page) => {
  await page.locator('input[type=file]').setInputFiles({ name: 'wilma.pgn', mimeType: 'text/plain', buffer: Buffer.from(ONLY_WHITE) });
  const notice = page.getByText('No games of theirs as Black. The bot will play like a 1500 from move 1.', { exact: true });
  await notice.waitFor();
  await page.getByText('pgn · 2 games read', { exact: true }).waitFor();
  const colour = page.getByRole('group', { name: 'Your colour' });
  await colour.getByRole('button', { name: 'Black' }).click();
  await notice.waitFor({ state: 'detached' });
  await colour.getByRole('button', { name: 'White' }).click();
  await notice.waitFor();
  await page.getByRole('button', { name: 'Start sparring' }).click();
  await move(page, 'e2', 'e4');
  await page.getByText('Your move', { exact: true }).waitFor({ state: 'detached' });
  await page.getByText('Your move', { exact: true }).waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Resign & review' }).click();
  await page.getByText('The opening', { exact: true }).waitFor();
  if (await page.getByText(/surprise weapon|book ran out/).count()) throw new Error('praises a surprise, or tells of a book, that was not there');
};
/** The file of a ready-made opponent is missing once: said right under the row with their button, where it can be tried again. */
const famousAgain = async (page) => {
  await page.getByRole('button', { name: 'Sindarov, world champion' }).click();
  const error = page.locator('.row:has-text("No one in mind?") + [role=alert]');
  await error.getByText("The bot's games could not be loaded. Check your connection and try again.").waitFor({ timeout: 5000 });
  if ((await page.getByRole('alert').count()) !== 1) throw new Error('says it in more than one place');
  await error.getByRole('button', { name: 'Try again' }).click();
};
/** A practice deck from a file: refused as openings, then imported, and a position answered as White and one as Black. */
const PRACTICE = fileURLToPath(new URL('../src/rep/model/__fixtures__/practice.pgn', import.meta.url));
const practise = async (page) => {
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: '+ Add' }).click();
  await dialog.getByRole('button', { name: 'Paste PGN' }).click();
  await dialog.getByLabel('PGN', { exact: true }).fill('[Event "?"]\n[ShadowbookDeck "practice"]\n\n1. e4 e5 *');
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await dialog.getByText('This file is a practice deck. Import it under Import a practice deck, or its moves become openings in your book.').waitFor();
  await dialog.getByRole('button', { name: '← All ways to add' }).click();
  await dialog.getByRole('button', { name: 'Import a practice deck' }).click();
  await dialog.locator('input[type=file]').setInputFiles(PRACTICE);
  // The name is filled in from the file, once it has been read.
  await dialog.locator('input[value=practice]').waitFor();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await dialog.getByText('Added 6 lines to “practice”: 3 as White, 3 as Black.').waitFor();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('heading', { name: 'Practice', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Train practice' }).click();
  const asked = async (side, line, ...squares) => {
    await page.locator(`.orientation-${side}`).waitFor();
    await page.getByText('Your move.', { exact: true }).waitFor();
    if (await page.getByText(line).count()) throw new Error(`says "${line}" before the answer`);
    await move(page, ...squares);
    await page.getByText(line).waitFor();
    await page.getByRole('button', { name: 'Continue' }).click();
  };
  await asked('white', 'Attack the pawn', 'g1', 'f3');
  await asked('black', 'Develop with tempo', 'g8', 'f6');
  await page.locator('.orientation-white').waitFor();
};
const cases = [
  ...Object.entries(BROWSERS).flatMap(([browser, setup]) => PAGES_TO_OPEN.map(([address, shows]) => ({ name: `${address} ${browser}`, address, shows, setup }))),
  { name: `${HUB} with match data`, address: HUB, shows: data.messages[0].body, data },
  // Without `data` the match server never answers, while the site does: as when the Supabase project is paused.
  { name: `${HUB} when the match server does not answer`, address: HUB, shows: "The chat and the leaderboard can't be shown right now. The games are all here." },
  { name: `${HUB} when logged in and the match server does not answer`, address: HUB, setup: loggedIn, shows: /^Couldn't check your Lichess login\. The match server isn't answering right now\. Try again later\.Try again$/ },
  { name: 'Download my data when the match server does not answer', address: '/', setup: loggedIn, act: download(), shows: "Your data was not downloaded. The match server isn't answering right now. Try again later, or write to adamenglund@godvig.com." },
  { name: 'Download my data when the connection is down', address: '/', setup: loggedIn, act: download(true), shows: "Your data was not downloaded. The match server didn't answer. Check your connection and try again." },
  { name: `${HUB} when the games do not load`, address: HUB, gone: /\/match\/wcc2026\.json$/, shows: 'The games could not be loaded. Check your connection and try again.' },
  ...RETIRED.map(({ path }) => ({ name: `${path} leads to ${HUB}`, address: path, act: sentOn(path), shows: 'Match board' })),
  { name: 'A player without games as Black', address: '/', act: onlyWhite, shows: 'They have no games as Black here, so the bot played like a 1500 from the first move.' },
  { name: 'A ready-made opponent when their file is missing at first', address: '/', act: famousAgain, gone: /\/presets\/sindarov\.json$/, times: 1, shows: 'Favourite lines' },
  { name: 'The start page on a 320 px wide screen', address: '/', width: 320, act: saysChess, shows: 'Who do you want to play?' },
  { name: 'A practice deck offered by an empty Library', address: '/#library', act: offersPractice, shows: 'Name of the deck' },
  // A view you go to starts at its top. The hub has no heading of its own when it is not opened by its address.
  { name: 'Report from the end of the start page', address: '/', act: demoFromBelow, shows: 'Favourite lines', atTop: true },
  { name: 'A game after a reload, and after Back and Forward', address: '/#play/demo', act: playAndReload, shows: 'Your move' },
  { name: 'A report after "Another player" and Forward', address: '/', act: anotherPlayer, shows: 'Favourite lines' },
  { name: 'The Library when a bot asked for before it comes late', address: HUB, act: goOnMeanwhile, shows: 'Your library' },
  { name: 'A practice deck from a file, trained from both sides', address: '/#library', act: practise, shows: 'Your move.' },
  { name: 'The Library from the start page', address: '/', act: openLibrary, shows: 'Your library', atTop: true },
  { name: 'Match by its tab', address: '/', data, act: openMatch, shows: 'Match board', atTop: true },
  // The name shows on every tab, but only the match hub asks the match server about it.
  ...['/', '/#library'].map((address) => ({ name: `${address} when logged in`, address, setup: loggedIn, shows: 'RookRita', never: /supabase\.co/ })),
  { name: 'The account menu by keyboard', address: '/', setup: loggedIn, act: menuByKeyboard, shows: 'Who runs this' },
  // A tab left open over a new deploy: the file the tab asks for is gone.
  { name: 'Match tab when its file is gone', address: '/', act: openMatch, gone: /\/assets\/Match-[^/]+\.js$/, shows: 'This part of Shadowbook did not load' },
  { name: `${REVIEW} when its file is gone`, address: REVIEW, gone: /\/assets\/GameReview-[^/]+\.js$/, shows: '← Match hub' },
  // The page loads again by itself, and still knows what it was asked to add.
  { name: 'Add to my book when the page has to load again', address: REVIEW, data, act: addToBook, gone: /\/assets\/Library-[^/]+\.js$/, times: 1, shows: 'Add to my book' },
  { name: 'The bot moves when its engine is tried again', address: '/#play/demo', act: tryAgain, shows: 'Your move' },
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
async function problemsWith({ address, shows, setup, data, act, gone, times, never, atTop, width = 375 }) {
  const context = await browser.newContext({ viewport: { width, height: 740 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`uncaught exception: ${e.message}`));
  page.on('request', (request) => never?.test(request.url()) && problems.push(`asked for ${request.url()}`));
  if (setup) await context.addInitScript(setup);
  if (data) await context.route(/\/rest\/v1\//, (route) => route.fulfill({ json: data[new URL(route.request().url()).pathname.split('/').at(-1)] ?? [] }));
  let missed = 0;
  if (gone) await context.route(gone, (route) => route.fulfill({ status: 404 }).then(() => missed++), { times });

  await page.goto(origin + address).catch((e) => problems.push(e.message.split('\n')[0]));
  if (act) await act(page).catch((e) => problems.push(e.message.split('\n')[0]));
  // Settle first: a page can show its text and then crash when its data arrives, or does not.
  await page.waitForLoadState('networkidle').catch(() => problems.push('never stopped loading'));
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
