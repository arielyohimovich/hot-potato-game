import type { GameState } from "./types";
import { applyGravity, jump } from "./physics";

export function createGame(): GameState {
  return {
    potato: { x: 200, y: 50, velocityX: 0, velocityY: 0, rotation: 0 },
    gravity: 0.6,
    score: 0,
    isGameOver: false,
  };
}

// Advances the game by ONE fixed physics step (see STEP_MS in world.ts).
// Sizes are in world units, not screen pixels.
export function updateGame(state: GameState, worldWidth: number, worldHeight: number) {
  if (state.isGameOver) return;

  applyGravity(state.potato, state.gravity, worldWidth);

  // Game Over – פגיעה ברצפה
  if (state.potato.y >= worldHeight - 20) {
    state.isGameOver = true;
    state.potato.y = worldHeight - 20;
  }
}

export function handleJump(state: GameState) {
  if (state.isGameOver) return;

  jump(state.potato, 12);
  state.score++;
  state.gravity += 0.02; // יותר קשה בכל קפיצה
}