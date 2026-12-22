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
    ['loadGames', 'games?select=*&order=id'],
    ['loadMessages', 'messages?select=id,game_id,lichess_id,username,ply,body,created_at&order=created_at.desc&limit=300'],
    ['loadReactions', 'reactions?select=message_id,lichess_id,glyph&order=created_at.desc&limit=3000'],
    ['loadMatchTally', 'match_tally?select=pick,votes'],
    ['loadMatchWinner', 'match_info?select=winner&id=eq.1'],
    ['loadTally', 'prediction_tally?select=*'],
    ['loadLeaderboard', 'leaderboard?select=*&limit=10'],
    ['loadSync', 'sync_settings?select=broadcast_id,enabled,last_run,last_summary,last_error&id=eq.1'],
  ] as const)('%s asks for its rows with the publishable key and nothing else', async (load, query) => {
    await api[load]();
    expect(asked).toEqual([{ url: `${SUPABASE_URL}/rest/v1/${query}`, init: { headers: { apikey: SUPABASE_KEY } } }]);
  });

  it('gives the messages oldest first', async () => {
    answer = () => Response.json([{ id: 3 }, { id: 2 }, { id: 1 }]);
    expect((await api.loadMessages()).map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('counts the votes per game and for the match', async () => {
    answer = () => Response.json([{ game_id: 3, pick: 'draw', votes: 4 }, { game_id: 3, pick: 'gukesh', votes: 2 }, { game_id: 6, pick: 'sindarov', votes: 1 }]);
    expect(await api.loadTally()).toEqual({ 3: { draw: 4, gukesh: 2 }, 6: { sindarov: 1 } });
    answer = () => Response.json([{ pick: 'gukesh', votes: 5 }, { pick: 'sindarov', votes: 4 }]);
    expect(await api.loadMatchTally()).toEqual({ gukesh: 5, sindarov: 4 });
  });

  it('takes the only row of a one-row table, and null when there is none', async () => {
    expect(await api.loadMatchWinner()).toBeNull();
    expect(await api.loadSync()).toBeNull();
    answer = () => Response.json([{ winner: 'sindarov' }]);
    expect(await api.loadMatchWinner()).toBe('sindarov');
    answer = () => Response.json([{ enabled: true }]);
    expect(await api.loadSync()).toEqual({ enabled: true });
  });

  it('fails when the database answers with an error, so the page can say so', async () => {
    answer = () => Response.json({ message: 'no' }, { status: 503 });
    await expect(api.loadGames()).rejects.toThrow('503');
    await expect(api.loadReactions()).rejects.toThrow('503');
  });
});
