// Animated sky / weather behind the potato. Framework-free, like the rest of
// src/game. Visual only: it reads the jump count but never changes the game.
//
// - stepSky() runs inside GameCanvas's fixed 60/s step(): it advances the
//   crossfade between scenes and moves stars, clouds, rain and lightning.
// - drawSky() runs once per display frame, in screen space (CSS pixels), and
//   draws everything behind the potato, ground included.
//
// Performance: every star, cloud, raindrop and splash comes from a fixed pool
// created once in createSky(). Positions are stored as fractions of the
// screen, so resizing doesn't reallocate. Gradients and color strings are
// rebuilt only while a transition runs or after a resize.

import { SCENES, blendVisuals, cloneVisuals, copyVisuals, type Rgb, type SceneVisuals } from "./scenes";
import { GROUND_HEIGHT, STEP_MS, type Viewport } from "./world";

const TRANSITION_MS = 1500;

const STAR_COUNT = 120;
const CLOUD_COUNT = 8;
const RAIN_CAP = 220;
const RAIN_CAP_REDUCED = 80;
const SPLASH_COUNT = 24;

/** Steps between lightning flashes (6–11 s); a flash fades over 0.4 s. */
const LIGHTNING_MIN_GAP = 360;
const LIGHTNING_GAP_JITTER = 300;
const LIGHTNING_FADE_STEPS = 24;
/** Peak opacity of the (soft, sky-only) lightning wash. */
const LIGHTNING_MAX_ALPHA = 0.15;

interface Star {
  x: number; // fraction of screen width
  y: number; // fraction of the sky's height
  r: number; // CSS px
  phase: number;
  speed: number;
}

interface Cloud {
  x: number; // home position, fraction of screen width
  y: number; // fraction of the sky's height
  size: number;
  /** Clouds with a lower rank appear first as coverage grows. */
  rank: number;
  /** Which side it slides in from / out to. */
  side: -1 | 1;
  speed: number;
}

interface Drop {
  x: number; // fraction of screen width
  y: number; // fraction of screen height
  speed: number;
  len: number;
}

interface Splash {
  x: number;
  life: number; // 1 → 0
}

export interface SkyState {
  /** The blended visuals currently on screen. */
  current: SceneVisuals;
  from: SceneVisuals;
  target: SceneVisuals;
  targetIndex: number;
  /** Crossfade progress, 0 → 1. */
  progress: number;
  reducedMotion: boolean;

  /** Fixed steps since the sky was created (drives twinkle, drift, shimmer). */
  time: number;
  cloudDrift: number;
  lightningTimer: number;
  flash: number;

  stars: Star[];
  clouds: Cloud[];
  drops: Drop[];
  splashes: Splash[];

  /** Puff particle colors for GameCanvas (follow `puffLight`). */
  dustColor: string;
  smokeColor: string;

  // Render cache.
  colorsDirty: boolean;
  cacheWidth: number;
  cacheHeight: number;
  skyGradient: CanvasGradient | null;
  groundGradient: CanvasGradient | null;
  cloudFill: string;
  sunGlow: CanvasGradient | null;
  moonGlow: CanvasGradient | null;
}

export function createSky(sceneIndex: number): SkyState {
  const visuals = SCENES[sceneIndex].visuals;
  const rand = Math.random;

  const stars: Star[] = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    stars.push({
      x: rand(),
      y: rand() * 0.8,
      r: 0.5 + rand() * rand() * 1.4,
      phase: rand() * Math.PI * 2,
      speed: 0.02 + rand() * 0.05,
    });
  }

  // Spread clouds evenly across (and a bit beyond) the width, ranks shuffled.
  const ranks = [0, 4, 2, 6, 1, 5, 3, 7];
  const clouds: Cloud[] = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const x = -0.12 + ((i + 0.5) / CLOUD_COUNT) * 1.24 + (rand() - 0.5) * 0.06;
    clouds.push({
      x,
      y: 0.06 + (i % 3) * 0.08 + rand() * 0.05,
      size: 0.85 + rand() * 0.35,
      rank: ranks[i] / CLOUD_COUNT,
      side: x < 0.5 ? -1 : 1,
      speed: 0.7 + rand() * 0.6,
    });
  }

  const drops: Drop[] = [];
  for (let i = 0; i < RAIN_CAP; i++) {
    drops.push({ x: rand() * 1.25, y: rand(), speed: 0.016 + rand() * 0.01, len: 0.025 + rand() * 0.025 });
  }

  const splashes: Splash[] = [];
  for (let i = 0; i < SPLASH_COUNT; i++) splashes.push({ x: 0, life: 0 });

  const sky: SkyState = {
    current: cloneVisuals(visuals),
    from: cloneVisuals(visuals),
    target: visuals,
    targetIndex: sceneIndex,
    progress: 1,
    reducedMotion: false,
    time: 0,
    cloudDrift: 0,
    lightningTimer: 0,
    flash: 0,
    stars,
    clouds,
    drops,
    splashes,
    dustColor: "",
    smokeColor: "",
    colorsDirty: true,
    cacheWidth: 0,
    cacheHeight: 0,
    skyGradient: null,
    groundGradient: null,
    cloudFill: "",
    sunGlow: null,
    moonGlow: null,
  };
  resetSky(sky, sceneIndex);
  return sky;
}

/** Jumps straight to a scene with no transition (new round). Reuses all pools. */
export function resetSky(sky: SkyState, sceneIndex: number): void {
  sky.target = SCENES[sceneIndex].visuals;
  sky.targetIndex = sceneIndex;
  copyVisuals(sky.current, sky.target);
  copyVisuals(sky.from, sky.target);
  sky.progress = 1;
  sky.flash = 0;
  sky.lightningTimer = LIGHTNING_MIN_GAP / 2;
  for (const s of sky.splashes) s.life = 0;
  sky.colorsDirty = true;
}

export function setReducedMotion(sky: SkyState, reduced: boolean): void {
  sky.reducedMotion = reduced;
  if (reduced) {
    // Finish any running transition and drop any flash immediately.
    sky.progress = 1;
    copyVisuals(sky.current, sky.target);
    sky.flash = 0;
    sky.colorsDirty = true;
  }
}

/** Screen-space y (CSS px) of the top of the grass. */
function groundTopPx(view: Viewport): number {
  return view.offsetY + (view.height - GROUND_HEIGHT) * view.scale;
}

/** One fixed step (STEP_MS). `sceneIndex` is the scene the score calls for. */
export function stepSky(sky: SkyState, sceneIndex: number, view: Viewport): void {
  sky.time++;
  const reduced = sky.reducedMotion;

  // --- Scene transition ---------------------------------------------------
  if (sceneIndex !== sky.targetIndex) {
    // Start from whatever is on screen, so a change mid-fade stays smooth.
    copyVisuals(sky.from, sky.current);
    sky.target = SCENES[sceneIndex].visuals;
    sky.targetIndex = sceneIndex;
    sky.progress = reduced ? 1 : 0;
    if (reduced) copyVisuals(sky.current, sky.target);
    sky.colorsDirty = true;
  }
  if (sky.progress < 1) {
    sky.progress = Math.min(1, sky.progress + STEP_MS / TRANSITION_MS);
    const p = sky.progress;
    const eased = p * p * (3 - 2 * p); // smoothstep
    blendVisuals(sky.current, sky.from, sky.target, eased);
    sky.colorsDirty = true;
  }

  const v = sky.current;

  // --- Clouds drift slowly ------------------------------------------------
  if (!reduced) sky.cloudDrift += 0.00008;

  // --- Rain ---------------------------------------------------------------
  if (v.rain > 0.01) {
    const cap = reduced ? RAIN_CAP_REDUCED : RAIN_CAP;
    const active = Math.round(v.rain * cap);
    const speedScale = reduced ? 0.6 : 1;
    const groundFrac = groundTopPx(view) / view.screenHeight;
    for (let i = 0; i < active; i++) {
      const d = sky.drops[i];
      d.y += d.speed * speedScale;
      d.x -= d.speed * speedScale * 0.22;
      if (d.y >= groundFrac) {
        if (!reduced && v.rain > 0.5 && Math.random() < 0.35) startSplash(sky, d.x);
        d.y = -Math.random() * 0.15;
        d.x = Math.random() * 1.25;
      }
    }
  }
  for (const s of sky.splashes) if (s.life > 0) s.life -= 1 / 18;

  // --- Lightning (soft, rare, never with reduced motion) ------------------
  if (sky.flash > 0) sky.flash = Math.max(0, sky.flash - 1 / LIGHTNING_FADE_STEPS);
  if (!reduced && v.lightning > 0.5 && sky.progress >= 1) {
    if (--sky.lightningTimer <= 0) {
      sky.flash = 1;
      sky.lightningTimer = LIGHTNING_MIN_GAP + Math.random() * LIGHTNING_GAP_JITTER;
    }
  }
}

function startSplash(sky: SkyState, x: number): void {
  for (const s of sky.splashes) {
    if (s.life <= 0) {
      s.x = x;
      s.life = 1;
      return;
    }
  }
}

const rgb = (c: Rgb) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

const RAINBOW_BANDS = ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5", "#3949ab", "#8e24aa"];
const CLOUD_PUFFS = [
  { x: -1.0, y: 0.15, r: 0.55 },
  { x: -0.45, y: -0.2, r: 0.75 },
  { x: 0.3, y: -0.28, r: 0.8 },
  { x: 0.95, y: 0.12, r: 0.58 },
  { x: 0.0, y: 0.22, r: 0.7 },
];
const SUN_RAYS = 12;
const DUST: Rgb = [139, 69, 19];
const DUST_LIGHT: Rgb = [226, 190, 140];
const SMOKE = 100;
const SMOKE_LIGHT = 200;

/** Rebuilds gradients and color strings (only when colors or size changed). */
function refreshCache(ctx: CanvasRenderingContext2D, sky: SkyState, view: Viewport, groundTop: number) {
  const v = sky.current;

  const skyGradient = ctx.createLinearGradient(0, 0, 0, view.screenHeight);
  skyGradient.addColorStop(0, rgb(v.skyTop));
  skyGradient.addColorStop(1, rgb(v.skyBottom));
  sky.skyGradient = skyGradient;

  const groundGradient = ctx.createLinearGradient(0, groundTop, 0, view.screenHeight);
  groundGradient.addColorStop(0, rgb(v.groundTop));
  groundGradient.addColorStop(1, rgb(v.groundBottom));
  sky.groundGradient = groundGradient;

  sky.cloudFill = rgb(v.cloudColor);

  const t = v.puffLight;
  const dr = DUST[0] + (DUST_LIGHT[0] - DUST[0]) * t;
  const dg = DUST[1] + (DUST_LIGHT[1] - DUST[1]) * t;
  const db = DUST[2] + (DUST_LIGHT[2] - DUST[2]) * t;
  sky.dustColor = rgb([dr, dg, db]);
  const sm = SMOKE + (SMOKE_LIGHT - SMOKE) * t;
  sky.smokeColor = rgb([sm, sm, sm]);

  // Glows are built once at unit radius and positioned with transforms.
  if (!sky.sunGlow) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(255,250,220,0.9)");
    g.addColorStop(0.3, "rgba(255,222,130,0.45)");
    g.addColorStop(1, "rgba(255,200,90,0)");
    sky.sunGlow = g;
  }
  if (!sky.moonGlow) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(230,236,255,0.55)");
    g.addColorStop(0.35, "rgba(200,212,255,0.18)");
    g.addColorStop(1, "rgba(200,212,255,0)");
    sky.moonGlow = g;
  }

  sky.colorsDirty = false;
  sky.cacheWidth = view.screenWidth;
  sky.cacheHeight = view.screenHeight;
}

/**
 * Draws sky, weather and ground in screen space. The caller must have set the
 * transform to CSS pixels (dpr scale). Leaves globalAlpha at 1.
 */
export function drawSky(ctx: CanvasRenderingContext2D, sky: SkyState, view: Viewport): void {
  const v = sky.current;
  const w = view.screenWidth;
  const h = view.screenHeight;
  const groundTop = groundTopPx(view);
  const unit = Math.min(w, h);
  const t = sky.time;
  const reduced = sky.reducedMotion;

  if (sky.colorsDirty || sky.cacheWidth !== w || sky.cacheHeight !== h) {
    refreshCache(ctx, sky, view, groundTop);
  }

  // 1. Sky gradient.
  ctx.globalAlpha = 1;
  ctx.fillStyle = sky.skyGradient!;
  ctx.fillRect(0, 0, w, h);

  // 2. Stars.
  if (v.stars > 0.01) {
    ctx.fillStyle = "#ffffff";
    for (const s of sky.stars) {
      const twinkle = reduced ? 0.85 : 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
      ctx.globalAlpha = v.stars * twinkle;
      ctx.fillRect(s.x * w - s.r, s.y * groundTop - s.r, s.r * 2, s.r * 2);
    }
  }

  // 3. Moon.
  if (v.moon > 0.01) {
    const r = Math.max(16, unit * 0.05);
    const mx = w * 0.8;
    const my = Math.max(r * 2, groundTop * 0.2);
    ctx.globalAlpha = v.moon;
    ctx.save();
    ctx.translate(mx, my);
    ctx.scale(r * 3.5, r * 3.5);
    ctx.fillStyle = sky.moonGlow!;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#f4f1e1";
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#dcd7c2";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.3 + r * 0.18, my - r * 0.25);
    ctx.arc(mx - r * 0.3, my - r * 0.25, r * 0.18, 0, Math.PI * 2);
    ctx.moveTo(mx + r * 0.35 + r * 0.12, my + r * 0.1);
    ctx.arc(mx + r * 0.35, my + r * 0.1, r * 0.12, 0, Math.PI * 2);
    ctx.moveTo(mx - r * 0.05 + r * 0.1, my + r * 0.45);
    ctx.arc(mx - r * 0.05, my + r * 0.45, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Sun: glow, rays, disc. Rises from the horizon as sunHeight grows.
  if (v.sun > 0.01) {
    const r = Math.max(18, unit * (0.055 + 0.04 * v.sunSize));
    const sx = w * 0.78;
    const high = Math.max(r * 2.2, groundTop * 0.2);
    const sy = groundTop + r - (groundTop + r - high) * v.sunHeight;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.save();
    ctx.scale(r * 3.4, r * 3.4);
    ctx.globalAlpha = v.sun;
    ctx.fillStyle = sky.sunGlow!;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (v.sunRays > 0.01) {
      ctx.save();
      ctx.scale(r, r);
      ctx.rotate(reduced ? 0 : t * 0.0015);
      ctx.globalAlpha = v.sun * v.sunRays * 0.35;
      ctx.fillStyle = "#ffd66b";
      ctx.beginPath();
      const outer = 1.7 + 0.5 * v.sunRays;
      for (let i = 0; i < SUN_RAYS; i++) {
        const a = (i / SUN_RAYS) * Math.PI * 2;
        const da = Math.PI / SUN_RAYS / 2.2;
        ctx.moveTo(Math.cos(a - da) * 1.15, Math.sin(a - da) * 1.15);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.lineTo(Math.cos(a + da) * 1.15, Math.sin(a + da) * 1.15);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = v.sun;
    ctx.fillStyle = "#ffe680";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = v.sun * 0.7;
    ctx.fillStyle = "#fffbe6";
    ctx.beginPath();
    ctx.arc(-r * 0.15, -r * 0.15, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Rainbow, opposite the sun, standing on the horizon.
  if (v.rainbow > 0.01) {
    const R = Math.min(Math.max(w * 0.38, groundTop * 0.35), groundTop * 0.8);
    const band = Math.max(3, R * 0.035);
    const cx = w * 0.32;
    ctx.globalAlpha = v.rainbow * 0.4;
    ctx.lineWidth = band;
    for (let i = 0; i < RAINBOW_BANDS.length; i++) {
      ctx.strokeStyle = RAINBOW_BANDS[i];
      ctx.beginPath();
      ctx.arc(cx, groundTop, R - i * band, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 6. Clouds: each slides in from its side as coverage passes its rank.
  if (v.clouds > 0.01) {
    const baseR = Math.max(w * 0.075, unit * 0.12);
    ctx.fillStyle = sky.cloudFill;
    for (const c of sky.clouds) {
      const show = Math.min(1, Math.max(0, (v.clouds - c.rank * 0.7) / 0.3));
      if (show <= 0) continue;
      let home = c.x + sky.cloudDrift * c.speed;
      home = ((((home + 0.3) % 1.6) + 1.6) % 1.6) - 0.3; // wrap in [-0.3, 1.3)
      const cx = (home + c.side * (1 - show) * 0.8) * w;
      const cy = c.y * groundTop + baseR * 0.6;
      const r = baseR * c.size;
      ctx.globalAlpha = 0.95 * show;
      ctx.beginPath();
      for (const p of CLOUD_PUFFS) {
        const px = cx + p.x * r;
        const py = cy + p.y * r;
        ctx.moveTo(px + p.r * r, py);
        ctx.arc(px, py, p.r * r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  // 7. Lightning: a soft wash over the sky only (not the potato or ground).
  if (sky.flash > 0) {
    ctx.globalAlpha = sky.flash * LIGHTNING_MAX_ALPHA;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, groundTop);
  }

  // 8. Heat haze: faint shimmering bands just above the horizon.
  if (v.haze > 0.01) {
    ctx.fillStyle = "#fff3d6";
    const bandH = Math.max(4, groundTop * 0.018);
    for (let i = 0; i < 5; i++) {
      const wobble = reduced ? 0 : Math.sin(t * 0.05 + i * 1.7) * 2;
      const shimmer = reduced ? 0.8 : 0.6 + 0.4 * Math.sin(t * 0.03 + i * 2.3);
      ctx.globalAlpha = v.haze * 0.12 * shimmer;
      ctx.fillRect(0, groundTop - (i + 1) * bandH * 2.2 + wobble, w, bandH);
    }
  }

  // 9. Ultrawide screens: shade the area beyond the world's side walls.
  ctx.globalAlpha = 1;
  if (view.offsetX > 0.5) {
    ctx.fillStyle = "rgba(46, 125, 50, 0.18)";
    ctx.fillRect(0, 0, view.offsetX, h);
    ctx.fillRect(w - view.offsetX, 0, view.offsetX, h);
  }

  // 10. Ground.
  ctx.fillStyle = sky.groundGradient!;
  ctx.fillRect(0, groundTop, w, h - groundTop);

  // 11. Rain (behind the potato, so it never hides it) and splashes.
  if (v.rain > 0.01) {
    const active = Math.round(v.rain * (reduced ? RAIN_CAP_REDUCED : RAIN_CAP));
    ctx.globalAlpha = 0.5 * Math.min(1, v.rain * 3);
    ctx.strokeStyle = "#cfdcee";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < active; i++) {
      const d = sky.drops[i];
      const x = d.x * w;
      const y = d.y * h;
      const len = Math.min(60, d.len * h);
      ctx.moveTo(x, y);
      ctx.lineTo(x + len * 0.22, y - len);
    }
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.beginPath();
    let anySplash = false;
    for (const s of sky.splashes) {
      if (s.life <= 0) continue;
      anySplash = true;
      const rx = 2 + (1 - s.life) * 6;
      const x = s.x * w;
      ctx.moveTo(x + rx, groundTop + 2);
      ctx.ellipse(x, groundTop + 2, rx, rx * 0.4, 0, Math.PI, Math.PI * 2);
    }
    if (anySplash) ctx.stroke();
  }

  ctx.globalAlpha = 1;
}
