-- Private Storage bucket for the full daily answer lists Krillion returns (every
-- answer, alias, tier, score and quip). The update-popularity cron writes one gzipped
-- JSON object per prompt per day here; scoring past games and "did you mean" are then
-- rebuilt locally from these lists instead of Krillion's now-paywalled archive API.
--
-- Private on purpose: these lists are the full answer sheet, so anon/authenticated get
-- no access. Only the service-role crons read and write, and service role bypasses
-- Storage RLS, so no object policies are needed.
insert into storage.buckets (id, name, public)
values ('answer-archive', 'answer-archive', false)
on conflict (id) do nothing;
