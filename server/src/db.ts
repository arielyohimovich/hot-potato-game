import pg from "pg";
import { DATABASE_URL } from "./env.js";

// A Pool keeps a few open connections and lends one out per query, instead of
// opening a new connection (slow, especially over TLS to Neon) for every request.
// SSL settings come from the connection string: Neon URLs end with
// ?sslmode=require, while a local Postgres URL usually has no sslmode.
export const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  max: 5,
  // Neon's free tier suspends the database when idle; waking it up can take a
  // few seconds, so allow up to 10s to connect before failing the request.
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 30_000,
});

// Neon (and any server) may close idle connections. Without this listener, an
// error on an idle pooled connection would crash the whole Node process.
pool.on("error", (err) => {
  console.error("Postgres pool error (idle connection):", err.message);
});
