-- Enforce one room per group per game day to prevent duplicate daily games.
-- A user starting a dive twice (or a concurrent request) previously created
-- multiple rooms for the same group + prompt_date. App-layer idempotency in
-- /api/room is the primary guard; this unique constraint is the backstop that
-- makes a concurrent creation race impossible.

ALTER TABLE rooms
  ADD CONSTRAINT rooms_group_prompt_date_unique UNIQUE (group_id, prompt_date);
