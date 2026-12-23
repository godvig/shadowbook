import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let online = true;
/** Like ONNX Runtime: it fetches its own file when it starts, and refuses every start after one that failed. */
let refuses = false;
vi.mock('maia3-js/web', () => ({
  Maia3: class {
    async load() {
      refuses ||= !online;
      if (refuses) throw new Error("previous call to 'initializeWebAssembly()' failed.");
    }
  },
}));

describe('loading the engine', () => {
  beforeEach(() => {
    vi.resetModules();
    online = true;
    refuses = false;
    vi.stubGlobal('fetch', async () => {
      if (!online) throw new TypeError('Failed to fetch');
      return new Response('wasm');
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('works when it is tried again with the connection back', async () => {
    const { loadMaia } = await import('./maia');
    online = false;
    await expect(loadMaia()).rejects.toThrow();
    online = true;
    await expect(loadMaia()).resolves.toBeDefined();
  });

  it('does not start on an answer that is not the file', async () => {
    const { loadMaia } = await import('./maia');
    vi.stubGlobal('fetch', async () => new Response('Not found', { status: 404 }));
    await expect(loadMaia()).rejects.toThrow('404');
  });

  it('is loaded once, and says that it is loading from the start', async () => {
    const { loadMaia, onMaiaProgress } = await import('./maia');
    const seen: number[] = [];
    onMaiaProgress((pct) => seen.push(pct));
    expect(await loadMaia()).toBe(await loadMaia());
    expect(seen).toEqual([0, 1]);
  });
});
