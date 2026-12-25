-- A dive belongs to a player and a day, not to a group's room. Run this BEFORE
-- deploying the code that uses it. The previous code keeps working in between;
-- 008 then removes rooms.
--
-- Back up `submissions` first: this deletes the duplicate rows left by players who
-- dived in more than one group's room on the same day.

begin;

alter table submissions add column prompt_date date;

update submissions s
set prompt_date = coalesce(r.prompt_date, p.prompt_date, ((r.created_at at time zone 'utc') - interval '5 hours')::date)
from rooms r left join prompts p on p.id = r.prompt_id
where r.id = s.room_id;

-- Keep one room's worth of answers per player per day: the most complete, then the earliest.
with per_room as (
  select user_id, prompt_date, room_id,
    row_number() over (
      partition by user_id, prompt_date
      order by count(*) desc, min(submitted_at), room_id
    ) as rank
  from submissions
  group by user_id, prompt_date, room_id
)
delete from submissions s using per_room d
where d.rank > 1 and s.user_id = d.user_id and s.prompt_date = d.prompt_date and s.room_id = d.room_id;

-- Early rows stored a tier id (1-5) instead of points.
update submissions
set score = case score when 1 then 10 when 2 then 30 when 3 then 60 when 4 then 85 when 5 then 100 end
where score between 1 and 5;

alter table submissions add constraint submissions_user_date_round_key unique (user_id, prompt_date, round);
create index submissions_prompt_date_idx on submissions (prompt_date);

-- One row per player per day.
create view dives with (security_invoker = true) as
  select user_id, prompt_date, coalesce(sum(score), 0)::int as total, count(*)::int as rounds
  from submissions
  where prompt_date is not null
  group by user_id, prompt_date;

grant select on dives to anon, authenticated, service_role;

commit;
