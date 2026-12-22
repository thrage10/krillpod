-- Give prompts.answers a default of an empty JSON array.
--
-- The daily fetch-prompts cron (05:10 UTC, just after Krillion's 05:00 reset) now
-- writes prompt texts only — Krillion's /api/answer-popularity returns 403 that early,
-- so the answer bank is filled in later by the update-popularity cron. Without a default,
-- inserting a prompt row without `answers` violated the NOT NULL constraint.
-- An empty array keeps the column NOT NULL and is already handled by the app
-- (`prompt?.answers ?? []`), and omitting `answers` on upsert never wipes an
-- already-populated bank.

ALTER TABLE prompts ALTER COLUMN answers SET DEFAULT '[]'::jsonb;
