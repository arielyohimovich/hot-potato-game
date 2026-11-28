// All SQL used by the API, in one place.
//
// Every value that comes from a user is passed as a parameter ($1, $2, ...),
// never pasted into the SQL string. The `pg` library sends the SQL text and the
// values separately, so Postgres always treats a value as data, never as SQL.
// That is what makes SQL injection impossible here.
//
// About ::int casts: COUNT(*) and ROW_NUMBER() return BIGINT, and `pg` returns
// BIGINT as a JavaScript string (a BIGINT can be bigger than a JS number can
// hold exactly). Ranks are small, so we cast them to INTEGER to get real numbers.
// Row ids stay BIGINT and are sent to the browser as strings.

// ---------------------------------------------------------------------------
// Shared building block: each player's best game, ranked.
//
// Step 1, `best`: DISTINCT ON (email) keeps exactly ONE row per email: the
// first row of each email group in the ORDER BY. Because the ORDER BY sorts
// each player's games by jumps DESC, then created_at ASC, then id ASC, that
// first row is the player's highest score, and if they hit that score several
// times, the earliest one. (The ORDER BY must start with the DISTINCT ON
// column; that's a Postgres rule.) The index scores_best_per_player_idx has
// these same columns in this same order, so Postgres can read the rows
// already sorted instead of sorting the whole table.
//
// Step 2, `ranked`: ROW_NUMBER() is a window function. It numbers the rows
// 1, 2, 3, ... in the order given by its own OVER (ORDER BY ...), without
// collapsing them like GROUP BY would. Ordering by jumps DESC, then
// created_at ASC means more jumps rank higher, and a tie goes to whoever
// reached that score first. id is a final tiebreaker so two rows never share
// a rank (created_at can be identical for rows inserted in one transaction).
//
// The email column is carried through so queries below can filter on it, but
// no query ever SELECTs it into a result sent to the browser.
// ---------------------------------------------------------------------------
const RANKED_BEST_SCORES = `
  WITH best AS (
    SELECT DISTINCT ON (email)
           id, email, name, jumps, created_at
    FROM scores
    ORDER BY email, jumps DESC, created_at ASC, id ASC
  ),
  ranked AS (
    SELECT id, email, name, jumps,
           ROW_NUMBER() OVER (ORDER BY jumps DESC, created_at ASC, id ASC)::int AS rank
    FROM best
  )
`;

// Save one finished game.
// RETURNING sends back columns of the row Postgres just created, so we learn
// the generated id without a second query.
export const INSERT_SCORE = `
  INSERT INTO scores (name, email, jumps)
  VALUES ($1, $2, $3)
  RETURNING id
`;

// The public leaderboard: the top N players, one entry each.
// $1 = how many rows to return. Note that `email` is not selected.
export const SELECT_LEADERBOARD = `
  ${RANKED_BEST_SCORES}
  SELECT id, name, jumps, rank
  FROM ranked
  ORDER BY rank
  LIMIT $1
`;

// One player's standing, using exactly the same rules as the leaderboard.
// It ranks everyone's best score, then keeps only this player's row, so the
// rank matches what the player would see if the table were long enough.
// $1 = the player's (lowercased) email. Returns their best game's id, jumps
// and rank, or no rows if they have never submitted.
export const SELECT_PLAYER_STANDING = `
  ${RANKED_BEST_SCORES}
  SELECT id, jumps, rank
  FROM ranked
  WHERE email = $1
`;

// Cheapest possible round trip, used by the health check.
export const SELECT_ONE = `SELECT 1`;
