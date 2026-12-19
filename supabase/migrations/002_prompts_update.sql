-- id is now "YYYY-MM-DD:p1" format, so widen the column
-- also add krillion_prompt_id and popularity_as_of
alter table prompts add column if not exists krillion_prompt_id text;
alter table prompts add column if not exists popularity_as_of timestamptz;

-- rooms.prompt_id references this — make sure existing rooms still work
-- (no data yet so this is safe)
