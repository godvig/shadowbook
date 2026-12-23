import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchChessCom, fetchLichess, SourceError, whyNotRead, worthRetrying } from './sources';

const line = JSON.stringify({ id: 'g1', variant: 'standard', speed: 'blitz', status: 'mate', winner: 'white', moves: 'e4 e5', players: { white: { user: { name: 'a' } }, black: { user: { name: 'b' } } } });

describe('fetchLichess', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for the newest games as before, and adds since only when given', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return new Response(line, { status: 200 });
    });
    await fetchLichess('someone');
    await fetchLichess('someone', { max: 1000, since: 1_700_000_000_000.4 });
    expect(urls[0]).toBe('https://lichess.org/api/games/user/someone?max=800&moves=true&clocks=false&evals=false&opening=false');
    expect(urls[1]).toBe('https://lichess.org/api/games/user/someone?max=1000&since=1700000000000&moves=true&clocks=false&evals=false&opening=false');
  });
});

describe('why a player could not be read', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const blocked = new SourceError('Could not reach it.', 'network');

  it('passes on what the source said, and how to get around chess.com', () => {
    expect(whyNotRead(new SourceError('No player with that username was found.', 'not-found'), 'chess.com')).toBe('No player with that username was found.');
    expect(whyNotRead(blocked)).toBe('Could not reach it.');
    expect(whyNotRead(blocked, 'sindarov')).toBe('Could not reach it.');
    expect(whyNotRead(blocked, 'lichess')).toBe('Could not reach it. You can also upload a PGN export.');
    expect(whyNotRead(blocked, 'chess.com')).toBe('Could not reach it. chess.com sometimes blocks requests from other websites – try again, use Lichess, or upload a PGN export.');
  });

  it('says what to do when the site answers with an error', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }));
    await expect(fetchLichess('someone')).rejects.toThrow('Lichess answered 503. Try again in a minute.');
    await expect(fetchChessCom('someone')).rejects.toThrow('chess.com answered 503. Try again in a minute.');
  });

  it('names the site that did not answer, and leaves the way around it to the page that has one', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    const said = expect(fetchChessCom('someone')).rejects.toThrow(/^Could not reach chess\.com\. Check your connection\.$/);
    await vi.runAllTimersAsync();
    await said;
  });

  it('offers another try only when it can end differently', () => {
    expect(worthRetrying(blocked)).toBe(true);
    expect(worthRetrying(new SourceError('Lichess answered 503.', 'other'))).toBe(true);
    expect(worthRetrying(new SyntaxError('Unexpected token <'))).toBe(true);
    expect(worthRetrying(new SourceError('No player with that username was found.', 'not-found'))).toBe(false);
    expect(worthRetrying(new SourceError('This player has no public games on chess.com.', 'empty'))).toBe(false);
  });

  it('never shows the browser’s own words', () => {
    expect(whyNotRead(new SyntaxError('Unexpected token < in JSON'), 'lichess')).toBe("Couldn't read that player's games. Try again in a minute.");
    expect(whyNotRead(undefined, 'chess.com')).toBe("Couldn't read that player's games. Try again in a minute.");
  });
});
