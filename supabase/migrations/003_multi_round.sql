-- Rooms: store all prompt IDs for the day, track current round
alter table rooms add column if not exists prompt_date date;
alter table rooms add column if not exists prompt_ids text[] default '{}';
alter table rooms add column if not exists current_round smallint default 1;

-- Submissions: allow one per user per round
alter table submissions drop constraint if exists submissions_room_id_user_id_key;
alter table submissions add column if not exists round smallint default 1;
alter table submissions add constraint submissions_room_id_user_id_round_key
  unique (room_id, user_id, round);
