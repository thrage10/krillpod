-- Enforce case-insensitive uniqueness on user nicknames and group names.
-- Using expression indexes so "GoBills" and "gobills" are treated as the same.

-- Remove duplicate users (keep the oldest by created_at) before adding constraint.
-- If no created_at column exists this is a no-op.
DELETE FROM users
WHERE id NOT IN (
  SELECT DISTINCT ON (lower(nickname)) id
  FROM users
  ORDER BY lower(nickname), created_at ASC NULLS LAST
);

-- Remove duplicate groups (keep the oldest).
DELETE FROM groups
WHERE id NOT IN (
  SELECT DISTINCT ON (lower(name)) id
  FROM groups
  ORDER BY lower(name), created_at ASC NULLS LAST
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname_lower ON users (lower(nickname));
CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_name_lower ON groups (lower(name));
