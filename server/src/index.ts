import { CORS_ORIGINS, PORT, TRUST_PROXY } from "./env.js";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { pool } from "./db.js";
import { SELECT_ONE } from "./queries.js";
import { scoresRouter } from "./routes/scores.js";

const app = express();

if (TRUST_PROXY) app.set("trust proxy", 1);

// In development the browser calls Vite, which proxies /api here, so requests
// are same-origin and CORS isn't involved. In production the frontend lives on
// another domain, which must be listed in CORS_ORIGIN.
if (CORS_ORIGINS.length > 0) {
  app.use("/api", cors({ origin: CORS_ORIGINS }));
}

// Score submissions are tiny; reject anything large.
app.use(express.json({ limit: "2kb" }));

app.get("/api/health", async (_req, res) => {
  await pool.query(SELECT_ONE);
  res.json({ ok: true });
});

app.use("/api", scoresRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found." });
});

// Express 5 forwards errors thrown in async handlers here automatically.
const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  void _next;
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Request body must be valid JSON." });
    return;
  }
  if (err?.type === "entity.too.large") {
    res.status(413).json({ error: "Request body is too large." });
    return;
  }
  console.error(err);
  // Don't leak database details to the client.
  res.status(500).json({ error: "Something went wrong on the server." });
};
app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});

// Close the HTTP server and the database pool cleanly on Ctrl+C or when the
// host stops the process.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      void pool.end().then(() => process.exit(0));
    });
  });
}
