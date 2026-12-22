import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

let asked: { url: string; init?: RequestInit }[];
let answer: () => Response;
beforeEach(() => {
  asked = [];
  answer = () => Response.json([]);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    return answer();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('reads from the match database', () => {
  it.each([
    ['loadMessages', 'messages?select=id,game_id,lichess_id,username,ply,body,created_at&order=created_at.desc&limit=300'],
    ['loadReactions', 'reactions?select=message_id,lichess_id,glyph&order=created_at.desc&limit=3000'],
    ['loadMatchWinner', 'match_info?select=winner&id=eq.1'],
    ['loadLeaderboard', 'leaderboard?select=*&limit=10'],
  ] as const)('%s asks for its rows with the publishable key and nothing else', async (load, query) => {
    await api[load]();
    expect(asked).toEqual([{ url: `${SUPABASE_URL}/rest/v1/${query}`, init: { headers: { apikey: SUPABASE_KEY } } }]);
  });

  it('gives the messages oldest first', async () => {
    answer = () => Response.json([{ id: 3 }, { id: 2 }, { id: 1 }]);
    expect((await api.loadMessages()).map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('gives the match winner, and null before there is one', async () => {
    expect(await api.loadMatchWinner()).toBeNull();
    answer = () => Response.json([{ winner: 'sindarov' }]);
    expect(await api.loadMatchWinner()).toBe('sindarov');
  });

  it('fails when the database answers with an error, so the page can leave the part out', async () => {
    answer = () => Response.json({ message: 'no' }, { status: 503 });
    await expect(api.loadLeaderboard()).rejects.toThrow('503');
    await expect(api.loadReactions()).rejects.toThrow('503');
  });
});
