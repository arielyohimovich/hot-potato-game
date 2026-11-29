import { useEffect, useState } from "react";

/**
 * After this long, a pending request is probably waiting for the free API
 * host to wake up from sleep (a cold start can take up to about a minute).
 */
export const SLOW_REQUEST_MS = 4000;

/** True once `active` has stayed true for `delayMs`; resets when it turns false. */
export function useIsSlow(active: boolean, delayMs = SLOW_REQUEST_MS): boolean {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!active) return;
    const timeout = setTimeout(() => setSlow(true), delayMs);
    return () => {
      clearTimeout(timeout);
      setSlow(false);
    };
  }, [active, delayMs]);

  return active && slow;
}
