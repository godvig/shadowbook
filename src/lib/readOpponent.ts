import { DEMO_USERNAME } from './demo';
import { demoOpponent, scout, type Opponent, type ScoutOptions } from './opponent';
import { loadPreset, PRESET_IDS, PRESET_NAMES } from './presets';

const presetOf = (who: string) => PRESET_IDS.find((id) => id === who);

/** The opponent an address names (playRoute.ts), with their games. Not for an uploaded file, which only the open tab has. */
export async function readOpponent(who: string, opts: ScoutOptions = {}): Promise<Opponent> {
  if (who === 'demo') return demoOpponent();
  const preset = presetOf(who);
  if (preset) {
    opts.onProgress?.(`Loading ${PRESET_NAMES[preset]}…`);
    return loadPreset(preset);
  }
  const [site, name] = who.split('/') as ['chess.com' | 'lichess', string];
  return scout(site, name, opts);
}

/** Their name, before their games are here. */
export function opponentName(who: string): string {
  const preset = presetOf(who);
  return who === 'demo' ? DEMO_USERNAME : preset ? PRESET_NAMES[preset] : who.split('/')[1];
}
