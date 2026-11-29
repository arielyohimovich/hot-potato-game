// Loads server/.env into process.env (Node's built-in loader, no dotenv needed).
// Import this module first so every other module sees the variables.
// On a host like Render there is no .env file; variables come from the
// dashboard instead, so a missing file is not an error.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on the real environment.
}

export const DATABASE_URL = process.env.DATABASE_URL ?? "";
export const PORT = Number(process.env.PORT) || 3001;
export const CORS_ORIGINS = (process.env.CORS_ORIGIN ?? "")
  .split(",")
  // Browsers send origins without a trailing slash; tolerate one pasted by mistake.
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
export const TRUST_PROXY = process.env.TRUST_PROXY === "1";

if (!DATABASE_URL) {
  console.error(
    "DATABASE_URL is not set. Copy server/.env.example to server/.env and add your connection string."
  );
  process.exit(1);
}
