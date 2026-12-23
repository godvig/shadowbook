import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadIdentity, loadYourElo, saveIdentity, saveYourElo } from './storage';

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('identity', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('saves, reads back trimmed, and removes only itself', () => {
    const ls = fakeStorage();
    ls.setItem('shadowbook.engine', '1');
    const events: string[] = [];
    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('window', { dispatchEvent: (e: Event) => events.push(e.type) });
    saveIdentity({ site: 'lichess', username: '  pawnstorm_ida ' });
    expect(loadIdentity()).toEqual({ site: 'lichess', username: 'pawnstorm_ida' });
    saveIdentity(null);
    expect(loadIdentity()).toBeNull();
    expect(ls.getItem('shadowbook.engine')).toBe('1');
    expect(events).toEqual(['shadowbook-identity', 'shadowbook-identity']);
  });

  it('ignores a value it cannot read', () => {
    const ls = fakeStorage();
    vi.stubGlobal('localStorage', ls);
    ls.setItem('shadowbook.you', '{"site":"icc","username":"x"}');
    expect(loadIdentity()).toBeNull();
    ls.setItem('shadowbook.you', 'not json');
    expect(loadIdentity()).toBeNull();
  });

  it('works without storage', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(loadIdentity()).toBeNull();
  });
});

describe('your rating', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is remembered, and 1500 until you have chosen one', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    expect(loadYourElo()).toBe(1500);
    saveYourElo(1850);
    expect(loadYourElo()).toBe(1850);
  });

  it('is 1500 for a value it cannot read, and without storage', () => {
    const ls = fakeStorage();
    vi.stubGlobal('localStorage', ls);
    saveYourElo(1850);
    ls.m.forEach((_, key) => ls.setItem(key, 'strong'));
    expect(loadYourElo()).toBe(1500);
    vi.stubGlobal('localStorage', undefined);
    saveYourElo(1850);
    expect(loadYourElo()).toBe(1500);
  });
});
