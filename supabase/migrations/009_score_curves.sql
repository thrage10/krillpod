-- Daily snapshot of Krillion's score distribution, so past games can show the
-- bell curve. Krillion's /api/today/complete only answers for the current day, so
-- we capture the day's near-final distribution before the 05:00 UTC reset and keep
-- it here. Only the distribution is stored; a pod's points on the curve are placed
-- from their final dives at view time (the pod can keep changing through the day).
create table if not exists score_curves (
  prompt_date date primary key,
  dist        jsonb not null,
  updated_at  timestamptz not null default now()
);

grant select on score_curves to anon, authenticated, service_role;
grant insert, update on score_curves to service_role;
