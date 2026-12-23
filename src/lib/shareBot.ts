import type { Opponent } from './opponent';
import { playHash, samePlayer, whoIs } from './playRoute';
import type { Identity } from './storage';

/** What "Share this bot" hands over: a link to the report and a line of text. Null for an uploaded file, which nobody else can open. */
export function botShare(o: Opponent, you: Identity | null, site: string): { url: string; text: string } | null {
  if (o.site === 'pgn') return null;
  const who = whoIs(o);
  const mine = you && samePlayer(who, `${you.site === 'chesscom' ? 'chess.com' : you.site}/${you.username}`);
  return {
    url: site + playHash({ who, page: 'report' }),
    text: mine ? 'Can you beat my openings? Spar against my Shadowbook bot.' : `Spar against ${o.preset?.meta.display ?? o.username}'s openings on Shadowbook`,
  };
}
