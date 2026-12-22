#!/usr/bin/env node
// Writes public/match/wcc2026.json from the match hub's database: the games, their openings, and how many people called
// each result (src/live/archive.ts says what goes in, and why nothing else does).
//
//   npm run match-archive
//
// Read only, with the publishable key the browser uses. Run by hand after correcting a game, then commit the file.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toArchive } from '../src/live/archive.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = 'public/match/wcc2026.json';

const config = readFileSync(join(root, 'src/live/config.ts'), 'utf8');
const url = process.env.VITE_SUPABASE_URL ?? config.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0];
const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? config.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0];
// Only ever the publishable key, which can read what any visitor can read.
if (!url || !apikey?.startsWith('sb_publishable_')) throw new Error('No Supabase URL or publishable key found.');

async function rows(query) {
  const res = await fetch(`${url}/rest/v1/${query}`, { headers: { apikey } });
  if (!res.ok) throw new Error(`Supabase answered ${res.status} for ${query}`);
  return res.json();
}

const { games, votes, matchVotes } = toArchive(
  await rows('games?select=id,label,white,black,starts_at,status,result,opening,pgn&order=id'),
  await rows('prediction_tally?select=game_id,pick,votes&order=game_id,pick'),
  await rows('match_tally?select=pick,votes&order=pick'),
);
if (!games.length) throw new Error('The database has no finished game: the file is left as it was.');
mkdirSync(join(root, dirname(file)), { recursive: true });
// One game to a line, so that a correction shows as one line in git.
writeFileSync(
  join(root, file),
  `{\n  "games": [\n${games.map((g) => `    ${JSON.stringify(g)}`).join(',\n')}\n  ],\n  "votes": ${JSON.stringify(votes)},\n  "matchVotes": ${JSON.stringify(matchVotes)}\n}\n`,
);
console.log(`wrote ${file}: ${games.length} games`);
