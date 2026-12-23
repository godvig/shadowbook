import { afterEach, describe, expect, it, vi } from 'vitest';
import { countView } from './counter';
import { demoOpponent, makeOpponent } from './opponent';
import { countedPath, parsePlay, playHash, samePlayer, whoIs, type PlayPage } from './playRoute';
import type { PresetInfo } from './presets';

const PAGES: PlayPage[] = ['report', 'game', 'debrief'];

describe('addresses for sparring', () => {
  it('reads and writes every page of every kind of opponent', () => {
    for (const who of ['chess.com/Some-One_1', 'lichess/pawnstorm_ida', 'demo', 'sindarov', 'gukesh', 'pgn'])
      for (const page of PAGES) expect(parsePlay(playHash({ who, page }))).toEqual({ who, page });
    expect(playHash({ who: 'chess.com/pawnstorm_ida', page: 'report' })).toBe('#play/chess.com/pawnstorm_ida');
    expect(playHash({ who: 'demo', page: 'debrief' })).toBe('#play/demo/debrief');
  });

  it('takes only names that chess.com and Lichess allow', () => {
    for (const name of ['', 'a', 'x'.repeat(31), 'a b', 'a%20b', 'a.b', '..', '<b>', 'Björn', '%E0%A4%A']) expect(parsePlay(`#play/lichess/${name}`)).toBeNull();
    expect(parsePlay(`#play/lichess/${'x'.repeat(30)}`)).not.toBeNull();
  });

  it('leaves every other address alone', () => {
    for (const hash of ['', '#', '#play', '#play/', '#player/demo', '#play/nobody', '#play/chess.com', '#play/icc/someone', '#library', '#privacy', '#game/3', '#spar', '#predict'])
      expect(parsePlay(hash)).toBeNull();
  });

  it('shows the report for a page it does not know', () => {
    expect(parsePlay('#play/demo/statistics')).toEqual({ who: 'demo', page: 'report' });
    expect(parsePlay('#play/lichess/pawnstorm_ida/')).toEqual({ who: 'lichess/pawnstorm_ida', page: 'report' });
  });

  it('names an opponent the way the address does, and never the player of an uploaded file', () => {
    expect(whoIs(demoOpponent())).toBe('demo');
    expect(whoIs(makeOpponent('chess.com', 'RookRita', []))).toBe('chess.com/RookRita');
    expect(whoIs(makeOpponent('pgn', 'RookRita', []))).toBe('pgn');
    expect(whoIs({ ...makeOpponent('preset', 'Javokhir Sindarov', []), preset: { id: 'sindarov' } as PresetInfo })).toBe('sindarov');
  });

  it('knows a player however the name is typed, but not on the other site', () => {
    expect(samePlayer('lichess/PawnStorm_Ida', 'lichess/pawnstorm_ida')).toBe(true);
    expect(samePlayer('lichess/pawnstorm_ida', 'chess.com/pawnstorm_ida')).toBe(false);
  });
});

describe('what visit counting is told about them', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the page, never whose games it is about', () => {
    const sent: URL[] = [];
    const window = { screen: { width: 390 }, self: {}, top: {} };
    window.top = window.self;
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', { title: 'Shadowbook', referrer: '' });
    vi.stubGlobal('navigator', { sendBeacon: (url: string) => sent.push(new URL(url)) });
    for (const page of PAGES) {
      vi.stubGlobal('location', { host: 'shadowbook.godvig.com', pathname: '/', search: '', hash: playHash({ who: 'lichess/pawnstorm_ida', page }) });
      countView(countedPath(parsePlay(location.hash)!.page, location.pathname));
    }
    expect(sent.map((url) => url.searchParams.get('p'))).toEqual(['shadowbook.godvig.com/report', 'shadowbook.godvig.com/game', 'shadowbook.godvig.com/debrief']);
    expect(sent.join()).not.toContain('pawnstorm');
  });

  it('is the page’s own address for the match pages and the start page', () => {
    expect(countedPath('match', '/sv/schack-vm-2026/')).toBe('/sv/schack-vm-2026/');
    expect(countedPath('home', '/')).toBe('/');
    expect(countedPath('library', '/')).toBe('/library');
  });
});
