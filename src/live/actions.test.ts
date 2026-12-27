import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as actions from './actions';
import { API_URL, SUPABASE_KEY } from './config';
import { completeLogin, forgetLogin, getToken, login, savedName, saveName } from './lichessAuth';
import { CONTACT } from './silence';

let saved: Map<string, string>;
let asked: { url: string; init: RequestInit }[];
let answer: () => Response;
const offline = () => {
  throw new TypeError('Failed to fetch');
};
beforeEach(() => {
  saved = new Map([['shadowbook.lichessToken', 'lio_pretend'], ['shadowbook.lichessName', 'RookRita'], ['shadowbook.reviewEngine', '1']]);
  asked = [];
  answer = () => Response.json({ ok: true });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => saved.set(k, v),
    removeItem: (k: string) => saved.delete(k),
  });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    return answer();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('a call to the match server', () => {
  it('sends the action with the Lichess token', async () => {
    await actions.report(2);
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe(API_URL);
    expect(asked[0].init.headers).toMatchObject({ apikey: SUPABASE_KEY, 'x-lichess-token': 'lio_pretend' });
    expect(JSON.parse(asked[0].init.body as string)).toEqual({ action: 'report', messageId: 2 });
  });

  it("carries the status and the server's own words when it is refused", async () => {
    answer = () => Response.json({ error: 'Slow down a little.' }, { status: 429 });
    await expect(actions.report(2)).rejects.toMatchObject({ status: 429, message: 'Slow down a little.' });
  });

  it('does not claim to know what the server did when it gives no words of its own', async () => {
    answer = () => new Response('upstream error', { status: 503 });
    await expect(actions.report(2)).rejects.toMatchObject({ status: 503, message: "Your report may not have been sent. The match server isn't answering right now. Try again later." });
  });

  it("never passes on the browser's own error text, and asks to check the connection when nothing answers", async () => {
    answer = offline;
    await expect(actions.deleteMe()).rejects.toMatchObject({ status: 0, message: "Your account may not have been deleted. The match server didn't answer. Check your connection and try again." });
  });

  describe("when only the match server is silent: the site's own server answers, as when the project is paused", () => {
    beforeEach(() => {
      vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
        asked.push({ url, init });
        if (url === API_URL) throw new TypeError('Failed to fetch');
        return new Response(null);
      });
    });

    it('says the server is not answering, not that the connection is bad', async () => {
      await expect(actions.whoami()).rejects.toMatchObject({ status: 0, message: "Couldn't check your Lichess login. The match server isn't answering right now. Try again later." });
      expect(asked.map((a) => [a.url, a.init.method])).toEqual([[API_URL, 'POST'], ['/', 'HEAD']]);
    });

    it('says where to write instead, for your data', async () => {
      await expect(actions.myData()).rejects.toMatchObject({ status: 0, message: `Your data was not downloaded. The match server isn't answering right now. Try again later, or write to ${CONTACT}.` });
      await expect(actions.deleteMe()).rejects.toMatchObject({ status: 0, message: `Your account may not have been deleted. The match server isn't answering right now. Try again later, or write to ${CONTACT}.` });
    });
  });

  it('does not take half an answer for a whole one', async () => {
    answer = () => new Response('{"id":"rookr', { status: 200 });
    await expect(actions.whoami()).rejects.toMatchObject({ status: 0, message: "Couldn't check your Lichess login. The match server isn't answering right now. Try again later." });
  });

  it('is an expired login when there is none in this browser any more, and nothing is sent', async () => {
    forgetLogin();
    await expect(actions.myData()).rejects.toMatchObject({ status: 401 });
    expect(asked).toEqual([]);
  });
});

describe('the login in this browser', () => {
  it('is the token and the name, and both are forgotten together', () => {
    saveName('KnightOwl');
    expect([getToken(), savedName()]).toEqual(['lio_pretend', 'KnightOwl']);
    forgetLogin();
    expect([getToken(), savedName()]).toEqual([null, null]);
    expect([...saved.keys()]).toEqual(['shadowbook.reviewEngine']);
  });

  describe('says why there is none', () => {
    const blocked = "You can't log in, because this browser blocks storage for the site. Allow it and try again.";
    beforeEach(() => {
      vi.stubGlobal('location', { pathname: '/world-chess-championship-2026/', origin: 'https://shadowbook.test', search: '?code=abc&state=xyz' });
      vi.stubGlobal('history', { replaceState: () => {} });
      vi.stubGlobal('sessionStorage', { getItem: () => JSON.stringify({ verifier: 'v', state: 'xyz' }), removeItem: () => {} });
    });

    it('when the browser blocks storage, before or after the visit to Lichess', async () => {
      answer = () => Response.json({ access_token: 'lio_new' });
      vi.stubGlobal('localStorage', { setItem: () => { throw new Error('QuotaExceededError'); } });
      await expect(completeLogin()).rejects.toThrow(blocked);
      vi.stubGlobal('sessionStorage', undefined);
      await expect(login()).rejects.toThrow(blocked);
    });

    it.each([
      ['no answer', offline],
      ['half an answer', () => new Response('{"access_tok', { status: 200 })],
    ])('when %s comes from Lichess', async (_, from) => {
      answer = from;
      await expect(completeLogin()).rejects.toThrow("You are not logged in. Lichess didn't answer. Check your connection and try again.");
    });
  });

  it('is empty, not a crash, when there is no room for the name', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
    expect(() => saveName('RookRita')).not.toThrow();
    expect(savedName()).toBeNull();
  });
});
