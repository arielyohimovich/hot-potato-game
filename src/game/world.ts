// The game runs in "world units", not screen pixels, so difficulty doesn't
// depend on the screen. Physics (gravity, jump force, potato size, fall
// distance) is tuned for a world WORLD_HEIGHT units tall. The world's width
// follows the screen's shape, but only within [MIN, MAX]:
// - narrower (portrait phones): the world is scaled to fit the width and
//   anchored to the bottom; the extra space above is just sky.
// - wider (ultrawide monitors): the world is scaled to fit the height and
//   centered; the extra space at the sides is drawn as walls.
export const WORLD_HEIGHT = 720;
export const WORLD_MIN_WIDTH = 405;
export const WORLD_MAX_WIDTH = 1280;

/** Height of the ground strip, in world units. */
export const GROUND_HEIGHT = 40;

/** Physics runs at a fixed 60 steps per second, whatever the display's refresh rate. */
export const STEP_MS = 1000 / 60;

export interface Viewport {
  /** World size in world units. */
  width: number;
  height: number;
  /** Screen (CSS) pixels per world unit. */
  scale: number;
  /** Position of the world's top-left corner on screen, in CSS pixels. */
  offsetX: number;
  offsetY: number;
  /** Screen size in CSS pixels. */
  screenWidth: number;
  screenHeight: number;
}

export function computeViewport(screenWidth: number, screenHeight: number): Viewport {
  const safeW = Math.max(1, screenWidth);
  const safeH = Math.max(1, screenHeight);
  const width = Math.min(
    WORLD_MAX_WIDTH,
    Math.max(WORLD_MIN_WIDTH, (WORLD_HEIGHT * safeW) / safeH)
  );
  const height = WORLD_HEIGHT;
  const scale = Math.min(safeW / width, safeH / height);
  return {
    width,
    height,
    scale,
    offsetX: (safeW - width * scale) / 2,
    offsetY: safeH - height * scale, // bottom-anchored
    screenWidth: safeW,
    screenHeight: safeH,
  };
}

/** Converts a point in CSS pixels (relative to the canvas) to world units. */
export function screenToWorld(view: Viewport, x: number, y: number): { x: number; y: number } {
  return {
    x: (x - view.offsetX) / view.scale,
    y: (y - view.offsetY) / view.scale,
  };
}
