import { useCallback, useEffect, useState, type CSSProperties } from "react";
import {
  fetchLeaderboard,
  type LeaderboardEntry,
  type SubmitScoreResult,
} from "../api/leaderboard";
import { buttonStyle, cardStyle, DEEP_ORANGE, ERROR_RED, ORANGE } from "./ui";

interface LeaderboardProps {
  /** The player's submission, or null if they skipped saving. */
  player: SubmitScoreResult | null;
  /** This round's score (shown even if it wasn't saved). */
  jumps: number;
  onPlayAgain: () => void;
}

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; entries: LeaderboardEntry[] };

const headerCell: CSSProperties = {
  borderBottom: `2px solid ${ORANGE}`,
  padding: "10px 8px",
};
const cell: CSSProperties = { padding: "8px" };

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

// Ranks 1-3 show a medal; the rank number stays available to screen readers.
function RankCell({ rank }: { rank: number }) {
  const medal = MEDALS[rank];
  if (!medal) return <td style={cell}>{rank}</td>;
  return (
    <td style={{ ...cell, fontSize: "22px", lineHeight: 1 }}>
      <span role="img" aria-label={`Rank ${rank}`}>
        {medal}
      </span>
    </td>
  );
}

export default function Leaderboard({ player, jumps, onPlayAgain }: LeaderboardProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  // Bumping this re-runs the fetch effect (used by Retry).
  const [attempt, setAttempt] = useState(0);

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
      <h2 style={{ margin: "0 0 6px" }}>Global Leaderboard</h2>
      <p style={{ margin: "0 0 15px" }}>
        This round: <strong>{jumps}</strong> {jumps === 1 ? "jump" : "jumps"}
        {player?.isPersonalBest && jumps > 0 && " · New personal best!"}
      </p>

      {state.status === "loading" && (
        <p role="status" style={{ padding: "30px 0" }}>
          Loading leaderboard…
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
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "center" }}>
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
                  <td style={{ ...cell, wordBreak: "break-word" }}>
                    {entry.name}
                    {isPlayer && " (you)"}
                  </td>
                  <td style={cell}>{entry.jumps}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {state.status === "ready" && player && !playerInTable && (
        <p style={{ marginTop: "15px", fontSize: "17px" }}>
          Your best: rank <strong>#{player.best.rank}</strong> with{" "}
          <strong>{player.best.jumps}</strong> {player.best.jumps === 1 ? "jump" : "jumps"}.
        </p>
      )}

      {!player && state.status === "ready" && (
        <p style={{ marginTop: "15px", fontSize: "14px", color: "#5D4037" }}>
          This round's score wasn't saved.
        </p>
      )}

      <button
        type="button"
        onClick={onPlayAgain}
        style={{ ...buttonStyle(false, DEEP_ORANGE), marginTop: "20px", letterSpacing: "1px" }}
      >
        PLAY AGAIN
      </button>
    </div>
  );
}
