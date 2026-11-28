-- Hot Potato leaderboard schema.
-- Run with `npm run db:migrate`. Safe to run more than once (IF NOT EXISTS).

BEGIN;

-- One row per finished game that the player submitted (full history).
-- The leaderboard shows only each player's best row (see server/src/queries.ts).
CREATE TABLE IF NOT EXISTS scores (
  -- BIGINT identity: Postgres generates 1, 2, 3, ... for us.
  -- "GENERATED ALWAYS" means clients cannot insert their own id by accident.
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  -- VARCHAR(20) caps the length; the CHECK also rejects empty names and
  -- leading/trailing spaces (the server trims before inserting).
  name        VARCHAR(20)  NOT NULL
              CHECK (char_length(name) >= 1 AND name = btrim(name)),

  -- 254 is the practical maximum length of an email address.
  -- Emails are stored lowercased so 'Ann@X.com' and 'ann@x.com' count as the
  -- same player; the CHECK enforces that the server actually did it.
  -- Never sent to the browser.
  email       VARCHAR(254) NOT NULL
              CHECK (email = lower(email) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),

  -- Number of jumps in that game. The upper bound is a sanity limit.
  jumps       INTEGER      NOT NULL
              CHECK (jumps >= 0 AND jumps <= 10000),

  -- TIMESTAMPTZ stores an absolute moment in time (UTC internally).
  -- Used to break ties: the earlier submission ranks higher.
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Index for "each player's best score".
-- Its column order matches the ORDER BY used with DISTINCT ON (email):
-- rows are grouped by email, and inside each group the best game comes first.
-- Postgres can then walk the index and take the first row of every group
-- instead of sorting the whole table.
CREATE INDEX IF NOT EXISTS scores_best_per_player_idx
  ON scores (email, jumps DESC, created_at ASC, id ASC);

COMMIT;
