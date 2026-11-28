import { useCallback, useEffect, useRef, useState } from "react";
import { createGame, updateGame, handleJump } from "../game/Game";
import type { GameState, Particle, SmokeParticle } from "../game/types";
import type { SubmitScoreResult } from "../api/leaderboard";
import ScoreForm from "./ScoreForm";
import Leaderboard from "./Leaderboard";

// menu → countdown → playing → submit → leaderboard → (PLAY AGAIN) countdown …
type Phase = "menu" | "countdown" | "playing" | "submit" | "leaderboard";

const COUNTDOWN_FROM = 3;
const JUMP_RADIUS = 80;
const JUMP_COOLDOWN_MS = 200;

const POTATO_SPOTS = [
  { x: -15, y: -8, r: 4 },
  { x: 10, y: 5, r: 3 },
  { x: -5, y: 12, r: 3.5 },
  { x: 20, y: -5, r: 2.5 },
];

export default function GameCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<GameState>(createGame());

  // `phase` drives what React renders; `phaseRef` is the same value for the
  // animation loop and mouse handler, which are set up once and must not
  // restart (restarting is what caused the old stacked-loop bug).
  // Always change the phase through goTo() so the two never disagree.
  const [phase, setPhase] = useState<Phase>("menu");
  const phaseRef = useRef<Phase>("menu");
  const goTo = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const [countdown, setCountdown] = useState(COUNTDOWN_FROM);
  const [finalJumps, setFinalJumps] = useState(0);
  const [submission, setSubmission] = useState<SubmitScoreResult | null>(null);

  const [canvasSize, setCanvasSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });

  const particlesRef = useRef<Particle[]>([]);
  const smokeParticlesRef = useRef<SmokeParticle[]>([]);
  const lastJumpRef = useRef(0);

  const jumpSound = useRef<HTMLAudioElement | null>(null);
  const backgroundSound = useRef<HTMLAudioElement | null>(null);
  const gameOverSound = useRef<HTMLAudioElement | null>(null);

  // Load sounds & unlock audio on first user interaction (browser autoplay rules)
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

    const unlockAudio = () => {
      [jumpSound, backgroundSound, gameOverSound].forEach((ref) => {
        if (ref.current) {
          ref.current.play().catch(() => {});
          ref.current.pause();
          ref.current.currentTime = 0;
        }
      });
      window.removeEventListener("mousedown", unlockAudio);
      window.removeEventListener("touchstart", unlockAudio);
    };
    window.addEventListener("mousedown", unlockAudio);
    window.addEventListener("touchstart", unlockAudio);

    return () => {
      window.removeEventListener("mousedown", unlockAudio);
      window.removeEventListener("touchstart", unlockAudio);
      backgroundSound.current?.pause();
    };
  }, []);

  // Resize canvas
  useEffect(() => {
    const handleResize = () =>
      setCanvasSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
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

  // Animation loop + jump input. Runs once for the component's lifetime and
  // reads the current phase from phaseRef.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const loop = () => {
      const game = gameRef.current;

      if (phaseRef.current === "playing") {
        updateGame(game, canvas.width, canvas.height);
        if (game.isGameOver) {
          backgroundSound.current?.pause();
          gameOverSound.current?.play().catch(() => {});
          setFinalJumps(game.score);
          goTo("submit");
        }
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // sky
      const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
      sky.addColorStop(0, "#87CEEB");
      sky.addColorStop(1, "#E0F6FF");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // potato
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

      ctx.fillStyle = "#4a2c15";
      POTATO_SPOTS.forEach((spot) => {
        ctx.beginPath();
        ctx.arc(spot.x, spot.y, spot.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // ground
      const groundGradient = ctx.createLinearGradient(0, canvas.height - 40, 0, canvas.height);
      groundGradient.addColorStop(0, "#4CAF50");
      groundGradient.addColorStop(1, "#2E7D32");
      ctx.fillStyle = groundGradient;
      ctx.fillRect(0, canvas.height - 40, canvas.width, 40);

      // score
      ctx.fillStyle = "black";
      ctx.font = "18px Arial";
      ctx.fillText(`Score: ${game.score}`, 20, 30);

      // particles
      particlesRef.current.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.2;
        p.life--;
        ctx.fillStyle = `rgba(139,69,19,${p.life / 30})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      });
      particlesRef.current = particlesRef.current.filter((p) => p.life > 0);

      // smoke
      smokeParticlesRef.current.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy -= 0.02;
        p.life--;
        p.alpha -= 0.01;
        ctx.fillStyle = `rgba(100,100,100,${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      });
      smokeParticlesRef.current = smokeParticlesRef.current.filter(
        (p) => p.life > 0 && p.alpha > 0
      );

      rafId = requestAnimationFrame(loop);
    };

    loop();

    const onMouseMove = (e: MouseEvent) => {
      if (phaseRef.current !== "playing") return;
      const game = gameRef.current;
      if (game.isGameOver) return;

      const potato = game.potato;
      const dx = e.clientX - potato.x;
      const dy = e.clientY - potato.y;
      const now = Date.now();
      if (now - lastJumpRef.current < JUMP_COOLDOWN_MS) return;
      if (Math.hypot(dx, dy) >= JUMP_RADIUS) return;

      handleJump(game);
      if (jumpSound.current) {
        jumpSound.current.currentTime = 0;
        jumpSound.current.play().catch(() => {});
      }
      lastJumpRef.current = now;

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

    window.addEventListener("mousemove", onMouseMove);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, [goTo]);

  // Fresh round: used by both Start and PLAY AGAIN, so a replay is identical to
  // a first game. Resets score, potato, gravity, particles, jump cooldown,
  // sounds and the previous submission. The pending countdown timeout (if any)
  // is cleared by the countdown effect's cleanup; the animation loop keeps
  // running and simply picks up the new game state.
  const startRound = useCallback(() => {
    gameRef.current = createGame();
    particlesRef.current = [];
    smokeParticlesRef.current = [];
    lastJumpRef.current = 0;

    for (const sound of [backgroundSound.current, gameOverSound.current]) {
      if (sound) {
        sound.pause();
        sound.currentTime = 0;
      }
    }

    setSubmission(null);
    setFinalJumps(0);
    setCountdown(COUNTDOWN_FROM);
    goTo("countdown");
  }, [goTo]);

  const handleSubmitted = useCallback(
    (result: SubmitScoreResult) => {
      setSubmission(result);
      goTo("leaderboard");
    },
    [goTo]
  );

  const handleSkip = useCallback(() => goTo("leaderboard"), [goTo]);

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={canvasSize.width}
        height={canvasSize.height}
        style={{ display: "block" }}
      />

      {phase === "menu" && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            backgroundImage: "url('/images/hotPotato.jpg')",
            backgroundSize: "cover",
            backgroundPosition: "center",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <h1
            style={{
              fontSize: "64px",
              marginBottom: "30px",
              color: "#fff",
              textShadow: "2px 2px 8px #000",
            }}
          >
            Hot Potato
          </h1>
          <button
            onClick={startRound}
            style={{
              fontSize: "24px",
              padding: "15px 30px",
              cursor: "pointer",
              backgroundColor: "rgba(255, 112, 67, 0.8)",
              border: "none",
              borderRadius: "10px",
              color: "white",
              boxShadow: "2px 2px 5px rgba(0,0,0,0.3)",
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
            font: "60px Arial",
            pointerEvents: "none",
          }}
        >
          {countdown}
        </div>
      )}

      {phase === "submit" && (
        <ScoreForm jumps={finalJumps} onSubmitted={handleSubmitted} onSkip={handleSkip} />
      )}

      {phase === "leaderboard" && (
        <Leaderboard player={submission} jumps={finalJumps} onPlayAgain={startRound} />
      )}
    </div>
  );
}
