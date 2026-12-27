#!/usr/bin/env node
// Keeps the Supabase project awake: one real read from the database, as any visitor's browser makes.
//
//   node scripts/supabase-ping.mjs
//
// Run on a schedule by .github/workflows/supabase.yml. Reads one row of sync_settings, which is public, with the
// publishable key from src/live/config.ts. Exits with 1 when the project does not answer with 200 and JSON, twice.
// The workflow's log is public, so this prints the status code and the time only, never what came back.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The URL and publishable key the app uses: the same environment variables, else the defaults in config.ts. */
export function readConfig(env = process.env) {
  const config = readFileSync(join(root, 'src/live/config.ts'), 'utf8');
  const url = env.VITE_SUPABASE_URL ?? config.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0];
  const apikey = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? config.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0];
  // Only ever the publishable key, which can read what any visitor can read.
  if (!url || !apikey?.startsWith('sb_publishable_')) throw new Error('No Supabase URL or publishable key found.');
  return { url, apikey };
}

/** One request. Returns a line for the log; ok only for 200 with a body that parses as JSON. */
async function attempt(url, apikey, timeoutMs) {
  const started = Date.now();
  const took = () => `${Date.now() - started} ms`;
  try {
    // The signal also covers reading the body, so a server that stalls halfway counts as no answer.
    const res = await fetch(`${url}/rest/v1/sync_settings?select=id&limit=1`, {
      headers: { apikey, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await res.text();
    if (res.status !== 200) return { ok: false, line: `answered ${res.status} in ${took()}` };
    try {
      JSON.parse(body);
    } catch {
      return { ok: false, line: `answered 200 in ${took()}, but not with JSON` };
    }
    return { ok: true, line: `answered 200 in ${took()}` };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    // Neither the error's message nor its cause: they can quote the server.
    return { ok: false, line: timedOut ? `did not answer within ${timeoutMs / 1000} s` : `could not be reached (${took()})` };
  }
}

/** Two tries at most, with a pause between them. True when one of them got 200 and JSON. */
export async function ping({ url, apikey, timeoutMs = 20_000, retryDelayMs = 30_000, log = console.log }) {
  for (let n = 1; n <= 2; n++) {
    const { ok, line } = await attempt(url, apikey, timeoutMs);
    log(`Try ${n}: Supabase ${line}`);
    if (ok) return true;
    if (n === 1) await new Promise((r) => setTimeout(r, retryDelayMs));
  }
  return false;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!(await ping(readConfig()))) process.exit(1);
}
