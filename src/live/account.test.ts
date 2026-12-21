import { describe, expect, it } from 'vitest';
import { accountSlot, shouldAskWhoami } from './account';

describe('account slot in the top bar', () => {
  it('shows the menu on every tab when logged in', () => {
    expect(accountSlot(true, true)).toBe('menu');
    expect(accountSlot(false, true)).toBe('menu');
  });

  it('offers the login on the match hub only', () => {
    expect(accountSlot(true, false)).toBe('login');
    expect(accountSlot(false, false)).toBe('none');
  });

  it('asks who is logged in only when a token is saved', () => {
    expect(shouldAskWhoami(null)).toBe(false);
    expect(shouldAskWhoami('')).toBe(false);
    expect(shouldAskWhoami('lio_abc')).toBe(true);
  });
});
