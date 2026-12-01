import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { useIsSlow } from "./useIsSlow";
import {
  fetchLeaderboard,
  type LeaderboardEntry,
  type SubmitScoreResult,
} from "../api/leaderboard";
import {
  buttonStyle,
  cardStyle,
  cardTitleStyle,
  DEEP_ORANGE,
  ERROR_RED,
  linkButtonStyle,
  ORANGE,
  stickyCardFooterStyle,
} from "./ui";

interface LeaderboardProps {
  /** The player's submission, or null if they skipped saving. */
  player: SubmitScoreResult | null;
  /** This round's score (shown even if it wasn't saved). */
  jumps: number;
  onPlayAgain: () => void;
  /** Back to the form with this round's score (shown only when not saved). */
  onSaveScore: () => void;
}

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; entries: LeaderboardEntry[] };

// table-layout: fixed gives Rank and Jumps fixed widths and leaves the rest to
// the name column, so a long name can never push the table wider than the card.
const tableStyle: CSSProperties = {
  width: "100%",
  tableLayout: "fixed",
  borderCollapse: "collapse",
  textAlign: "center",
  fontSize: "clamp(15px, 0.6vw + 13px, 18px)",
};
const headerCell: CSSProperties = {
  borderBottom: `2px solid ${ORANGE}`,
  padding: "10px 4px",
};
const cell: CSSProperties = { padding: "8px 4px", verticalAlign: "middle" };

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

// Ranks 1-3 show a medal; the rank number stays available to screen readers.
function RankCell({ rank }: { rank: number }) {
  const medal = MEDALS[rank];
  if (!medal) return <td style={cell}>{rank}</td>;
  return (
    <td style={{ ...cell, fontSize: "clamp(20px, 1.2vw + 16px, 28px)", lineHeight: 1 }}>
      <span role="img" aria-label={`Rank ${rank}`}>
        {medal}
      </span>
    </td>
  );
}

// The name shortens with "…" when it doesn't fit; "(you)" stays visible.
// The full name is still available on hover (title).
function NameCell({ name, isPlayer }: { name: string; isPlayer: boolean }) {
  return (
    <td style={cell}>
      <div style={{ display: "flex", justifyContent: "center", gap: "4px", minWidth: 0 }}>
        {/* dir="auto": right-to-left names (Hebrew, Arabic) are cut at their
            end (the left side) instead of losing their first letters. */}
        <span className="leaderboard-name" dir="auto" title={name} style={{ minWidth: 0 }}>
          {name}
        </span>
        {isPlayer && <span style={{ flexShrink: 0 }}>(you)</span>}
      </div>
    </td>
  );
}

export default function Leaderboard({
  player,
  jumps,
  onPlayAgain,
  onSaveScore,
}: LeaderboardProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  // Bumping this re-runs the fetch effect (used by Retry).
  const [attempt, setAttempt] = useState(0);
  // The free API host sleeps when idle; say so if the first load is slow.
  const isSlow = useIsSlow(state.status === "loading");

  useEffect(() => {
    let cancelled = false;
    fetchLeaderboard()
      .then((entries) => {
        if (!cancelled) setState({ status: "ready", entries });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  const playerBestId = player?.best.id;
  const playerInTable =
    state.status === "ready" && state.entries.some((entry) => entry.id === playerBestId);

  return (
    <div style={cardStyle}>
      <h2 style={cardTitleStyle}>Global Leaderboard</h2>
      <p style={{ margin: "0 0 15px" }}>
        This round: <strong>{jumps}</strong> {jumps === 1 ? "jump" : "jumps"}
        {player?.isPersonalBest && jumps > 0 && " · New personal best!"}
        {!player && " (not saved)"}
      </p>

      {state.status === "loading" && (
        <p role="status" style={{ padding: "30px 0" }}>
          {isSlow
            ? "Waking up the server… This can take up to a minute the first time."
            : "Loading leaderboard…"}
        </p>
      )}

      {state.status === "error" && (
        <div role="alert" style={{ padding: "20px 0" }}>
          <p style={{ color: ERROR_RED, margin: "0 0 12px" }}>Couldn't load leaderboard.</p>
          <button type="button" onClick={retry} style={buttonStyle()}>
            Retry
          </button>
        </div>
      )}

      {state.status === "ready" && state.entries.length === 0 && (
        <p style={{ padding: "20px 0" }}>No scores yet. Be the first!</p>
      )}

      {state.status === "ready" && state.entries.length > 0 && (
        <table style={tableStyle}>
          <colgroup>
            <col style={{ width: "3.4em" }} />
            <col />
            <col style={{ width: "4.6em" }} />
          </colgroup>
          <thead>
            <tr>
              <th style={headerCell}>Rank</th>
              <th style={headerCell}>Player Name</th>
              <th style={headerCell}>Jumps</th>
            </tr>
          </thead>
          <tbody>
            {state.entries.map((entry) => {
              const isPlayer = entry.id === playerBestId;
              const rowStyle: CSSProperties = isPlayer
                ? { backgroundColor: ORANGE, color: "white", fontWeight: "bold" }
                : {};
              return (
                <tr key={entry.id} style={rowStyle} aria-current={isPlayer ? "true" : undefined}>
                  <RankCell rank={entry.rank} />
                  <NameCell name={entry.name} isPlayer={isPlayer} />
                  <td style={cell}>{entry.jumps}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {state.status === "ready" && player && !playerInTable && (
        <p style={{ marginTop: "15px" }}>
          Your best: rank <strong>#{player.best.rank}</strong> with{" "}
          <strong>{player.best.jumps}</strong> {player.best.jumps === 1 ? "jump" : "jumps"}.
        </p>
      )}

      <div style={stickyCardFooterStyle}>
        {!player && (
          <button
            type="button"
            onClick={onSaveScore}
            style={{ ...linkButtonStyle, display: "block", margin: "0 auto 8px" }}
          >
            Save my score
          </button>
        )}
        <button
          type="button"
          onClick={onPlayAgain}
          style={{ ...buttonStyle(false, DEEP_ORANGE), letterSpacing: "1px" }}
        >
          PLAY AGAIN
        </button>
      </div>
    </div>
  );
}
