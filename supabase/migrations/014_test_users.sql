-- Marks accounts used for testing, and leaves them out of the global leaderboard. To
-- mark another one, set is_test to true on its row. The app's code doesn't read the
-- column, so this can run before or after a deploy.
begin;

alter table users add column if not exists is_test boolean not null default false;

update users set is_test = true
where lower(nickname) in (
  'test', 'test1', 'test2', 'test3', 'test4', 'test5', 'test6', 'test7', 'test8', 'testuser123', 'nodetest'
);

-- Same as 013, minus test users.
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
  from averages a join users u on u.id = a.user_id
  where not u.is_test;

commit;
