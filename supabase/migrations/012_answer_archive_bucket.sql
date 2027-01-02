-- Private Storage bucket for every answer Krillion accepts to each day's prompts, one
-- gzipped JSON file per prompt. Written by the update-popularity cron, read by
-- /api/answers. Run this BEFORE deploying the code that uses it.
--
-- prompts.answers is no longer written. It stays for the days before this, which only have
-- the few examples per tier that were kept at the time.
--
-- Private because these are the full answer sheet: with no policies, only the service role
-- can read or write them.
insert into storage.buckets (id, name, public)
values ('answer-archive', 'answer-archive', false)
on conflict (id) do nothing;
