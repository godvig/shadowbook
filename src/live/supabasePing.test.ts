import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { ping, readConfig } from '../../scripts/supabase-ping.mjs';

// A stand-in for Supabase on localhost. Never the real project.
type Handler = (req: IncomingMessage, res: ServerResponse) => void;
let server: Server | undefined;
const requests: IncomingMessage[] = [];

async function fakeSupabase(...handlers: Handler[]) {
  server = createServer((req, res) => {
    requests.push(req);
    handlers[Math.min(requests.length, handlers.length) - 1](req, res);
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function closeServer() {
  requests.length = 0;
  server?.closeAllConnections();
  await new Promise((done) => (server ? server.close(done) : done(undefined)));
  server = undefined;
}

afterEach(closeServer);

const SECRET_LOOKING = 'do-not-print-this';
const json: Handler = (_req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify([{ id: 1, note: SECRET_LOOKING }]));
};
const serverError: Handler = (_req, res) => {
  res.writeHead(503, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ message: SECRET_LOOKING }));
};
const html: Handler = (_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(`<!doctype html><title>${SECRET_LOOKING}</title>`);
};
const silent: Handler = () => {};

async function run(url: string) {
  const lines: string[] = [];
  const ok = await ping({ url, apikey: 'sb_publishable_test', timeoutMs: 300, retryDelayMs: 10, log: (l) => lines.push(l) });
  return { ok, lines };
}

describe('supabase ping', () => {
  it('reads one row of sync_settings with the publishable key, and stops at the first good answer', async () => {
    const { ok, lines } = await run(await fakeSupabase(json));
    expect(ok).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('GET');
    expect(requests[0].url).toBe('/rest/v1/sync_settings?select=id&limit=1');
    expect(requests[0].headers.apikey).toBe('sb_publishable_test');
    expect(lines).toEqual([expect.stringMatching(/^Try 1: Supabase answered 200 in \d+ ms$/)]);
  });

  it('fails on 5xx twice, and tries again after a pause', async () => {
    const { ok, lines } = await run(await fakeSupabase(serverError));
    expect(ok).toBe(false);
    expect(requests).toHaveLength(2);
    expect(lines).toEqual([
      expect.stringMatching(/^Try 1: Supabase answered 503 in \d+ ms$/),
      expect.stringMatching(/^Try 2: Supabase answered 503 in \d+ ms$/),
    ]);
  });

  it('passes when the second try answers', async () => {
    const { ok } = await run(await fakeSupabase(serverError, json));
    expect(ok).toBe(true);
    expect(requests).toHaveLength(2);
  });

  it('fails on 200 with HTML instead of JSON', async () => {
    const { ok, lines } = await run(await fakeSupabase(html));
    expect(ok).toBe(false);
    expect(lines[1]).toMatch(/^Try 2: Supabase answered 200 in \d+ ms, but not with JSON$/);
  });

  it('fails when nothing answers within the time limit', async () => {
    const { ok, lines } = await run(await fakeSupabase(silent));
    expect(ok).toBe(false);
    expect(requests).toHaveLength(2);
    expect(lines).toEqual(['Try 1: Supabase did not answer within 0.3 s', 'Try 2: Supabase did not answer within 0.3 s']);
  });

  it('fails when nothing listens', async () => {
    const url = await fakeSupabase(json);
    await closeServer();
    const { ok, lines } = await run(url);
    expect(ok).toBe(false);
    expect(lines[0]).toMatch(/^Try 1: Supabase could not be reached \(\d+ ms\)$/);
  });

  it('never prints what came back', async () => {
    for (const handler of [json, serverError, html]) {
      const { lines } = await run(await fakeSupabase(handler));
      expect(lines.join('\n')).not.toContain(SECRET_LOOKING);
      await closeServer();
    }
  });
});

describe('supabase ping config', () => {
  it('uses the URL and key the app uses', () => {
    const { url, apikey } = readConfig({});
    expect(url).toMatch(/^https:\/\/[a-z0-9]+\.supabase\.co$/);
    expect(apikey).toMatch(/^sb_publishable_/);
  });

  it('takes the same environment variables as the app', () => {
    expect(readConfig({ VITE_SUPABASE_URL: 'http://127.0.0.1:1', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' })).toEqual({
      url: 'http://127.0.0.1:1',
      apikey: 'sb_publishable_x',
    });
  });

  it('refuses any key but a publishable one', () => {
    expect(() => readConfig({ VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_x' })).toThrow(/publishable/);
  });
});
