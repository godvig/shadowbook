import { describe, expect, it } from 'vitest';
import { closedReply, whoFrom } from '../../supabase/functions/match-api/broadcast';

describe('who a Lichess token belongs to', () => {
  it('is the account that Lichess answers with, its id in lower case', () => {
    expect(whoFrom(200, { id: 'RookRita', username: 'RookRita' })).toEqual({ user: { id: 'rookrita', username: 'RookRita' } });
  });

  it('is nobody only when Lichess says so', () => {
    expect(whoFrom(401, null)).toEqual({ status: 401, error: 'Log in with Lichess first.' });
  });

  it.each([
    ['is busy', 429, null],
    ['is down', 502, null],
    ['refuses', 403, null],
    ['cannot be reached', 0, null],
    ['answers with something else', 200, null],
    ['answers without an account', 200, {}],
  ])('is not known when Lichess %s, which must not log anyone out', (_, status, account) => {
    expect(whoFrom(status, account)).toEqual({ status: 503, error: 'Lichess did not answer. Try again in a minute.' });
  });
});

describe('what is closed when the match is over', () => {
  const over = { status: 409, error: 'The match is over. The chat is closed.' };

  it.each(['post', 'react', 'predict', 'predict_match'])('%s, once there is a winner', (action) => {
    expect(closedReply(action, 'sindarov')).toEqual(over);
    expect(closedReply(action, null)).toBeNull();
    expect(closedReply(action, undefined)).toBeNull();
  });

  it.each(['whoami', 'my_data', 'delete_me', 'report', 'admin_reports', 'admin_hide', 'admin_dismiss', 'admin_ban', 'admin_match_winner'])('not %s', (action) => {
    expect(closedReply(action, 'sindarov')).toBeNull();
  });
});
