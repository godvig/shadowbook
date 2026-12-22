// "Log in with Lichess": OAuth 2 authorization code flow with PKCE, entirely in the browser.
// Lichess accepts public clients without registration, so there is no client secret.
import { LICHESS, LICHESS_CLIENT_ID } from './config';
import { MATCH_PATH, isMatchPath } from './routes';

const TOKEN_KEY = 'shadowbook.lichessToken';
const NAME_KEY = 'shadowbook.lichessName';
const PENDING_KEY = 'shadowbook.oauthPending';
const BLOCKED = "You can't log in, because this browser blocks storage for the site. Allow it and try again.";

export function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

const random = (n: number) => base64url(crypto.getRandomValues(new Uint8Array(n)));
const redirectUri = () => location.origin + import.meta.env.BASE_URL;

function store(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export const getToken = () => store()?.getItem(TOKEN_KEY) ?? null;

/** Your Lichess name as the match server last confirmed it, so that the top bar can show it without asking. */
export const savedName = () => store()?.getItem(NAME_KEY) ?? null;

export function saveName(name: string): void {
  try {
    store()?.setItem(NAME_KEY, name);
  } catch {
    // No room: the next visit to the match hub asks for the name again.
  }
}

/** Forgets the login in this browser. */
export function forgetLogin(): void {
  store()?.removeItem(TOKEN_KEY);
  store()?.removeItem(NAME_KEY);
}

/** Goes to Lichess to log in. Throws when the browser cannot keep a login. */
export async function login(): Promise<void> {
  const verifier = random(48);
  const state = random(16);
  // Remember which language's match page the visitor logged in from, to send them back there.
  const returnTo = isMatchPath(location.pathname) ? location.pathname : undefined;
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, returnTo }));
  } catch {
    throw new Error(BLOCKED);
  }
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: LICHESS_CLIENT_ID,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
    state,
  });
  location.assign(`${LICHESS}/oauth?${q}`);
}

/** The Library's "Send to Lichess" asks for its own login; its state starts with this, which a match login never does. */
export const LIBRARY_STATE = 'library.';
const returnState = () => new URLSearchParams(location.search).get('state');

/** True when this page load is the return from a match hub login. */
export const isOAuthReturn = () => !!returnState() && !returnState()!.startsWith(LIBRARY_STATE);
/** True when this page load is the return from the Library's login for sending decks to Lichess. */
export const isLibraryOAuthReturn = () => !!returnState()?.startsWith(LIBRARY_STATE);

/** Finishes a login after Lichess redirects back. Returns the token, or null if this was not a login return. */
export async function completeLogin(): Promise<string | null> {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const state = params.get('state');
  if (!state) return null;
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as { verifier: string; state: string; returnTo?: string } | null;
  sessionStorage.removeItem(PENDING_KEY);
  history.replaceState(null, '', pending?.returnTo && isMatchPath(pending.returnTo) ? pending.returnTo : MATCH_PATH);
  if (!code || !pending || pending.state !== state) throw new Error('Lichess login was cancelled or expired. Try again.');
  const noAnswer = (): never => {
    throw new Error("You are not logged in. Lichess didn't answer. Check your connection and try again.");
  };
  const res = await fetch(`${LICHESS}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: pending.verifier,
      redirect_uri: redirectUri(),
      client_id: LICHESS_CLIENT_ID,
    }),
  }).catch(noAnswer);
  if (!res.ok) throw new Error('Lichess did not accept the login. Try again.');
  const { access_token } = (await res.json().catch(noAnswer)) as { access_token: string };
  try {
    localStorage.setItem(TOKEN_KEY, access_token);
  } catch {
    throw new Error(BLOCKED);
  }
  return access_token;
}

export async function logout(): Promise<void> {
  const token = getToken();
  forgetLogin();
  if (token) await fetch(`${LICHESS}/api/token`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
}
