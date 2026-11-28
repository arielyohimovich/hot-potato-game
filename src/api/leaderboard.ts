import type { ScoreFormErrors } from "../shared/validation";

// In development this is empty: requests go to /api on the Vite dev server,
// which proxies them to the Express API (see vite.config.ts).
// In production, set VITE_API_URL to the deployed API's URL.
const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

// The free API host may need up to about a minute to wake from sleep.
const REQUEST_TIMEOUT_MS = 60_000;

export interface LeaderboardEntry {
  id: string;
  rank: number;
  name: string;
  jumps: number;
}

export interface SubmitScoreResult {
  /** Id of the game that was just saved. */
  id: string;
  jumps: number;
  /** The player's best game, which decides their leaderboard position. */
  best: { id: string; jumps: number; rank: number };
  isPersonalBest: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: ScoreFormErrors;

  constructor(message: string, status: number, fieldErrors: ScoreFormErrors = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    // Network failure, server down, or timeout.
    throw new ApiError("Couldn't reach the leaderboard server.", 0);
  }

  const body = (await response.json().catch(() => null)) as
    | (T & { error?: string; errors?: ScoreFormErrors })
    | null;

  if (!response.ok || body === null) {
    throw new ApiError(
      body?.error ?? `The server responded with an error (${response.status}).`,
      response.status,
      body?.errors ?? {}
    );
  }
  return body;
}

export function submitScore(input: {
  name: string;
  email: string;
  jumps: number;
}): Promise<SubmitScoreResult> {
  return request<SubmitScoreResult>("/api/scores", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const body = await request<{ entries: LeaderboardEntry[] }>("/api/leaderboard");
  return body.entries;
}
