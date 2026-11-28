// Server-side validation: the source of truth. The browser has its own copy
// (src/shared/validation.ts) for instant feedback, but anyone can skip the
// browser and call the API directly, so every rule is enforced here again.
// Keep the two files' rules in sync. The database CHECK constraints in
// db/schema.sql are the last line of defense.

export const NAME_MAX_LENGTH = 20;
export const EMAIL_MAX_LENGTH = 254;
export const JUMPS_MAX = 10_000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ScoreInput {
  name: string;
  email: string;
  jumps: number;
}

export type FieldErrors = Partial<Record<keyof ScoreInput, string>>;

export type ValidationResult =
  | { ok: true; value: ScoreInput }
  | { ok: false; errors: FieldErrors };

// Counts characters the way Postgres char_length() does (Unicode code points),
// so a 20-letter Hebrew or emoji name isn't wrongly rejected.
function charLength(text: string): number {
  return Array.from(text).length;
}

export function validateScoreInput(body: unknown): ValidationResult {
  const input = (typeof body === "object" && body !== null ? body : {}) as Record<
    string,
    unknown
  >;
  const errors: FieldErrors = {};

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) {
    errors.name = "Name is required.";
  } else if (charLength(name) > NAME_MAX_LENGTH) {
    errors.name = `Name must be at most ${NAME_MAX_LENGTH} characters.`;
  }

  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!email) {
    errors.email = "Email is required.";
  } else if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  // "Simple bounds" score check: a whole number in a plausible range.
  // This cannot prove the player really jumped that many times (the game runs
  // in the browser); recording games on the server is a planned follow-up.
  const jumps = input.jumps;
  if (typeof jumps !== "number" || !Number.isInteger(jumps) || jumps < 0 || jumps > JUMPS_MAX) {
    errors.jumps = `Score must be a whole number from 0 to ${JUMPS_MAX}.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, email, jumps: jumps as number } };
}
