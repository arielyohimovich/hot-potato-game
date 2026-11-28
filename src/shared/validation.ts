// Client-side validation, for instant feedback only. The server re-checks
// everything (server/src/validation.ts); keep the two files' rules in sync.

export const NAME_MAX_LENGTH = 20;
export const EMAIL_MAX_LENGTH = 254;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ScoreFormErrors {
  name?: string;
  email?: string;
  jumps?: string;
}

// Counts Unicode code points, matching the server and Postgres char_length().
export function charLength(text: string): number {
  return Array.from(text).length;
}

export function validateScoreForm(name: string, email: string): ScoreFormErrors {
  const errors: ScoreFormErrors = {};

  const trimmedName = name.trim();
  if (!trimmedName) {
    errors.name = "Name is required.";
  } else if (charLength(trimmedName) > NAME_MAX_LENGTH) {
    errors.name = `Name must be at most ${NAME_MAX_LENGTH} characters.`;
  }

  const trimmedEmail = email.trim();
  if (!trimmedEmail) {
    errors.email = "Email is required.";
  } else if (trimmedEmail.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = "Enter a valid email address.";
  }

  return errors;
}
