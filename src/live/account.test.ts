import { describe, expect, it } from 'vitest';
import { accountSlot, expiredText, rememberedMe, shouldAskWhoami, uncheckedNotice } from './account';

describe('account slot in the top bar', () => {
  it('shows the menu on every tab when logged in', () => {
    expect(accountSlot(true, true)).toBe('menu');
    expect(accountSlot(false, true)).toBe('menu');
  });

  it('offers the login on the match hub only', () => {
    expect(accountSlot(true, false)).toBe('login');
    expect(accountSlot(false, false)).toBe('none');
  });
});

describe('who is logged in', () => {
  it('asks the match server in the match hub only, with a login, and once', () => {
    expect(shouldAskWhoami('lio_abc', true, false)).toBe(true);
    expect(shouldAskWhoami('lio_abc', false, false)).toBe(false);
    expect(shouldAskWhoami('lio_abc', true, true)).toBe(false);
    expect(shouldAskWhoami(null, true, false)).toBe(false);
    expect(shouldAskWhoami('', true, false)).toBe(false);
  });

  it('remembers the name the server confirmed last time, and claims nothing else', () => {
    expect(rememberedMe('lio_abc', 'RookRita')).toEqual({ id: 'rookrita', username: 'RookRita', admin: false });
  });

  it('is nobody with only half of a login', () => {
    expect(rememberedMe('lio_abc', null)).toBeNull();
    expect(rememberedMe(null, 'RookRita')).toBeNull();
  });
});

describe('what a failed call says about the login', () => {
  it('says where to log in again: only the match hub has the button', () => {
    expect(expiredText(true)).toBe('Your Lichess login has expired. Log in again to chat.');
    expect(expiredText(false)).toBe('Your Lichess login has expired. Log in again on the Match tab.');
  });

  it('does not blame the login when the server is the one that failed, and offers to ask again', () => {
    for (const status of [0, 500, 503])
      expect(uncheckedNotice(status, 'Request failed.')).toEqual({ text: "Couldn't check your Lichess login. The match server didn't answer.", error: true, retry: true });
  });

  it("passes on the server's own words for a refusal, where asking again would not help", () => {
    expect(uncheckedNotice(403, 'This account cannot post or vote here.')).toEqual({ text: 'This account cannot post or vote here.', error: true });
  });
});
