import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTACT, noAnswer, whoIsSilent } from './silence';

afterEach(() => vi.unstubAllGlobals());

describe('who gave no answer', () => {
  it("is the match server when the site's own server answers, with anything", async () => {
    for (const status of [200, 404, 503]) expect(await whoIsSilent(async () => new Response(null, { status }), '/')).toBe('server');
  });

  it("is the connection when the site's own server does not answer either", async () => {
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await whoIsSilent(offline, '/')).toBe('connection');
  });

  it('asks the site itself, cheaply and never from a cache', async () => {
    const asked: [string, RequestInit | undefined][] = [];
    await whoIsSilent(async (url, init) => {
      asked.push([url as string, init]);
      return new Response(null);
    }, '/');
    expect(asked).toEqual([['/', { method: 'HEAD', cache: 'no-store' }]]);
  });

  it('is the connection without asking when the browser knows it is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const ask = vi.fn(async () => new Response(null));
    expect(await whoIsSilent(ask, '/')).toBe('connection');
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('what a call without an answer says', () => {
  it('does not send the visitor to check a connection that works', () => {
    expect(noAnswer("Couldn't check your Lichess login", 'server')).toBe(
      "Couldn't check your Lichess login. The match server isn't answering right now. Try again later.",
    );
  });

  it('says where to write instead, for what can also be asked for by mail', () => {
    expect(noAnswer('Your data was not downloaded', 'server', true)).toBe(
      `Your data was not downloaded. The match server isn't answering right now. Try again later, or write to ${CONTACT}.`,
    );
  });

  it('asks the visitor to check their connection when that is what failed', () => {
    expect(noAnswer('Your report may not have been sent', 'connection', true)).toBe(
      "Your report may not have been sent. The match server didn't answer. Check your connection and try again.",
    );
  });
});
