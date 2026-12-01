import type { CSSProperties } from "react";

// Shared inline styles for the cream/orange overlay cards.
// Sizes use clamp() so they scale between a 320px phone and a large desktop.

export const ORANGE = "#FF7043";
export const DEEP_ORANGE = "#FF5722";
export const ERROR_RED = "#B71C1C";

// Safe areas (notches, home indicator). 0px on devices without them.
export const SAFE_TOP = "env(safe-area-inset-top, 0px)";
export const SAFE_RIGHT = "env(safe-area-inset-right, 0px)";
export const SAFE_BOTTOM = "env(safe-area-inset-bottom, 0px)";
export const SAFE_LEFT = "env(safe-area-inset-left, 0px)";

/** Minimum height for anything tappable (Apple/WCAG touch target guidance). */
export const TOUCH_TARGET = "44px";

export const CARD_PADDING = "clamp(16px, 5vw, 30px)";
const CARD_BACKGROUND = "rgba(255, 224, 178, 0.95)";
const CARD_TOP = `calc(${SAFE_TOP} + clamp(12px, 5vh, 50px))`;
const CARD_BOTTOM_GAP = `calc(${SAFE_BOTTOM} + 12px)`;

export const cardStyle: CSSProperties = {
  position: "absolute",
  top: CARD_TOP,
  // Center within the safe area (landscape notches are on one side only).
  left: `calc(50% + (${SAFE_LEFT} - ${SAFE_RIGHT}) / 2)`,
  transform: "translateX(-50%)",
  boxSizing: "border-box",
  width: `min(460px, calc(100% - 32px - ${SAFE_LEFT} - ${SAFE_RIGHT}))`,
  // Short screens (landscape phones): the card scrolls instead of overflowing.
  maxHeight: `calc(100% - ${CARD_TOP} - ${CARD_BOTTOM_GAP})`,
  overflowY: "auto",
  overscrollBehavior: "contain",
  touchAction: "manipulation",
  backgroundColor: CARD_BACKGROUND,
  padding: CARD_PADDING,
  borderRadius: "clamp(14px, 3vw, 20px)",
  boxShadow: "0 0 20px rgba(0,0,0,0.5)",
  textAlign: "center",
  fontFamily: "Arial, sans-serif",
  fontSize: "clamp(15px, 1vw + 12px, 18px)",
  color: "#3E2723",
};

// Footer that stays pinned to the bottom of a card while its content scrolls,
// so the main action (PLAY AGAIN) is always reachable on short screens.
// Negative margins stretch it across the card's padding to the card's edges.
export const stickyCardFooterStyle: CSSProperties = {
  position: "sticky",
  // Sticky offsets are measured from inside the card's padding; pull it down
  // by the padding so it sits flush with the card's bottom edge.
  bottom: `calc(-1 * ${CARD_PADDING})`,
  margin: `16px calc(-1 * ${CARD_PADDING}) calc(-1 * ${CARD_PADDING})`,
  padding: `12px ${CARD_PADDING} ${CARD_PADDING}`,
  backgroundColor: "rgb(255, 224, 178)",
  boxShadow: "0 -8px 8px -8px rgba(0,0,0,0.3)",
};

export const cardTitleStyle: CSSProperties = {
  margin: "0 0 6px",
  fontSize: "clamp(22px, 2vw + 16px, 30px)",
};

export const inputStyle: CSSProperties = {
  // 16px or more stops iOS Safari from zooming in when the input is focused.
  fontSize: "18px",
  minHeight: TOUCH_TARGET,
  padding: "10px",
  borderRadius: "10px",
  border: `2px solid ${ORANGE}`,
  textAlign: "center",
  width: "100%",
  boxSizing: "border-box",
};

export function buttonStyle(disabled = false, color = ORANGE): CSSProperties {
  return {
    minHeight: TOUCH_TARGET,
    padding: "10px 25px",
    fontSize: "clamp(18px, 1vw + 14px, 20px)",
    borderRadius: "10px",
    border: "none",
    backgroundColor: color,
    color: "white",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
    boxShadow: "2px 2px 5px rgba(0,0,0,0.3)",
    touchAction: "manipulation",
  };
}

export const linkButtonStyle: CSSProperties = {
  minHeight: TOUCH_TARGET,
  minWidth: TOUCH_TARGET,
  background: "none",
  border: "none",
  color: "#5D4037",
  textDecoration: "underline",
  fontSize: "16px",
  cursor: "pointer",
  padding: "4px 12px",
  touchAction: "manipulation",
};

/**
 * Small solid button for the Game over card's top-left corner. Same orange and
 * font as the main buttons, but smaller, so Submit stays the main action.
 */
export const cornerButtonStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: TOUCH_TARGET,
  minWidth: TOUCH_TARGET,
  boxSizing: "border-box",
  padding: "0 10px",
  border: "none",
  borderRadius: "10px",
  backgroundColor: ORANGE,
  color: "white",
  fontFamily: "Arial, sans-serif",
  fontSize: "14px",
  letterSpacing: "1px",
  textTransform: "uppercase",
  whiteSpace: "nowrap",
  boxShadow: "1px 1px 3px rgba(0,0,0,0.3)",
  touchAction: "manipulation",
};

export const fieldErrorStyle: CSSProperties = {
  color: ERROR_RED,
  fontSize: "14px",
  marginTop: "4px",
  textAlign: "left",
};
