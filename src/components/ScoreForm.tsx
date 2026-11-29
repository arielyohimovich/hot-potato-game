import { useRef, useState, type FormEvent } from "react";
import { useIsSlow } from "./useIsSlow";
import { ApiError, submitScore, type SubmitScoreResult } from "../api/leaderboard";
import {
  NAME_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  validateScoreForm,
  type ScoreFormErrors,
} from "../shared/validation";
import {
  buttonStyle,
  cardStyle,
  cardTitleStyle,
  ERROR_RED,
  fieldErrorStyle,
  inputStyle,
  linkButtonStyle,
} from "./ui";

interface ScoreFormProps {
  jumps: number;
  onSubmitted: (result: SubmitScoreResult) => void;
  /** Go to the leaderboard without saving (e.g. when the server is down). */
  onSkip: () => void;
}

export default function ScoreForm({ jumps, onSubmitted, onSkip }: ScoreFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ScoreFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // State updates are async, so a fast double click could slip past
  // `isSubmitting`. A ref blocks the second click immediately.
  const inFlight = useRef(false);
  // The free API host sleeps when idle; explain a slow first save.
  const isSlow = useIsSlow(isSubmitting);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (inFlight.current) return;

    const errors = validateScoreForm(name, email);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    inFlight.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const result = await submitScore({ name: name.trim(), email: email.trim(), jumps });
      onSubmitted(result);
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors);
        setSubmitError(err.message);
      } else {
        setSubmitError("Something went wrong. Please try again.");
      }
      // Allow a retry after a failure.
      inFlight.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div style={cardStyle}>
      <h2 style={cardTitleStyle}>Game over!</h2>
      <p style={{ margin: "0 0 20px" }}>
        You jumped <strong>{jumps}</strong> {jumps === 1 ? "time" : "times"}. Save your score to
        the global leaderboard.
      </p>

      <form
        onSubmit={handleSubmit}
        noValidate
        style={{ display: "flex", flexDirection: "column", gap: "15px" }}
      >
        <div>
          <input
            name="name"
            placeholder="Full Name"
            aria-label="Full name"
            autoComplete="name"
            maxLength={NAME_MAX_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "name-error" : undefined}
            style={inputStyle}
          />
          {fieldErrors.name && (
            <div id="name-error" style={fieldErrorStyle}>
              {fieldErrors.name}
            </div>
          )}
        </div>

        <div>
          <input
            name="email"
            type="email"
            placeholder="Email"
            aria-label="Email"
            autoComplete="email"
            maxLength={EMAIL_MAX_LENGTH}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "email-error" : undefined}
            style={inputStyle}
          />
          {fieldErrors.email && (
            <div id="email-error" style={fieldErrorStyle}>
              {fieldErrors.email}
            </div>
          )}
          <div style={{ fontSize: "13px", marginTop: "6px", color: "#5D4037" }}>
            Only your name is shown on the leaderboard. Your email stays private.
          </div>
        </div>

        {fieldErrors.jumps && <div style={{ color: ERROR_RED }}>{fieldErrors.jumps}</div>}

        <button type="submit" disabled={isSubmitting} style={buttonStyle(isSubmitting)}>
          {isSubmitting ? (isSlow ? "Waking up the server…" : "Saving…") : "Submit"}
        </button>
        {isSlow && (
          <div role="status" style={{ fontSize: "13px", color: "#5D4037" }}>
            The server was asleep. This can take up to a minute the first time.
          </div>
        )}
      </form>

      {submitError && (
        <div role="alert" style={{ marginTop: "15px" }}>
          <div style={{ color: ERROR_RED, marginBottom: "6px" }}>
            Couldn't save your score: {submitError}
          </div>
          <button type="button" onClick={onSkip} style={linkButtonStyle}>
            Skip to leaderboard
          </button>
        </div>
      )}
    </div>
  );
}
