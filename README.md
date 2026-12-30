# Shadowbook

[![CI](https://github.com/godvig/shadowbook/actions/workflows/ci.yml/badge.svg)](https://github.com/godvig/shadowbook/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

**Chess opponent prep: play the person, not the engine.** Type in a chess.com or Lichess username and Shadowbook builds a sparring
partner that opens exactly like that player – the same moves, as often as they really play them – and then plays on
like a human of their rating.

Engines don't prepare you for Saturday's club game. Your opponent's 1.e4 c5 2.Nc3 e6 does. Shadowbook lets you
rehearse the games you are actually going to get, find out where your preparation runs out, and turn that into lessons.

Built by [Adam Englund](https://adamenglund.eu/).

![Sparring against the demo player](docs/sparring.png)

## Live demo

**[shadowbook.godvig.com](https://shadowbook.godvig.com/)** – no account needed. Scout any public
player, or go straight to a bot: [Sindarov](https://shadowbook.godvig.com/#play/sindarov),
[Gukesh](https://shadowbook.godvig.com/#play/gukesh) or the demo player
[*BishopBjörn*](https://shadowbook.godvig.com/#play/demo) (a made-up 1540 with a weakness for the Fried Liver).

## Quick start

```bash
git clone https://github.com/godvig/shadowbook.git
cd shadowbook
npm install
npm run dev        # http://localhost:5173/
```

Requires Node 20+. `npm run build` produces a static site in `dist/` that can be hosted anywhere.

## Features

- **Scouting report** – what they play as White and Black, their most repeated lines and how they score in them.
  Filter by time control.
- **Their openings, their frequencies** – the bot picks each move with the same probability the player chose it in
  their games, and tells you so ("played c5 in 17 of 17 games here").
- **Human-like after the book** – when the player's games run out, [Maia3](https://github.com/CSSLab/maia3), a neural
  network trained to predict the moves of humans at a given rating, takes over at their strength.
- **Debrief** – where their book ended, whether you surprised them with a move they had never faced, the moves that
  cost you the most (with what a strong human would have played), PGN export and one-click Lichess analysis. When a
  move in the opening cost you, one click saves the better one to your Library, as a new move to learn.
- **Rematch from the critical moment** – replay from the move where their preparation ended.
- **Every bot has an address** – such as `/#play/lichess/<name>`, so a report can be linked to. The game you are playing
  outlives Back, Forward and a reload; after a reload, one against an uploaded file asks for the file again.
- **Private by design** – sparring and the Library run in your browser. Games come straight from the public
  chess.com/Lichess APIs and are cached locally in IndexedDB. Neither contacts the match hub's server, even when you are
  logged in there. Visits are counted anonymously.
- **Works without an account** – chess.com and Lichess games are public, a PGN upload works for anything else.
- **Share a bot** – "Share this bot" in the report sends its link, and whoever opens it can spar the same player.
- **Spar like Gukesh or Sindarov** – two preset bots for the 2026 World Championship. Each opens with the moves the
  player chose in their classical over-the-board games of 2024–2026, as often as they chose them, then hands over to
  Maia3 at 2600: it opens like a world-class player, then plays like a strong human – not at world-champion strength.
  From any game of the match you can "Spar this opening" from the move where it left the bot's book.

![Scouting report](docs/scouting.png)

### Library – train your own openings

Your openings, trained with spaced repetition and stored only in your browser. Spaced repetition means each move comes
back just before you would forget it: soon after a miss, further apart each time you get it right. The scheduling is
[FSRS](https://github.com/open-spaced-repetition/ts-fsrs), a modern open-source scheduler.

- **Build openings from your own games** – type your chess.com or Lichess username and Shadowbook turns what you
  actually play into openings, with how often you played each move and how you scored with it. Fix a move before you
  start learning it.
- **Import a Lichess study or a PGN** – one opening per chapter, with its notes, move signs and arrows. Importing it
  again adds what is new and never overwrites your own changes.
- **Practice decks** – import a PGN file of positions you got wrong, and only the last move of each game is asked, as
  White or as Black. The moves before it are played for you and never count as your book.
- **Nine starter openings** – five for White, four for Black, every move with the idea behind it.
- **A workbench for each opening** – play moves on the board for either side, add signs (`!`, `?!` …), notes and arrows,
  and choose your main move.
- **Your book vs theirs** – before a game, see where your book meets a scouted opponent's openings and train those
  positions.

### The 2026 World Championship match

Gukesh vs Sindarov (Geneva, 2026) had its own tab while it was played: people called every game and talked about it,
move by move. Sindarov won 7½–5½, and the tab is now an archive of the match, at
[shadowbook.godvig.com/world-chess-championship-2026](https://shadowbook.godvig.com/world-chess-championship-2026/)
in English and [Swedish](https://shadowbook.godvig.com/sv/schack-vm-2026/), each a static, crawlable page with event structured data that the app mounts on. The pages and the sitemap are written by `npm run match-pages` from the texts in `scripts/match-pages.mjs`; the app itself is in English.

![The result and the 13 games](docs/match-hub.png)

- **All 13 games** – who won, the opening, a review and "Spar this opening". They come from a file of the site's own, so
  the page works without the match server.
- **Game review** – every game has its own page (`#game/N`): the whole game with clocks, an evaluation bar and graph,
  Lichess-style marks (?! ? ?? and "!" for an only move), and buttons to play on from any position against the
  players' bots, train the opening or add it to your Library.
- **Openings and length** – which openings and first moves they chose, and how long the games were.
- **The chat, as it was** – every message is tagged with the move it was written at; press the tag to see that position on
  the board. The chat and the leaderboard come from the match server once the page is shown, and are left out when it does
  not answer. The page no longer takes calls or messages.
- **Your data stays yours** – if you took part, log in with Lichess (OAuth PKCE – no password ever touches the site) to
  download or delete what you left.

![A position from the match beside the chat about it](docs/match-board.png)

*The chat and the leaderboard in the picture are made up.*

## Architecture

```
src/
  lib/
    sources.ts   chess.com Published-Data API, Lichess export API, PGN files  →  Game[]
    book.ts      Game[] → per-position move statistics for one player (transposition-aware)
    bot.ts       book move (weighted by frequency) → otherwise Maia3 sampled at the player's rating
    review.ts    debrief: Maia3's value head scores each of your moves at your rating
    playRoute.ts addresses for sparring (#play/…), which the server and visit counting never see
    savedGame.ts the game being played, kept in the tab
    storage.ts   IndexedDB cache of scouted players
    counter.ts   anonymous visit counting: what is sent, and when nothing is
  rep/           the Library: decks, PGN in and out, FSRS cards, decks built from your games (model/ is pure TypeScript)
  live/          the match: its games from a file, the chat and leaderboard from the database, Lichess login (PKCE)
  views/         Home → Report → Game → Debrief, and Match
  components/    Board (Lichess' Chessground)
supabase/
  migrations/    Postgres schema with row level security, pg_cron jobs for retention and the run log's cleanup
  functions/     match-api: the only write path – verifies Lichess tokens, saves votes, posts and reactions, syncs the broadcast
```

- **Moves and rules:** [chess.js](https://github.com/jhlywa/chess.js)
- **Board:** [Chessground](https://github.com/lichess-org/chessground), the board used on lichess.org
- **Human-like play:** [maia3-js](https://www.npmjs.com/package/maia3-js) running the 5M-parameter Maia3 network with
  [ONNX Runtime Web](https://onnxruntime.ai/) (wasm). The 22 MB network is served from this site and cached by the browser.
- **Stack:** React 19, TypeScript, Vite, deployed to GitHub Pages by GitHub Actions.
- **Match hub backend:** [Supabase](https://supabase.com/) – Postgres with row level security (the browser can only read,
  with plain requests to its REST API), one Edge Function as the only write path, and a pg_cron job that pulled the
  [Lichess broadcast](https://lichess.org/api#tag/broadcasts) during the match. Setup in [`supabase/README.md`](supabase/README.md).
  Since the match the database runs two daily jobs: `remove-inactive-players`, the retention the privacy page promises,
  and `cron-log-cleanup`, which keeps seven days of pg_cron's run log so that it cannot fill the database again.
- **Keeping Supabase awake:** a free project is paused after a week with too little activity, so
  [`.github/workflows/supabase.yml`](.github/workflows/supabase.yml) reads one public row four times a day with the
  publishable key ([`scripts/supabase-ping.mjs`](scripts/supabase-ping.mjs)), and opens an issue, "Supabase does not
  answer", when it fails. The log shows only the status code and the time.
- **Visit counting:** [GoatCounter](https://www.goatcounter.com/), called through its documented `/count` endpoint from
  [`src/lib/counter.ts`](src/lib/counter.ts) instead of its script, so the query string (which can hold the Lichess login
  code) is never sent. No cookies; only the published site is counted, and not at all with Do Not Track on.
- **The picture on shared links:** `npm run og-image` photographs [`scripts/og-image.html`](scripts/og-image.html) in Chrome and writes
  `public/og.png`. The match pages keep a picture of their own, `public/og-match.png`. Run by hand, not in CI.
- **Preset games:** the moves of published classical games from the official broadcasts relayed on
  [Lichess](https://lichess.org/broadcast), read with the [Broadcast API](https://lichess.org/api#tag/broadcasts).
  `npm run presets` rebuilds `public/presets/*.json` from the events in
  [`scripts/presets.config.json`](scripts/presets.config.json); each file lists its source events. Run by hand, not in CI.
- **The match in a file:** `npm run match-archive` writes `public/match/wcc2026.json` from the match hub's database (read
  only, with the publishable key): the 13 games, their openings and how many people called each result, but nothing about
  who they were. The static match pages take their table of games from it. Run by hand, not in CI.
- **Prepared evaluations:** `npm run evals` writes `public/evals/game-N.json` for every game in that file that has
  none yet (`--force` redoes them), with Stockfish at depth 20 and two lines per position: a system `stockfish` binary
  if there is one, else stockfish.js run by Node, several engines in parallel. `--pgn file.pgn` reads the games from
  somewhere else. About 1.5 minutes per game on four cores. Run by hand, not in CI.
- **Evaluations:** in this order, the first that has one: a prepared file (`public/evals/game-N.json`, when present), the
  broadcast's own `[%eval]` comments, this browser's cache, [Lichess cloud evaluation](https://lichess.org/api#tag/analysis/GET/api/cloud-eval)
  (one request at a time, a minute's pause after HTTP 429, at most 30 per page view), and finally [Stockfish](https://stockfishchess.org/) in the
  browser: [stockfish.js](https://github.com/nmrugg/stockfish.js) by Nathan Rugg (GPL-3.0), the lite single-threaded
  build (about 1.9 MB), in a Web Worker at depth 18. It is copied from npm into `public/engine/` with its licence text at
  build time and fetched only when an evaluation is missing. Move marks use Lichess's thresholds and winning-chances
  formula from [lila](https://github.com/lichess-org/lila) (AGPL-3.0): `modules/tree/src/main/Advice.scala` and
  `ui/lib/src/ceval/winningChances.ts`. The Engine switch beside the board turns off the cloud and Stockfish.
- **Opening names:** [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0-1.0).
  `npm run openings` rebuilds `src/rep/model/openings.json` from a pinned commit. Run by hand, not in CI.

## Tests

```bash
npm test           # Vitest: PGN parsing, book building, bot move selection, presets, match logic,
                   # the match archive, chat, stats, broadcast sync, the Library's model and storage,
                   # and the Supabase keep-awake read (against a stand-in server on localhost)
npm run typecheck
npm run lint
npm run build && npm run smoke   # opens the built pages in Chrome, phone width; fails when one is blank or broken
```

CI runs all of them on every push. The smoke test uses the installed Google Chrome; set `CHROME_PATH` for another Chromium.

## Roadmap

- [x] Spar any chess.com / Lichess player, scouting report, debrief
- [x] World Championship match hub: live during the match, an archive since
- [x] Your own repertoire with spaced-repetition review (FSRS) – positions, not lines
- [x] "Where your book meets theirs": compare your repertoire with an opponent's games before the game
- [x] Save a costly opening move from the debrief to your book, with one click
- [ ] Clocks and premoves
- [ ] Stockfish analysis next to Maia in the debrief
- [x] Installable app (PWA) with shortcuts to Spar, Library and Match
- [ ] Offline sparring with the cached Maia model

## Support

Shadowbook is free, with no ads. If it helps your chess, you can [buy me a coffee](https://ko-fi.com/godvig?ref=shadowbook-readme).

## How it is built

Shadowbook is built with AI assistance (Claude Code). The architecture and the decisions are Adam Englund's.

## License

[AGPL-3.0](LICENSE). Shadowbook builds on GPL-licensed Chessground and MIT-licensed Maia3, chess.js and ONNX Runtime.
In-browser analysis uses [Stockfish](https://github.com/official-stockfish/Stockfish) through
[stockfish.js](https://github.com/nmrugg/stockfish.js), both GPL-3.0, which may be combined with AGPL-3.0 code
(section 13 of both licences). The engine files are unmodified; their licence is served next to them as
`/engine/COPYING.txt`, and their source is at the links above. The move-judgement thresholds and the winning-chances
formula follow lila (AGPL-3.0).
Not affiliated with chess.com or Lichess.
