-- Users (anonymous, identified by a UUID stored in localStorage)
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  nickname text not null,
  created_at timestamptz default now()
);

-- Friend groups
create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique default upper(substring(gen_random_uuid()::text, 1, 6)),
  owner_id uuid references users(id),
  created_at timestamptz default now()
);

-- Group membership
create table if not exists group_members (
  group_id uuid references groups(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  joined_at timestamptz default now(),
  primary key (group_id, user_id)
);

-- Daily Krillion prompts + answer banks (fetched nightly)
create table if not exists prompts (
  id text primary key,              -- krillion's own prompt id
  prompt_date date not null,
  prompt_text text not null,
  answers jsonb not null,           -- [{ name, score, aliases[] }]
  fetched_at timestamptz default now()
);

-- Game rooms (one per group per game session)
create table if not exists rooms (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references groups(id) on delete cascade,
  prompt_id text references prompts(id),
  mode text not null check (mode in ('sync', 'async')),
  status text not null default 'lobby' check (status in ('lobby', 'active', 'revealed')),
  deadline timestamptz,             -- async mode: when answers are revealed
  host_id uuid references users(id),
  created_at timestamptz default now(),
  started_at timestamptz,
  revealed_at timestamptz
);

-- Who's in a room
create table if not exists room_members (
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'done')),
  joined_at timestamptz default now(),
  primary key (room_id, user_id)
);

-- Answers submitted per room per user
create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  raw_answer text not null,
  matched_answer text,              -- canonical answer name it matched to
  score integer,
  time_ms integer,                  -- how fast they answered
  submitted_at timestamptz default now(),
  unique (room_id, user_id)
);

-- Indexes
create index on group_members(group_id);
create index on room_members(room_id);
create index on submissions(room_id);
create index on prompts(prompt_date);

-- Realtime: enable for rooms and room_members (for sync mode)
alter publication supabase_realtime add table rooms;
alter publication supabase_realtime add table room_members;
alter publication supabase_realtime add table submissions;
