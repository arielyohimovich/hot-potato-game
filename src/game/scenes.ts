// Sky / weather scenes. The scene is chosen from the jump count only and is
// purely visual: nothing here touches physics, so the leaderboard stays fair.
//
// To add or reorder scenes, edit SCENES below. Each scene is a set of numbers
// (colors + layer strengths); sky.ts crossfades every value from one scene to
// the next, so a new scene needs no new transition code. Layers that a scene
// doesn't use are simply set to 0.

export type Rgb = [number, number, number];

export interface SceneVisuals {
  /** Sky gradient, top of the screen → horizon. */
  skyTop: Rgb;
  skyBottom: Rgb;
  /** Grass gradient, top edge → bottom of the screen. */
  groundTop: Rgb;
  groundBottom: Rgb;
  /** Cloud fill color (white → storm gray). */
  cloudColor: Rgb;

  // Layer strengths, 0 = absent, 1 = full.
  stars: number;
  moon: number;
  sun: number;
  /** 0 = on the horizon (hidden by the ground), 1 = high in the sky. */
  sunHeight: number;
  /** 0 = small, 1 = big. */
  sunSize: number;
  sunRays: number;
  /** How much of the sky the clouds cover; clouds slide in/out as this changes. */
  clouds: number;
  rain: number;
  rainbow: number;
  haze: number;
  /** > 0.5 enables soft, infrequent lightning (never with reduced motion). */
  lightning: number;

  // Readability helpers for dark scenes.
  /** Light outline around the potato. */
  potatoOutline: number;
  /** 0 = brown dust / gray smoke puffs, 1 = lighter puffs for dark skies. */
  puffLight: number;
}

export interface Scene {
  id: string;
  name: string;
  visuals: SceneVisuals;
  /** Score text style (CSS), chosen to read well on this sky. */
  hud: { color: string; shadow: string };
}

/** Jumps per scene; after the last scene the cycle starts again. */
export const JUMPS_PER_SCENE = 5;

const DARK_HUD = { color: "#1b1b1b", shadow: "0 1px 2px rgba(255,255,255,0.7)" };
const LIGHT_HUD = { color: "#f7f7f7", shadow: "0 1px 3px rgba(0,0,0,0.85)" };

const NONE = {
  stars: 0,
  moon: 0,
  sun: 0,
  sunHeight: 0,
  sunSize: 0.5,
  sunRays: 0,
  clouds: 0,
  rain: 0,
  rainbow: 0,
  haze: 0,
  lightning: 0,
  potatoOutline: 0,
  puffLight: 0,
} satisfies Partial<SceneVisuals>;

export const SCENES: readonly Scene[] = [
  {
    id: "day",
    name: "Day",
    hud: DARK_HUD,
    visuals: {
      ...NONE,
      skyTop: [135, 206, 235],
      skyBottom: [224, 246, 255],
      groundTop: [76, 175, 80],
      groundBottom: [46, 125, 50],
      cloudColor: [255, 255, 255],
    },
  },
  {
    id: "night",
    name: "Night",
    hud: LIGHT_HUD,
    visuals: {
      ...NONE,
      skyTop: [8, 14, 42],
      skyBottom: [36, 50, 96],
      groundTop: [36, 88, 54],
      groundBottom: [16, 50, 30],
      cloudColor: [255, 255, 255],
      stars: 1,
      moon: 1,
      potatoOutline: 1,
      puffLight: 1,
    },
  },
  {
    id: "storm",
    name: "Storm",
    hud: LIGHT_HUD,
    visuals: {
      ...NONE,
      skyTop: [54, 60, 70],
      skyBottom: [112, 120, 130],
      groundTop: [56, 112, 62],
      groundBottom: [28, 70, 36],
      cloudColor: [70, 76, 86],
      clouds: 1,
      rain: 1,
      lightning: 1,
      potatoOutline: 0.7,
      puffLight: 0.8,
    },
  },
  {
    id: "rainbow",
    name: "After the rain",
    hud: DARK_HUD,
    visuals: {
      ...NONE,
      skyTop: [104, 176, 226],
      skyBottom: [255, 226, 192],
      groundTop: [86, 182, 86],
      groundBottom: [48, 130, 52],
      cloudColor: [248, 249, 252],
      clouds: 0.3,
      sun: 1,
      sunHeight: 0.45,
      sunSize: 0.45,
      sunRays: 0.3,
      rainbow: 1,
    },
  },
  {
    id: "sun",
    name: "Blazing sun",
    hud: { color: "#2a1600", shadow: "0 1px 2px rgba(255,255,255,0.6)" },
    visuals: {
      ...NONE,
      skyTop: [255, 186, 90],
      skyBottom: [255, 238, 176],
      groundTop: [138, 170, 62],
      groundBottom: [94, 126, 40],
      cloudColor: [255, 255, 255],
      sun: 1,
      sunHeight: 0.85,
      sunSize: 1,
      sunRays: 1,
      haze: 1,
    },
  },
];

/** Index into SCENES for a jump count. `startScene` shifts the cycle (dev only). */
export function sceneIndexForScore(score: number, startScene = 0): number {
  return (Math.floor(score / JUMPS_PER_SCENE) + startScene) % SCENES.length;
}

/**
 * Parses the dev-only `?scene=` URL param: a scene id (`?scene=storm`) or a
 * 1-based position (`?scene=3`). Returns 0 (the first scene) if it's missing
 * or unknown. GameCanvas only calls this in development.
 */
export function parseSceneParam(search: string): number {
  const value = new URLSearchParams(search).get("scene")?.trim().toLowerCase();
  if (!value) return 0;
  const byId = SCENES.findIndex((s) => s.id === value);
  if (byId >= 0) return byId;
  const n = Number(value);
  if (Number.isInteger(n) && n >= 1 && n <= SCENES.length) return n - 1;
  console.warn(
    `[dev] Unknown ?scene=${value}. Use one of: ${SCENES.map((s) => s.id).join(", ")} or 1–${SCENES.length}.`
  );
  return 0;
}

// Key lists for blending. `satisfies Record<…>` makes TypeScript fail if a
// field is added to SceneVisuals but not listed here.
type ColorKey = { [K in keyof SceneVisuals]: SceneVisuals[K] extends Rgb ? K : never }[keyof SceneVisuals];
type NumberKey = Exclude<keyof SceneVisuals, ColorKey>;

const COLOR_KEY_SET = {
  skyTop: true,
  skyBottom: true,
  groundTop: true,
  groundBottom: true,
  cloudColor: true,
} satisfies Record<ColorKey, true>;

const NUMBER_KEY_SET = {
  stars: true,
  moon: true,
  sun: true,
  sunHeight: true,
  sunSize: true,
  sunRays: true,
  clouds: true,
  rain: true,
  rainbow: true,
  haze: true,
  lightning: true,
  potatoOutline: true,
  puffLight: true,
} satisfies Record<NumberKey, true>;

const COLOR_KEYS = Object.keys(COLOR_KEY_SET) as ColorKey[];
const NUMBER_KEYS = Object.keys(NUMBER_KEY_SET) as NumberKey[];

/** A mutable deep copy (allocates; call once, not per frame). */
export function cloneVisuals(v: SceneVisuals): SceneVisuals {
  const copy = { ...v };
  for (const k of COLOR_KEYS) copy[k] = [v[k][0], v[k][1], v[k][2]];
  return copy;
}

/** dst = src, in place (no allocation). */
export function copyVisuals(dst: SceneVisuals, src: SceneVisuals): void {
  blendVisuals(dst, src, src, 0);
}

/** dst = a + (b - a) * t, in place (no allocation). */
export function blendVisuals(dst: SceneVisuals, a: SceneVisuals, b: SceneVisuals, t: number): void {
  for (const k of NUMBER_KEYS) dst[k] = a[k] + (b[k] - a[k]) * t;
  for (const k of COLOR_KEYS) {
    const d = dst[k];
    const ca = a[k];
    const cb = b[k];
    d[0] = ca[0] + (cb[0] - ca[0]) * t;
    d[1] = ca[1] + (cb[1] - ca[1]) * t;
    d[2] = ca[2] + (cb[2] - ca[2]) * t;
  }
}
