import { describe, expect, it } from 'vitest';
import { demoOpponent, makeOpponent } from './opponent';
import type { PresetInfo } from './presets';
import { botShare } from './shareBot';

const SITE = 'https://shadowbook.godvig.com/';

describe('sharing a bot', () => {
  it('links to the report and says whose openings they are', () => {
    expect(botShare(makeOpponent('lichess', 'pawnstorm_ida', []), null, SITE)).toEqual({
      url: 'https://shadowbook.godvig.com/#play/lichess/pawnstorm_ida',
      text: "Spar against pawnstorm_ida's openings on Shadowbook",
    });
    expect(botShare(demoOpponent(), null, SITE)?.url).toBe('https://shadowbook.godvig.com/#play/demo');
  });

  it('is a challenge when the bot is you, on that site', () => {
    const mine = makeOpponent('chess.com', 'RookRita', []);
    expect(botShare(mine, { site: 'chesscom', username: 'rookrita' }, SITE)?.text).toBe('Can you beat my openings? Spar against my Shadowbook bot.');
    expect(botShare(mine, { site: 'lichess', username: 'rookrita' }, SITE)?.text).toBe("Spar against RookRita's openings on Shadowbook");
  });

  it('uses the short name of a finalist', () => {
    const sindarov = { ...makeOpponent('preset', 'Javokhir Sindarov', []), preset: { id: 'sindarov', meta: { display: 'Sindarov' } } as PresetInfo };
    expect(botShare(sindarov, null, SITE)).toEqual({ url: 'https://shadowbook.godvig.com/#play/sindarov', text: "Spar against Sindarov's openings on Shadowbook" });
  });

  it('is not offered for an uploaded file, which nobody else can open', () => {
    expect(botShare(makeOpponent('pgn', 'RookRita', []), null, SITE)).toBeNull();
  });
});
