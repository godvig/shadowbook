import { expect, it, vi } from 'vitest';
import { loadOpenings } from './openings';

it('asks for the opening names again after a failure', async () => {
  vi.doMock('./openings.json?raw', () => {
    throw new Error('no such file');
  });
  await expect(loadOpenings()).rejects.toThrow();
  vi.doUnmock('./openings.json?raw');
  expect(Object.keys(await loadOpenings()).length).toBeGreaterThan(3000);
});
