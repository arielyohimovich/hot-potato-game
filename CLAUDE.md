# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

"Hot Potato": a browser game in React 19 + TypeScript + Vite. A potato falls under gravity, and the player keeps it in the air by moving the mouse near it (no click needed). Each jump adds a point and raises gravity. The game ends when the potato reaches the ground. After that, the player enters a name and email, and the result goes on a top-10 leaderboard that lives only in memory.

## Commands

- `npm run dev`: Vite dev server with HMR
- `npm run build`: type-check (`tsc -b`) then production build to `dist/`
- `npm run lint`: ESLint (flat config in `eslint.config.js`; typescript-eslint, react-hooks, react-refresh)
- `npm run preview`: serve the production build

There is no test framework. `tsconfig.app.json` is strict, with `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` (use `import type` for type-only imports) and `erasableSyntaxOnly` (no enums, namespaces or parameter properties).

## Architecture

The code has two layers:

- **`src/game/`**: pure, framework-free game logic. `types.ts` defines `GameState`, `Potato` and the particle types. `physics.ts` handles gravity, wall bounce, rotation and the randomized jump impulse. `Game.ts` holds the state transitions (`createGame`, `updateGame`, `handleJump`). These functions mutate the `GameState` object they receive instead of returning a new one.
- **`src/components/GameCanvas.tsx`**: everything else, in one component. It covers:
  - the `requestAnimationFrame` render loop that draws the sky, potato, ground, score, countdown and particles on a full-window `<canvas>`
  - mouse-proximity jump detection (80px radius, 200ms cooldown)
  - the audio
  - the start screen, countdown, game-over form and leaderboard, as absolutely positioned overlays with inline styles

`App.tsx` renders `GameCanvas` directly. `src/pages/GamePage.tsx` is not used.

State handling in `GameCanvas`:
- Mutable per-frame data (game state, particles, audio elements) is kept in `useRef`, so changing it does not trigger re-renders.
- The game flow uses React state: `hasGameBegun` (countdown running), then `isStarted` (physics running), then `showForm` (game over), then the leaderboard.
- Particle physics (dirt and smoke) runs inside the render loop in the component, not in `src/game/`.
- The render-loop `useEffect` depends on `[hasGameBegun, isStarted, countdown]`, so it is torn down and restarted whenever one of these changes. Its cleanup must cancel the current `requestAnimationFrame` id. Otherwise loops stack up and `updateGame` runs several times per frame.

Static assets are served from `public/` by absolute path (`/sounds/*.wav`, `/images/hotPotato.jpg`). Audio is unlocked on the first `mousedown` or `touchstart`, to satisfy browser autoplay rules.

Some code comments are in Hebrew.
