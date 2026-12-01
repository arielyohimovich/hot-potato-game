import { useCallback, useEffect, useRef, useState } from "react";
import { createGame, updateGame, handleJump } from "../game/Game";
import type { GameState, Particle, SmokeParticle } from "../game/types";
import { computeViewport, screenToWorld, STEP_MS, type Viewport } from "../game/world";
import { SCENES, parseSceneParam, sceneIndexForScore } from "../game/scenes";
import { createSky, drawSky, resetSky, setReducedMotion, stepSky } from "../game/sky";
import type { SubmitScoreResult } from "../api/leaderboard";
import ScoreForm from "./ScoreForm";
import Leaderboard from "./Leaderboard";
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from "./ui";

// menu → countdown → playing → submit → leaderboard → (PLAY AGAIN) countdown …
type Phase = "menu" | "countdown" | "playing" | "submit" | "leaderboard";

const COUNTDOWN_FROM = 3;
/** Mouse: jump when the pointer moves within this distance of the potato (world units). */
const JUMP_RADIUS = 80;
/** Touch/pen: a fingertip covers the potato, so taps get a larger radius. */
const TOUCH_JUMP_RADIUS = JUMP_RADIUS * 1.5;
const JUMP_COOLDOWN_MS = 200;
/** Device-pixel-ratio cap: 3x phones would otherwise fill 9x the pixels. */
const MAX_DPR = 2;
/** After a long pause (background tab), don't try to catch up more than this. */
const MAX_FRAME_MS = 250;

/**
 * DEV ONLY: `?scene=storm` (or a 1-based number) starts the scene cycle at that
 * scene, to check each one without playing 20 jumps. Visual only; the score and
 * physics are unchanged. `import.meta.env.DEV` is false in production builds,
 * so this is always 0 there and the URL param is ignored.
 */
const START_SCENE = import.meta.env.DEV ? parseSceneParam(window.location.search) : 0;

const POTATO_SPOTS = [
  { x: -15, y: -8, r: 4 },
  { x: 10, y: 5, r: 3 },
  { x: -5, y: 12, r: 3.5 },
  { x: 20, y: -5, r: 2.5 },
];

export default function GameCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<GameState>(createGame());
  const viewportRef = useRef<Viewport>(computeViewport(window.innerWidth, window.innerHeight));
  // Sky/weather state with its object pools: created once, reset in place.
  const [sky] = useState(() => createSky(START_SCENE));

  // `phase` drives what React renders; `phaseRef` is the same value for the
  // animation loop and pointer handlers, which are set up once and must not
  // restart (restarting is what caused the old stacked-loop bug).
  // Always change the phase through goTo() so the two never disagree.
  const [phase, setPhase] = useState<Phase>("menu");
  const phaseRef = useRef<Phase>("menu");
  const goTo = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const [countdown, setCountdown] = useState(COUNTDOWN_FROM);
  // Score for the on-screen HUD; updated only when it changes, not per frame.
  const [score, setScore] = useState(0);
  const [finalJumps, setFinalJumps] = useState(0);
  const [submission, setSubmission] = useState<SubmitScoreResult | null>(null);
  // Score form fields, kept here so they survive leaderboard -> "Save my score".
  const [playerName, setPlayerName] = useState("");
  const [playerEmail, setPlayerEmail] = useState("");

  const particlesRef = useRef<Particle[]>([]);
  const smokeParticlesRef = useRef<SmokeParticle[]>([]);
  const lastJumpRef = useRef(0);

  const jumpSound = useRef<HTMLAudioElement | null>(null);
  const backgroundSound = useRef<HTMLAudioElement | null>(null);
  const gameOverSound = useRef<HTMLAudioElement | null>(null);

  // Load sounds & unlock audio on the first user gesture (browser autoplay
  // rules). Browsers count mouse pointerdown, touch/pen pointerup and keydown
  // as gestures; iOS does NOT count touchstart/pointerdown for touch.
  useEffect(() => {
    jumpSound.current = new Audio("/sounds/jump.wav");
    jumpSound.current.preload = "auto";

    backgroundSound.current = new Audio("/sounds/background.wav");
    backgroundSound.current.loop = true;
    backgroundSound.current.volume = 0.3;
    backgroundSound.current.preload = "auto";

    gameOverSound.current = new Audio("/sounds/gameover.wav");
    gameOverSound.current.volume = 0.8;
    gameOverSound.current.preload = "auto";

    const events = ["pointerdown", "pointerup", "keydown"] as const;
    const removeListeners = () => {
      events.forEach((type) => window.removeEventListener(type, unlockAudio));
    };
    const unlockAudio = (e: Event) => {
      if (e.type === "pointerdown" && (e as PointerEvent).pointerType !== "mouse") return;
      [jumpSound, backgroundSound, gameOverSound].forEach((ref) => {
        if (ref.current) {
          ref.current.play().catch(() => {});
          ref.current.pause();
          ref.current.currentTime = 0;
        }
      });
      removeListeners();
    };
    events.forEach((type) => window.addEventListener(type, unlockAudio));

    return () => {
      removeListeners();
      backgroundSound.current?.pause();
    };
  }, []);

  // Countdown: one timeout per tick. Leaving the countdown phase (or
  // unmounting) clears the pending timeout, so no stray timers survive a reset.
  useEffect(() => {
    if (phase !== "countdown") return;
    const timeout = setTimeout(() => {
      if (countdown > 1) {
        setCountdown(countdown - 1);
        return;
      }
      goTo("playing");
      backgroundSound.current?.play().catch(() => {});
    }, 1000);
    return () => clearTimeout(timeout);
  }, [phase, countdown, goTo]);

  // Canvas sizing, animation loop and jump input. Runs once for the
  // component's lifetime and reads the current phase from phaseRef.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // --- Sizing ------------------------------------------------------------
    // The canvas is drawn at CSS size × devicePixelRatio so it stays sharp on
    // high-DPI screens. Sizing happens here (not in React state) so a resize
    // doesn't re-render the component.
    let dpr = 1;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      viewportRef.current = computeViewport(rect.width, rect.height);
    };
    resize();
    // Fires on window resize, orientation change and mobile URL-bar changes.
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    // Reduced motion: instant scene changes, no twinkle, lighter rain, no lightning.
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const applyMotion = () => setReducedMotion(sky, motionQuery.matches);
    applyMotion();
    motionQuery.addEventListener("change", applyMotion);

    // --- Simulation (fixed 60 steps/s) -------------------------------------
    // Physics advances in fixed steps so a 120Hz phone plays at the same speed
    // as a 60Hz monitor. Rendering still happens once per display frame.
    const step = () => {
      const game = gameRef.current;
      const view = viewportRef.current;

      if (phaseRef.current === "playing") {
        updateGame(game, view.width, view.height);
        if (game.isGameOver) {
          backgroundSound.current?.pause();
          gameOverSound.current?.play().catch(() => {});
          setFinalJumps(game.score);
          goTo("submit");
        }
      }

      // Visual only: the scene follows the jump count, physics never reads it.
      stepSky(sky, sceneIndexForScore(game.score, START_SCENE), view);

      for (const p of particlesRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.2;
        p.life--;
      }
      particlesRef.current = particlesRef.current.filter((p) => p.life > 0);

      for (const p of smokeParticlesRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy -= 0.02;
        p.life--;
        p.alpha -= 0.01;
      }
      smokeParticlesRef.current = smokeParticlesRef.current.filter(
        (p) => p.life > 0 && p.alpha > 0
      );
    };

    // --- Rendering ---------------------------------------------------------
    const render = () => {
      const view = viewportRef.current;
      const game = gameRef.current;

      // Screen space (CSS pixels): sky, weather, side walls and ground span
      // the whole screen. Everything drawn after this sits on top of it.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawSky(ctx, sky, view);

      // World space (world units): potato and particles.
      const s = dpr * view.scale;
      ctx.setTransform(s, 0, 0, s, dpr * view.offsetX, dpr * view.offsetY);

      const potato = game.potato;
      ctx.save();
      ctx.translate(potato.x, potato.y);
      ctx.rotate(potato.rotation);

      const gradient = ctx.createRadialGradient(-10, -10, 10, 0, 0, 50);
      gradient.addColorStop(0, "#d2a679");
      gradient.addColorStop(0.5, "#a97442");
      gradient.addColorStop(1, "#5c3b1e");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.ellipse(0, 0, 40, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      // Dark scenes: a light rim keeps the potato easy to see.
      const outline = sky.current.potatoOutline;
      if (outline > 0.01) {
        ctx.globalAlpha = outline * 0.75;
        ctx.strokeStyle = "#fff1d6";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.fillStyle = "#4a2c15";
      for (const spot of POTATO_SPOTS) {
        ctx.beginPath();
        ctx.arc(spot.x, spot.y, spot.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Puff colors come from the scene (lighter on dark skies); opacity via
      // globalAlpha so no color string is built per particle.
      ctx.fillStyle = sky.dustColor;
      for (const p of particlesRef.current) {
        ctx.globalAlpha = p.life / 30;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = sky.smokeColor;
      for (const p of smokeParticlesRef.current) {
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;

    const frame = (now: number) => {
      // Moving the window to a monitor with a different pixel density
      // doesn't trigger the ResizeObserver, so check the DPR each frame.
      if (Math.min(window.devicePixelRatio || 1, MAX_DPR) !== dpr) resize();

      accumulator += Math.min(now - lastTime, MAX_FRAME_MS);
      lastTime = now;
      while (accumulator >= STEP_MS) {
        step();
        accumulator -= STEP_MS;
      }
      render();
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);

    // --- Input -------------------------------------------------------------
    // Pointer events give mouse, touch and pen one code path. Listeners are on
    // the canvas only, so taps on buttons and cards (which sit above it) can
    // never cause a jump.
    const tryJump = (e: PointerEvent, radius: number) => {
      if (phaseRef.current !== "playing") return;
      const game = gameRef.current;
      if (game.isGameOver) return;

      const now = performance.now();
      if (now - lastJumpRef.current < JUMP_COOLDOWN_MS) return;

      const rect = canvas.getBoundingClientRect();
      const point = screenToWorld(
        viewportRef.current,
        e.clientX - rect.left,
        e.clientY - rect.top
      );
      const potato = game.potato;
      if (Math.hypot(point.x - potato.x, point.y - potato.y) >= radius) return;

      handleJump(game);
      setScore(game.score);
      lastJumpRef.current = now;
      if (jumpSound.current) {
        jumpSound.current.currentTime = 0;
        jumpSound.current.play().catch(() => {});
      }

      for (let i = 0; i < 8; i++) {
        particlesRef.current.push({
          x: potato.x,
          y: potato.y,
          vx: (Math.random() - 0.5) * 6,
          vy: Math.random() * -4,
          life: 30,
        });
      }
      for (let i = 0; i < 6; i++) {
        smokeParticlesRef.current.push({
          x: potato.x,
          y: potato.y,
          vx: (Math.random() - 0.5) * 1.5,
          vy: Math.random() * -1 - 0.5,
          alpha: 0.6 + Math.random() * 0.4,
          size: 8 + Math.random() * 4,
          life: 40 + Math.random() * 20,
        });
      }
    };

    // Mouse: hover near the potato (unchanged desktop behavior; clicks do nothing).
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse") tryJump(e, JUMP_RADIUS);
    };
    // Touch / pen: tap near the potato.
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      e.preventDefault();
      tryJump(e, TOUCH_JUMP_RADIUS);
    };

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerdown", onPointerDown);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      motionQuery.removeEventListener("change", applyMotion);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
    };
    // `sky` is created once (useState initializer) and never changes, so it
    // doesn't restart this effect.
  }, [goTo, sky]);

  // Fresh round: used by both Start and PLAY AGAIN, so a replay is identical to
  // a first game. Resets score, potato, gravity, particles, jump cooldown,
  // sounds, the previous submission and the form fields. The pending countdown timeout (if any)
  // is cleared by the countdown effect's cleanup; the animation loop keeps
  // running and simply picks up the new game state.
  const startRound = useCallback(() => {
    gameRef.current = createGame();
    particlesRef.current = [];
    smokeParticlesRef.current = [];
    lastJumpRef.current = 0;
    resetSky(sky, START_SCENE); // back to Day, no fade

    for (const sound of [backgroundSound.current, gameOverSound.current]) {
      if (sound) {
        sound.pause();
        sound.currentTime = 0;
      }
    }

    setSubmission(null);
    setPlayerName("");
    setPlayerEmail("");
    setScore(0);
    setFinalJumps(0);
    setCountdown(COUNTDOWN_FROM);
    goTo("countdown");
  }, [goTo, sky]);

  const handleSubmitted = useCallback(
    (result: SubmitScoreResult) => {
      setSubmission(result);
      goTo("leaderboard");
    },
    [goTo]
  );

  const handleSkip = useCallback(() => goTo("leaderboard"), [goTo]);
  const handleSaveScore = useCallback(() => goTo("submit"), [goTo]);

  // Score text style for the current sky (re-renders only when the score changes).
  const hud = SCENES[sceneIndexForScore(score, START_SCENE)].hud;

  return (
    <div ref={containerRef} className="game-root">
      <canvas ref={canvasRef} className="game-canvas" />

      {/* Only during the round; the form and leaderboard show the score themselves. */}
      {(phase === "countdown" || phase === "playing") && (
        <div
          aria-live="off"
          className="hud-score"
          style={{
            position: "absolute",
            top: `calc(${SAFE_TOP} + 12px)`,
            left: `calc(${SAFE_LEFT} + 16px)`,
            font: "bold clamp(16px, 1.2vw + 12px, 28px) Arial, sans-serif",
            color: hud.color,
            textShadow: hud.shadow,
            pointerEvents: "none",
          }}
        >
          Score: {score}
        </div>
      )}

      {phase === "menu" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: "url('/images/hotPotato.jpg')",
            backgroundSize: "cover",
            backgroundPosition: "center",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            padding: `${SAFE_TOP} ${SAFE_RIGHT} ${SAFE_BOTTOM} ${SAFE_LEFT}`,
            boxSizing: "border-box",
            touchAction: "manipulation",
          }}
        >
          <h1
            style={{
              fontSize: "clamp(40px, 12vmin, 96px)",
              margin: "0 16px 30px",
              textAlign: "center",
              color: "#fff",
              textShadow: "2px 2px 8px #000",
            }}
          >
            Hot Potato
          </h1>
          <button
            onClick={startRound}
            style={{
              fontSize: "clamp(20px, 4vmin, 28px)",
              minHeight: "44px",
              padding: "15px 30px",
              cursor: "pointer",
              backgroundColor: "rgba(255, 112, 67, 0.8)",
              border: "none",
              borderRadius: "10px",
              color: "white",
              boxShadow: "2px 2px 5px rgba(0,0,0,0.3)",
              touchAction: "manipulation",
            }}
          >
            Start
          </button>
        </div>
      )}

      {phase === "countdown" && (
        <div
          aria-live="polite"
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            color: "blue",
            font: "bold clamp(56px, 16vmin, 140px) Arial, sans-serif",
            pointerEvents: "none",
            userSelect: "none",
          }}
        >
          {countdown}
        </div>
      )}

      {phase === "submit" && (
        <ScoreForm
          jumps={finalJumps}
          name={playerName}
          email={playerEmail}
          onNameChange={setPlayerName}
          onEmailChange={setPlayerEmail}
          onSubmitted={handleSubmitted}
          onSkip={handleSkip}
        />
      )}

      {phase === "leaderboard" && (
        <Leaderboard
          player={submission}
          jumps={finalJumps}
          onPlayAgain={startRound}
          onSaveScore={handleSaveScore}
        />
      )}
    </div>
  );
}
