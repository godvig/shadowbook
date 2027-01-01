-- Tighten privileges: anon and authenticated keep SELECT on the tables and views where they have it, and nothing else,
-- and game_winner gets a fixed search_path.
-- Run it in the SQL Editor. It can be run more than once.
--
-- "Automatically expose new tables" is off in this project, but that setting still leaves both roles TRUNCATE,
-- REFERENCES, TRIGGER and, from Postgres 17, MAINTAIN on every new table and view
-- (https://supabase.com/docs/guides/api/securing-your-api, "Default privileges"). The REST API does not use them, but
-- SQL that runs as one of the roles can, and row level security does not stop a TRUNCATE.
-- A table or view made later gets them again, until a migration takes them back.

-- 1. "All tables" covers the views too. SELECT is not named, so it stays where it is.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

--    MAINTAIN (vacuum, reindex, lock table) came with Postgres 17. On older versions, naming it is an error.
do $$
begin
  if current_setting('server_version_num')::int >= 170000 then
    revoke maintain on all tables in schema public from anon, authenticated;
  end if;
end;
$$;

-- 2. game_winner reads its argument and compares with "=", nothing else. Postgres always looks in pg_catalog, where "="
--    is, so the function works with the empty search_path that Supabase recommends.
alter function public.game_winner(public.games) set search_path = '';

-- To check afterwards, one at a time:
--   select a.grantee::regrole, a.privilege_type, count(*), string_agg(c.relname, ', ' order by c.relname) as names
--   from pg_class c, aclexplode(c.relacl) a
--   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
--     and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
--   group by 1, 2 order by 1, 2;
--     → two rows, one for each role, both SELECT on the same 8: games, leaderboard, match_info, match_tally, messages,
--       prediction_tally, reactions and sync_settings. (information_schema would not show a MAINTAIN that is left.)
--   select array_to_string(proconfig, ', ') from pg_proc where oid = 'public.game_winner(public.games)'::regprocedure;
--     → search_path=""
--   select public.game_winner(g), count(*) from public.games g where g.result is not null group by 1 order by 1;
--     → draw 9, gukesh 1, sindarov 3
