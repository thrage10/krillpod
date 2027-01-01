-- Per-user round timer override. NULL means use the app default (28s); a number
-- overrides the per-round countdown for that user only. Read by the dive page, which
-- is also where the default lives — the timer is client-side, not server-enforced.
-- Run this BEFORE deploying the code that reads the column.
alter table users add column if not exists round_seconds integer
  check (round_seconds is null or (round_seconds > 0 and round_seconds <= 3600));
