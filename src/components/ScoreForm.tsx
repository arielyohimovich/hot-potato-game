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
  CARD_PADDING,
  cardStyle,
  cardTitleStyle,
  ERROR_RED,
  fieldErrorStyle,
  inputStyle,
  linkButtonStyle,
  secondaryButtonStyle,
  TOUCH_TARGET,
} from "./ui";

interface ScoreFormProps {
  jumps: number;
  // Name and email live in GameCanvas, so they survive a trip to the
  // leaderboard and back ("Save my score"). Cleared by startRound().
  name: string;
  email: string;
  onNameChange: (name: string) => void;
  onEmailChange: (email: string) => void;
  onSubmitted: (result: SubmitScoreResult) => void;
  /** Go to the leaderboard without saving or validating. */
  onSkip: () => void;
}

// Small trophy outline for the skip button (decorative; the button has an aria-label).
function TrophyIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
      <path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" />
    </svg>
  );
}

export default function ScoreForm({
  jumps,
  name,
  email,
  onNameChange,
  onEmailChange,
  onSubmitted,
  onSkip,
}: ScoreFormProps) {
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
      {/* Pinned to the card's top-left corner, inside its padding, so it never
          pushes the centered title. Icon-only on narrow screens (index.css). */}
      <button
        type="button"
        className="secondary-button"
        onClick={onSkip}
        disabled={isSubmitting}
        aria-label="View leaderboard without saving"
        title="View leaderboard without saving"
        style={{
          ...secondaryButtonStyle,
          position: "absolute",
          top: CARD_PADDING,
          left: "10px",
          cursor: isSubmitting ? "not-allowed" : "pointer",
        }}
      >
        <TrophyIcon />
        <span className="skip-label">Leaderboard</span>
      </button>
      {/* As tall as the skip button, so the text below always clears it. */}
      <h2
        style={{
          ...cardTitleStyle,
          minHeight: TOUCH_TARGET,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        Game over!
      </h2>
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
            onChange={(e) => onNameChange(e.target.value)}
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
            onChange={(e) => onEmailChange(e.target.value)}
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
