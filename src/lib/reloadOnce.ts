// The views that load when they are opened are files named after one version of the site. A tab left open over a new
// deploy asks for files that are gone, and only loading the page again gets it the new version.
// Not for the bot's engine (maia.ts): it can be asked for again where it failed, and a reload would ask for an uploaded file again.

const KEY = 'shadowbook.reloadedAt';
/** Long enough to stop a loop, short enough that the next deploy gets its reload too. */
export const RELOAD_GAP_MS = 5 * 60_000;
/** The new page has long taken over by then, unless the visitor stopped the reload. */
export const RELOAD_WAIT_MS = 10_000;

interface Failure {
  siteAnswers: boolean;
  /** Still at the view that did not load. Someone who has gone on is not interrupted. */
  stillHere: boolean;
  /** 0 when this tab has not been reloaded before. */
  lastReload: number;
  now: number;
}

/** Load the page again, or show the error? */
export function shouldReload({ siteAnswers, stillHere, lastReload, now }: Failure): boolean {
  return siteAnswers && stillHere && now - lastReload > RELOAD_GAP_MS;
}

/** Asked rather than read from navigator.onLine, which is true on a dead connection too: a reload could end on the browser's error page. */
async function siteAnswers(): Promise<boolean> {
  try {
    return (await fetch(import.meta.env.BASE_URL, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

async function reloads(address: string): Promise<boolean> {
  const answers = await siteAnswers();
  try {
    const now = Date.now();
    if (!shouldReload({ siteAnswers: answers, stillHere: location.href === address, lastReload: Number(sessionStorage.getItem(KEY)), now })) return false;
    sessionStorage.setItem(KEY, String(now));
  } catch {
    return false; // Storage is blocked, so nothing would stop a loop.
  }
  location.reload();
  return true;
}

/** Wraps the import of a view. When it fails, the page is loaded again once; otherwise the error reaches the ErrorBoundary. */
export function reloadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  return () => {
    const address = location.href;
    return load().catch(async (error) => {
      // The loading text stays while the page loads again.
      if (await reloads(address)) await new Promise((done) => setTimeout(done, RELOAD_WAIT_MS));
      throw error;
    });
  };
}
