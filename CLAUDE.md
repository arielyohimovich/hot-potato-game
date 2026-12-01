# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

"Hot Potato": a browser game in React 19 + TypeScript + Vite, with a global leaderboard backed by an Express + PostgreSQL API in `server/`. A potato falls under gravity, and the player keeps it in the air by moving the mouse near it (no click needed). Each jump adds a point and raises gravity. The game ends when the potato reaches the ground. The player then submits a name and email, and the score is saved to Postgres. The leaderboard shows the top 12 players, each with their best score.

## Commands

Root (frontend + orchestration):
- `npm run dev`: Vite dev server only (the leaderboard shows its error state without the API)
- `npm run dev:all`: Vite + API together via `concurrently`. If the API exits (e.g. no `server/.env`), Vite keeps running
- `npm run dev:mobile`: same, but Vite runs with `--host` so a phone on the same network can open it. `/api` is still proxied to the API on this machine
- `npm run build`: frontend type-check (`tsc -b`) + production build to `dist/`
- `npm run build:server` / `npm run build:all`: compile the API to `server/dist/` / build both
- `npm run lint`: ESLint for both `src/` (browser + React rules) and `server/` (Node rules)
- `npm run db:migrate`: apply `server/db/schema.sql` to `DATABASE_URL` (idempotent)

`server/` has its own `package.json` and `node_modules`. Run `npm install --prefix server` after cloning. Its scripts: `dev` (`tsx watch`), `build`, `start` (`node dist/index.js`), `db:migrate`, `typecheck`.

There is no test framework. The frontend `tsconfig.app.json` is strict, with `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` (use `import type` for type-only imports) and `erasableSyntaxOnly` (no enums, namespaces or parameter properties). The server uses `module: NodeNext`, so relative imports in `server/src` must end in `.js`.

## Configuration

- `server/.env` (gitignored; template in `server/.env.example`) holds `DATABASE_URL` (Neon pooled connection string with `?sslmode=require`, or a local Postgres URL), `PORT` (default 3001), `CORS_ORIGIN` and `TRUST_PROXY`. It is loaded with Node's built-in `process.loadEnvFile()` in `server/src/env.ts`, not dotenv. The server exits at startup if `DATABASE_URL` is missing.
- In dev, `vite.config.ts` proxies `/api` to `localhost:3001`, so the browser makes same-origin requests and CORS is not used. In production, the frontend reads `VITE_API_URL` (typed in `src/vite-env.d.ts`) and the API must list the frontend origin in `CORS_ORIGIN`.
- The browser never talks to the database. Only `server/` holds the connection string.
- **Deployment:** Render's free plan, both services defined in `render.yaml` (a Blueprint).
  - `hot-potato-game-api` is a Node web service with `rootDir: server`. Its build is `npm ci --include=dev && npm run build`: `--include=dev` is required because `NODE_ENV=production` would otherwise skip TypeScript. Its health check is `/api/health`.
  - `hot-potato-game` is a static site serving `dist/`, with an SPA rewrite to `/index.html`.
  - Secrets and URLs (`DATABASE_URL`, `CORS_ORIGIN`, `VITE_API_URL`) are `sync: false`, so they are entered in the dashboard and never in the file. Never put a secret in `render.yaml`.
  - `VITE_API_URL` is baked in at build time.
  - The free API sleeps when idle. `useIsSlow()` (`src/components/useIsSlow.ts`) switches the leaderboard and form loading text to "Waking up the server…" after 4 s. The fetch timeout is 60 s.

## Architecture

### Frontend
- **`src/game/`**: pure, framework-free game logic (`createGame`, `updateGame`, `handleJump`, physics). These functions mutate the `GameState` object they receive instead of returning a new one.
- **World units (`src/game/world.ts`)**: all game positions and physics use world units, never screen pixels, so difficulty is the same on every screen.
  - The world is always `WORLD_HEIGHT` (720) units tall. Its width follows the screen's aspect ratio, limited to 405–1280 units.
  - `computeViewport()` maps the world to the screen. Narrow screens get extra sky above (the world is anchored to the bottom); ultrawide screens get shaded side walls.
  - Pointer coordinates must go through `screenToWorld()` before they're compared with the potato's position.
- **Fixed physics rate**: `updateGame` advances exactly one step of `STEP_MS` (1/60 s). The loop in `GameCanvas` steps a fixed number of times per elapsed time, so 120Hz displays don't run the game faster. Anything that moves (potato, particles) belongs in `step()`, not `render()`.
- **Sky / weather scenes (`src/game/scenes.ts`, `src/game/sky.ts`)**: every `JUMPS_PER_SCENE` (5) jumps the scene advances (Day → Night → Storm → After the rain → Blazing sun → Day …). The scene is computed from the score by `sceneIndexForScore()`.
  - **Visual only.** Physics never reads the scene, so difficulty is the same in every scene (leaderboard fairness). Keep it that way.
  - **Data-driven.** `SCENES` is a list of numbers per scene: sky, ground and cloud colors, plus layer strengths from 0 to 1 (stars, moon, sun/sunHeight/sunSize/sunRays, clouds, rain, rainbow, haze, lightning, potatoOutline, puffLight), plus the HUD text color and shadow. To add or reorder scenes, edit that list. A new *kind* of layer means a new `SceneVisuals` field (the `satisfies Record<…>` key sets fail to compile until it's listed), a drawing step in `drawSky()`, and a value for it in every scene.
  - **Transitions.** `stepSky()` (called from the fixed `step()`) crossfades *every* value from what's on screen to the new scene over 1.5 s with smoothstep. Clouds slide in and out because their position depends on the `clouds` coverage, and the sun rises or sets with `sunHeight`. A change mid-fade starts from the current blend.
  - **Drawing.** `drawSky()` draws in screen space, behind the potato. The order is: sky gradient, stars, moon, sun, rainbow, clouds, lightning wash (sky only), heat haze, ultrawide side walls, ground, then rain and splashes. Rain is drawn *behind* the potato on purpose. Dark scenes add a light rim to the potato (`potatoOutline`) and lighter puffs (`sky.dustColor` / `sky.smokeColor`). The HUD uses `SCENES[…].hud`, and the `.hud-score` class fades its color.
  - **Performance.** Stars (120), clouds (8), raindrops (220, or 80 with reduced motion) and splashes (24) are pools created once in `createSky()` and reused. Positions are fractions of the screen. Nothing is allocated per frame: gradients and color strings are rebuilt only while a fade runs or after a resize, glows are unit-radius gradients positioned with transforms, and opacity uses `globalAlpha` instead of `rgba()` strings.
  - **Reduced motion.** `prefers-reduced-motion` is watched live through `setReducedMotion()`. With it on, scene changes are instant, stars don't twinkle, haze and sun rays don't move, rain is lighter and slower with no splashes, and there's no lightning. Lightning is otherwise a soft wash (at most 15% white over the sky) at least 6 s apart. Don't add hard flashes.
  - The sky state lives in `useState(() => createSky(…))`, a stable object that is listed in the loop effect's dependencies without ever restarting it. `startRound()` calls `resetSky()`, so PLAY AGAIN snaps back to the first scene.
  - **Dev only:** `?scene=<id>` (`day`, `night`, `storm`, `rainbow`, `sun`) or `?scene=<1-5>` starts the cycle at that scene (`START_SCENE` in `GameCanvas`). It's guarded by `import.meta.env.DEV`, so production builds ignore it. It's temporary; remove it once the scenes are signed off.
- **`src/components/GameCanvas.tsx`**: owns the round lifecycle as a single `phase`: `menu → countdown → playing → submit → leaderboard`, and PLAY AGAIN goes back to `countdown`. "Save my score" on an unsaved leaderboard goes back to `submit`.
  - `phase` is React state for rendering. `phaseRef` mirrors it for the animation loop and mouse handler, which are set up once in a single effect and never restart. Always change the phase through `goTo()`, which updates both. Don't add state to that effect's dependencies: re-running it restarts the loop, and a restart without cancelling is the old stacked-loop bug.
  - Mutable per-frame data (game state, particles, audio, jump cooldown, viewport) lives in refs. The HUD score is React state, updated only when a jump happens.
  - Canvas sizing: a `ResizeObserver` on `.game-root` sets the backing size to CSS size × `devicePixelRatio`, capped at 2. Sizing is not React state, so resizing doesn't re-render.
  - Input uses pointer events on the `<canvas>` only, so taps on buttons and cards never reach it.
    - Mouse jumps by hovering within `JUMP_RADIUS`; clicks do nothing. This is the original desktop behavior; keep it.
    - Touch and pen jump by tapping within `TOUCH_JUMP_RADIUS` (1.5× the mouse radius).
    - Touch deliberately requires a tap near the potato, not anywhere, so phone and desktop players compete fairly on the shared leaderboard.
  - Audio unlocks on mouse `pointerdown`, touch `pointerup` or `keydown`. iOS doesn't count a touch `pointerdown` as a user gesture.
  - `startRound()` is the only way a round begins (used by both Start and PLAY AGAIN). It resets the game state, particles, cooldown, sky scene, sounds, the previous submission and the form's name/email. Add any new per-round state there.
  - The countdown uses one `setTimeout` per tick, keyed on `[phase, countdown]`, so the effect cleanup cancels pending ticks.
- **Responsive rules**:
  - `index.html` sets `viewport-fit=cover`; UI stays inside `env(safe-area-inset-*)` using the `SAFE_*` constants in `ui.ts`. Zoom is not disabled in the meta tag (accessibility); the canvas blocks it with `touch-action: none` (`index.css`).
  - Sizes use `clamp()`.
  - Inputs stay at 16px or larger, so iOS doesn't zoom in on focus.
  - Anything tappable is at least `TOUCH_TARGET` (44px) tall.
  - Cards scroll inside themselves on short screens. The leaderboard keeps PLAY AGAIN in a footer pinned to the card's bottom (`stickyCardFooterStyle`).
  - Leaderboard names use `table-layout: fixed`, an ellipsis, and `dir="auto"` so right-to-left names are shortened at their end.
- **`ScoreForm.tsx` / `Leaderboard.tsx`**: the overlay cards. They share inline styles from `ui.ts` (the cream/orange look). The form validates on the client, blocks double submits with a ref, and offers "Skip to leaderboard" if saving fails. The leaderboard has loading, error + retry, and empty states. It highlights the row whose `id` matches the player's best game id, and if that row isn't in the top 12, shows the player's rank below the table.
  - **Skipping the save.** The Game over card has a small solid orange "PLAY AGAIN" button (`cornerButtonStyle`) pinned to its top-left corner, inside the card padding. Despite the label, it goes `submit → leaderboard` without saving or validating (disabled while a submit is in flight); the actual replay is the leaderboard's PLAY AGAIN. Its aria-label, "Play again (view leaderboard without saving)", contains the visible text. Below 600px wide the text is hidden and a white replay icon shows instead (`.corner-label` / `.corner-icon` in `index.css`), a 44×44 button that never collides with the title; the title row is 44px tall so the text below clears the button.
  - With no submission (`player === null`), the leaderboard shows "This round: X jumps (not saved)", highlights no row, and adds a "Save my score" link above PLAY AGAIN that goes back to `submit`. The round's score is `finalJumps`; the name and email live in `GameCanvas` state (not in `ScoreForm`) so they survive the round trip.
- **`src/api/leaderboard.ts`**: `fetch` wrappers. Every failure (network, timeout, non-2xx) becomes an `ApiError`, so UI code only needs one `catch`.
- `App.tsx` renders `GameCanvas` directly. `src/pages/GamePage.tsx` is not used.

### Server (`server/`)
- `src/index.ts`: Express 5 app, the JSON body limit, CORS, a JSON 404 for `/api/*`, and an error handler. Express 5 forwards rejected async handlers to the error handler, so routes don't need try/catch.
- `src/routes/scores.ts`: `POST /api/scores` (rate-limited to 5/min per IP) and `GET /api/leaderboard` (top 12). `GET /api/health` lives in `index.ts`.
- `src/queries.ts`: all SQL, as commented constants, always run with `$n` parameters. `RANKED_BEST_SCORES` is a shared CTE (`DISTINCT ON (email)` for each player's best game, then `ROW_NUMBER()` to rank them). Both the leaderboard and the player's rank lookup use it, so their ranking rules can't drift apart. BIGINT ids come back from `pg` as strings; ranks are cast `::int`.
- `db/schema.sql`: the `scores` table. It keeps one row per submitted game (full history); the leaderboard is computed from it. A player is identified by email, stored lowercased; the server normalizes it, and a CHECK constraint enforces it. The index `(email, jumps DESC, created_at, id)` matches the DISTINCT ON ordering. Ranking order: jumps desc, then earliest `created_at`, then `id`.

### Invariants
- Emails are stored but never returned by any endpoint. Don't add `email` to a SELECT list that reaches a response.
- Validation rules are duplicated in `src/shared/validation.ts` (client, for instant feedback) and `server/src/validation.ts` (the source of truth), and backed by CHECK constraints in `schema.sql`. Change all three together. Name lengths are counted in Unicode code points (`Array.from`), to match Postgres `char_length`.
- Score validation is only a bounds check (an integer from 0 to 10000) plus the rate limit. Recording games on the server, to prove a score is real, is a planned separate feature.

Static assets are served from `public/` by absolute path (`/sounds/*.wav`, `/images/hotPotato.jpg`). Audio is unlocked on the first `mousedown` or `touchstart`, to satisfy browser autoplay rules.

Some code comments are in Hebrew.
