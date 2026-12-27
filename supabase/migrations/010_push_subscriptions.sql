-- Devices that asked to be notified when a podmate finishes the day's dive. One row
-- per device. Run this BEFORE deploying the code that uses it.
create table if not exists push_subscriptions (
  endpoint    text primary key,  -- the push service URL for this device
  user_id     uuid not null references users(id) on delete cascade,
  p256dh      text not null,     -- the device's public key, used to encrypt messages
  auth        text not null,     -- the device's shared secret, also for encryption
  -- 'all': every podmate's finished dive. 'higher_scores': only when one tops this player's score.
  notify_when text not null default 'all' check (notify_when in ('all', 'higher_scores')),
  created_at  timestamptz not null default now()
);

create index if not exists push_subscriptions_user_id_idx on push_subscriptions (user_id);

-- Server only: no policies, so the public key can't read or write it.
alter table push_subscriptions enable row level security;
revoke all on push_subscriptions from anon, authenticated;
grant select, insert, update, delete on push_subscriptions to service_role;
