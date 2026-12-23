# Shadowbook Live – backend setup

The match tab reads the chat, the leaderboard and the match winner from Supabase, and writes only through one Edge Function.
The games come from a file, `public/match/wcc2026.json`, written from the `games` table by `npm run match-archive`.

| Piece | What it does |
|---|---|
| `migrations/20261113000000_match_hub.sql` | Tables (`games`, `players`, `predictions`, `messages`), row level security, public read grants, the `prediction_tally` and `leaderboard` views, realtime, and the 14 game rows. |
| `migrations/20261114000000_broadcast_sync.sql` | The `sync_settings` row, a generated shared secret in Vault, and a pg_cron job that calls the function every 30 seconds. |
| `migrations/20261114010000_service_role_grants.sql` | What the function itself may read and write. |
| `migrations/20261114020000_reactions.sql` | Reactions on messages. |
| `migrations/20261114030000_privacy_reports_match_winner.sql` | Reports, the picks for the match winner, `match_info` with the winner, and the 3 points for it on the leaderboard. |
| `migrations/20261114040000_retention.sql` | A daily job that removes accounts not used for three months, from 31 March 2027. |
| `functions/match-api` | Verifies the caller's Lichess token, then votes, posts, exports or deletes your data, or (for admins) moderates and sets the winner. Once `match_info` has a winner it takes no more votes, messages or reactions. It can also sync the games from a Lichess broadcast. `broadcast.ts` holds the pure logic, tested in `src/live/broadcast.test.ts` and `src/live/matchApi.test.ts`. |

Clients never get write access: the publishable key can only read what the policies allow.

## Setup (dashboard, about ten minutes)

1. **SQL Editor** → New query → paste the migrations in the order of their file names → Run each. If `…broadcast_sync` complains about `30 seconds`, change the schedule to `* * * * *`.
2. **Edge Functions** → Deploy a new function → name it `match-api` → paste `supabase/dist/match-api.ts` → Deploy. The dashboard editor takes a single file, and `npm run function:bundle` writes that one from the two in `functions/match-api/`.
3. In the function's settings, turn **off** "Verify JWT" (callers authenticate with a Lichess token, not a Supabase session).
4. **Edge Functions → Secrets**: add
   - `ADMIN_LICHESS_IDS` – your Lichess username in lower case (comma-separated for more admins)
   - `ALLOWED_ORIGINS` – `https://shadowbook.godvig.com,http://localhost:5173`

With the CLI instead: `supabase db push` and `supabase functions deploy match-api --no-verify-jwt`.

## Updating the function

Run `npm run function:bundle`, replace everything in the dashboard's `match-api` editor with `supabase/dist/match-api.ts`, and deploy.
Download the old code first: the editor keeps no earlier versions. Check afterwards that "Verify JWT" is still off.

## After the match

Log in with Lichess as an admin: "Moderation and result" at the bottom of the Match tab shows reported messages, hides or restores them, bans an account and sets the match winner.

The site has no controls for the games or the sync any more. Both were for the match while it was played, and what is left of them is in the database and the function:

- `sync_settings` holds the broadcast and whether the sync is on. The `match-sync` job goes on calling the function, which answers "Sync is off." while `enabled` is false.
  To stop the calls too, run `select cron.unschedule('match-sync');` in the SQL Editor.
- `games` is what the function wrote during the match. After correcting a game there, run `npm run match-archive` and commit the file: the site does not read the table.
