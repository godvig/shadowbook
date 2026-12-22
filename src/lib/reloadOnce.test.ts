import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RELOAD_GAP_MS, RELOAD_WAIT_MS, reloadOnce, shouldReload } from './reloadOnce';

describe('load the page again, or show the error', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  const missing = { siteAnswers: true, stillHere: true, lastReload: 0, now };

  it('loads again when the site answers: the file is gone because a new version was published', () => {
    expect(shouldReload(missing)).toBe(true);
  });

  it('shows the error when the site does not answer: a reload could lose the page that is showing', () => {
    expect(shouldReload({ ...missing, siteAnswers: false })).toBe(false);
  });

  it('leaves the page alone when the visitor has gone on, perhaps to a game', () => {
    expect(shouldReload({ ...missing, stillHere: false })).toBe(false);
  });

  it('shows the error right after a reload, and loads again at a later version', () => {
    expect(shouldReload({ ...missing, lastReload: now - 3000 })).toBe(false);
    expect(shouldReload({ ...missing, lastReload: now - RELOAD_GAP_MS - 1 })).toBe(true);
  });
});

describe('a view whose file does not load', () => {
  const view = reloadOnce(() => Promise.reject(new TypeError('no such file')));
  const page = { href: '', reload: vi.fn() };
  beforeEach(() => {
    const saved = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
    vi.stubGlobal('location', page);
    vi.stubGlobal('fetch', async () => new Response());
    page.href = '/#library';
    page.reload.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reloads the page once and keeps the loading text meanwhile; the second time it fails', async () => {
    const waited = new Promise((done) => setTimeout(done, 20, 'still loading'));
    expect(await Promise.race([view(), waited])).toBe('still loading');
    expect(page.reload).toHaveBeenCalledTimes(1);
    await expect(view()).rejects.toThrow('no such file');
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it('fails after all when the reload was stopped, so that the loading text does not stay for good', async () => {
    vi.useFakeTimers();
    const failing = expect(view()).rejects.toThrow('no such file');
    await vi.advanceTimersByTimeAsync(RELOAD_WAIT_MS);
    await failing;
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload a page that has moved to another view meanwhile', async () => {
    const failing = view();
    page.href = '/';
    await expect(failing).rejects.toThrow('no such file');
    expect(page.reload).not.toHaveBeenCalled();
  });

  it('fails at once offline, and when storage is blocked so that nothing would stop a loop', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    await expect(view()).rejects.toThrow('no such file');
    vi.stubGlobal('fetch', async () => new Response());
    vi.stubGlobal('sessionStorage', undefined);
    await expect(view()).rejects.toThrow('no such file');
    expect(page.reload).not.toHaveBeenCalled();
  });

  it('leaves a view that loads alone', async () => {
    expect(await reloadOnce(async () => 'the view')()).toBe('the view');
  });
});
