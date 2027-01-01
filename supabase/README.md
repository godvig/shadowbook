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
| `migrations/20261227000000_cron_log_cleanup.sql` | Removes the `match-sync` job, and adds a daily job that keeps seven days of pg_cron's run log. |
| `migrations/20270101000000_tighten_privileges.sql` | Takes `TRUNCATE`, `REFERENCES`, `TRIGGER` and `MAINTAIN` on the tables and views back from `anon` and `authenticated`, and gives `game_winner` a fixed `search_path`. |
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

## Deployed functions

`match-api` is the only Edge Function that should exist in the project. Delete every other one: each function has full access to the database, and one that is left behind keeps running its old code.
That was the case with `rapid-api`, an early copy of `match-api` that was never in this repository: it could still write to the chat after `match-api` had closed it, until it was deleted by hand.

To check, for example after a deploy, open **Edge Functions** in the dashboard or run `supabase functions list`. Only `match-api` should be listed.

## After the match

Log in with Lichess as an admin: "Moderation and result" at the bottom of the Match tab shows reported messages, hides or restores them, bans an account and sets the match winner.

The site has no controls for the games or the sync any more. Both were for the match while it was played, and what is left of them is in the database and the function:

- `sync_settings` holds the broadcast and whether the sync is on. It is off, and the `match-sync` job that called the function every 30 seconds is gone: `…cron_log_cleanup.sql` removes it.
- `games` is what the function wrote during the match. After correcting a game there, run `npm run match-archive` and commit the file: the site does not read the table.

### Jobs in the database

Two pg_cron jobs are left, both daily: `remove-inactive-players` (03:17 UTC, the retention the privacy page promises) and `cron-log-cleanup` (02:43 UTC).
pg_cron writes a row to `cron.job_run_details` for every run of every job and never removes one; `cron-log-cleanup` deletes the rows older than seven days, as [Supabase recommends](https://supabase.com/docs/guides/cron/quickstart).
Before it existed, `match-sync` filled that table with about 200 MB of the database's 212 (the free plan has 500 MB), until it was cleared by hand with `truncate cron.job_run_details;` on 27 December 2026.

**If you start the sync again** for another event, by running the `cron.schedule('match-sync', …)` part of `…broadcast_sync.sql`, unschedule it when the event is over: `select cron.unschedule('match-sync');`.
Turning the sync off on the site or in `sync_settings` is not enough. The job goes on calling the function every 30 seconds, the function answers "Sync is off.", and every call is one more Edge Function invocation and one more row in the run log: 2,880 a day, a week's worth kept even with the cleanup.

### Keeping the project awake

Supabase pauses a free project after a week with too little activity, and since the match nothing calls the database on a schedule.
[`.github/workflows/supabase.yml`](../.github/workflows/supabase.yml) reads one row of `sync_settings` four times a day with the publishable key ([`scripts/supabase-ping.mjs`](../scripts/supabase-ping.mjs)).
Supabase does not say whether scheduled requests count as activity, so when the read fails twice the workflow opens an issue, "Supabase does not answer", which says how to resume the project.

- GitHub turns off scheduled workflows in a public repository after 60 days without activity there. Turn it on again under Actions → Keep Supabase awake → **Enable workflow**.
- While the project is paused, the match page has no chat or leaderboard, a Lichess login cannot be confirmed, and `remove-inactive-players` does not run.
- A paused project can be resumed from the dashboard (the project → **Resume project**) for up to a year.
