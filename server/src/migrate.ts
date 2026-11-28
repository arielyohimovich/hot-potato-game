// Applies db/schema.sql to the database in DATABASE_URL.
// Usage: npm run db:migrate (from the repo root or from server/).
// The schema uses IF NOT EXISTS, so running it again changes nothing.
import "./env.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "./db.js";

// Works both from src/ (tsx) and dist/ (compiled): each is one level below server/.
const schemaPath = path.resolve(import.meta.dirname, "../db/schema.sql");

try {
  const sql = await readFile(schemaPath, "utf8");
  // A query with no parameters may contain several statements, so the whole
  // file (BEGIN ... COMMIT) runs in one round trip.
  await pool.query(sql);
  console.log(`Applied ${path.relative(process.cwd(), schemaPath)}`);
} catch (err) {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
