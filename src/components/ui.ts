import type { CSSProperties } from "react";

// Shared inline styles for the cream/orange overlay cards.

export const ORANGE = "#FF7043";
export const DEEP_ORANGE = "#FF5722";
export const ERROR_RED = "#B71C1C";

export const cardStyle: CSSProperties = {
  position: "absolute",
  top: 50,
  left: "50%",
  transform: "translateX(-50%)",
  boxSizing: "border-box",
  width: "min(460px, calc(100vw - 32px))",
  maxHeight: "calc(100vh - 80px)",
  overflowY: "auto",
  backgroundColor: "rgba(255, 224, 178, 0.95)",
  padding: "30px",
  borderRadius: "20px",
  boxShadow: "0 0 20px rgba(0,0,0,0.5)",
  textAlign: "center",
  fontFamily: "Arial, sans-serif",
  color: "#3E2723",
};

export const inputStyle: CSSProperties = {
  padding: "10px",
  borderRadius: "10px",
  border: `2px solid ${ORANGE}`,
  fontSize: "18px",
  textAlign: "center",
  width: "100%",
  boxSizing: "border-box",
};

export function buttonStyle(disabled = false, color = ORANGE): CSSProperties {
  return {
    padding: "10px 25px",
    fontSize: "20px",
    borderRadius: "10px",
    border: "none",
    backgroundColor: color,
    color: "white",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
    boxShadow: "2px 2px 5px rgba(0,0,0,0.3)",
  };
}

export const linkButtonStyle: CSSProperties = {
  background: "none",
  border: "none",
  color: "#5D4037",
  textDecoration: "underline",
  fontSize: "16px",
  cursor: "pointer",
  padding: "4px",
};

export const fieldErrorStyle: CSSProperties = {
  color: ERROR_RED,
  fontSize: "14px",
  marginTop: "4px",
  textAlign: "left",
};
