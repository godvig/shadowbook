// When the match server gives no answer, whether it is the server or the visitor's connection. A paused or stopped
// Supabase project looks to the browser just like a dropped connection, so the site's own server is asked: it answers
// whenever the connection works, and then the match server is the one that is silent.

/** Who gave no answer: the match server itself, or the visitor's connection. */
export type Silent = 'server' | 'connection';

/** Where to write when the match server cannot do it: the address on the privacy page. */
export const CONTACT = 'adamenglund@godvig.com';

/**
 * Whether the visitor's connection works: the site's own server answers, with anything at all. Asked only after the
 * match server did not answer, and never from a cache.
 */
export async function whoIsSilent(ask: typeof fetch = fetch, site: string = import.meta.env.BASE_URL): Promise<Silent> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'connection';
  return ask(site, { method: 'HEAD', cache: 'no-store' }).then(
    () => 'server',
    () => 'connection',
  );
}

/**
 * What a failed call says when the server gives no words of its own. `lost` is what may not have happened; `writeInstead`
 * offers the contact address for what the visitor can also ask for by mail.
 */
export function noAnswer(lost: string, silent: Silent, writeInstead = false): string {
  if (silent === 'connection') return `${lost}. The match server didn't answer. Check your connection and try again.`;
  return `${lost}. The match server isn't answering right now. Try again later${writeInstead ? `, or write to ${CONTACT}` : ''}.`;
}
