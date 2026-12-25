-- Remove rooms. Run this AFTER the code from 007 is deployed: the previous code
-- stops working once it runs.

begin;

-- Answers the previous code saved between 007 and the deploy have no date yet. Date
-- them, skipping any that repeat a round the player already has for that day.
with undated as (
  select s.id, s.user_id, s.round,
    coalesce(r.prompt_date, p.prompt_date, ((r.created_at at time zone 'utc') - interval '5 hours')::date) as day,
    row_number() over (
      partition by s.user_id, s.round,
        coalesce(r.prompt_date, p.prompt_date, ((r.created_at at time zone 'utc') - interval '5 hours')::date)
      order by s.submitted_at, s.id
    ) as rank
  from submissions s
  join rooms r on r.id = s.room_id
  left join prompts p on p.id = r.prompt_id
  where s.prompt_date is null
)
update submissions s
set prompt_date = u.day
from undated u
where u.id = s.id and u.rank = 1
  and not exists (
    select 1 from submissions o
    where o.user_id = u.user_id and o.round = u.round and o.prompt_date = u.day
  );
delete from submissions where prompt_date is null;

alter table submissions
  alter column prompt_date set not null,
  alter column user_id set not null,
  alter column round set not null,
  drop column room_id;

drop table room_members;
drop table rooms;

commit;
