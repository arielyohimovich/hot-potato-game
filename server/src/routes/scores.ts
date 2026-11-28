import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { pool } from "../db.js";
import {
  INSERT_SCORE,
  SELECT_LEADERBOARD,
  SELECT_PLAYER_STANDING,
} from "../queries.js";
import { validateScoreInput } from "../validation.js";

export const LEADERBOARD_SIZE = 12;

export const scoresRouter = Router();

// At most 5 score submissions per IP per minute. Fine for real play (a round
// lasts longer than 12 seconds) and stops scripts from flooding the table.
const submitLimiter = rateLimit({
  windowMs: 60_000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many submissions. Wait a minute and try again." },
});

// Reads are cheap but still limited so one client can't hammer the database.
const readLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests. Wait a minute and try again." },
});

interface IdRow {
  id: string;
}
interface StandingRow {
  id: string;
  jumps: number;
  rank: number;
}
interface LeaderboardRow {
  id: string;
  name: string;
  jumps: number;
  rank: number;
}

// POST /api/scores  { name, email, jumps }
// Saves the game, then returns the player's standing (their best game, which
// may be an earlier one). The email is never echoed back.
scoresRouter.post("/scores", submitLimiter, async (req, res) => {
  const result = validateScoreInput(req.body);
  if (!result.ok) {
    res.status(400).json({ error: "Invalid submission.", errors: result.errors });
    return;
  }
  const { name, email, jumps } = result.value;

  const inserted = await pool.query<IdRow>(INSERT_SCORE, [name, email, jumps]);
  const gameId = inserted.rows[0].id;

  const standing = await pool.query<StandingRow>(SELECT_PLAYER_STANDING, [email]);
  const best = standing.rows[0];

  res.status(201).json({
    id: gameId,
    jumps,
    best: { id: best.id, jumps: best.jumps, rank: best.rank },
    isPersonalBest: best.id === gameId,
  });
});

// GET /api/leaderboard
// Top players, one entry each (their best game). Names only, never emails.
scoresRouter.get("/leaderboard", readLimiter, async (_req, res) => {
  const { rows } = await pool.query<LeaderboardRow>(SELECT_LEADERBOARD, [LEADERBOARD_SIZE]);
  res.json({ entries: rows });
});
