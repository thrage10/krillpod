-- Every player's lifetime average, for the global leaderboard. One row per player with
-- at least one finished dive. Run this BEFORE deploying the code that uses it.
--
-- Same rule as the group page: today's dive only counts once it's finished, so being
-- partway through one doesn't drag the average down. The day turns over at 05:00 UTC.
create or replace view player_averages with (security_invoker = true) as
  with today as (
    select d.day, (select count(*) from prompts p where p.prompt_date = d.day) as prompts
    from (select ((now() at time zone 'utc') - interval '5 hours')::date as day) d
  ),
  averages as (
    select d.user_id, avg(d.total)::float8 as average, count(*)::int as dives
    from dives d cross join today t
    where d.prompt_date < t.day or d.rounds >= t.prompts
    group by d.user_id
  )
  select a.user_id, u.nickname, a.average, a.dives,
    exists (select 1 from submissions s where s.user_id = a.user_id and s.score = 100) as has_krillion
  from averages a join users u on u.id = a.user_id;

grant select on player_averages to anon, authenticated, service_role;
