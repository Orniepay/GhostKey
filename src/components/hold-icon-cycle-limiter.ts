/**
 * Pure reducer for the hold icon's lit state.
 *
 * - Limits visible dark-to-lit changes to MAX_CYCLES in any trailing
 *   WINDOW_MS window. A press that would add a fourth is merged: the icon
 *   stays as it is, and lights later, once the window has room.
 * - Tracks the Ghost_Glow, which lasts GHOST_GLOW_MS after a dash release
 *   and ends at once on a new press.
 *
 * No React, no browser code, no clock: every function takes timestamps (ms).
 */

export const MAX_CYCLES = 3;
export const WINDOW_MS = 1000;
export const GHOST_GLOW_MS = 500;

export interface CycleLimiterState {
  /** Times of the visible dark-to-lit changes still inside the window. */
  readonly litStarts: readonly number[];
  /** True while the icon is visibly lit. */
  readonly lit: boolean;
  /** True while the switch is held down. */
  readonly pressed: boolean;
  /** True when a press was merged and the icon is still waiting to light. */
  readonly pendingLit: boolean;
  /** When the Ghost_Glow ends, or null when there is none. */
  readonly glowUntil: number | null;
}

export type CycleLimiterEvent =
  | { readonly type: 'press'; readonly at: number }
  | { readonly type: 'release'; readonly at: number; readonly wasDash: boolean }
  | { readonly type: 'tick'; readonly at: number };

export const initialCycleLimiterState: CycleLimiterState = {
  litStarts: [],
  lit: false,
  pressed: false,
  pendingLit: false,
  glowUntil: null,
};

function recent(litStarts: readonly number[], now: number): number[] {
  return litStarts.filter((t) => now - t < WINDOW_MS && t <= now);
}

/** Would lighting at `now` make more than MAX_CYCLES changes in the window? */
export function wouldExceedCycleLimit(state: CycleLimiterState, now: number): boolean {
  return recent(state.litStarts, now).length >= MAX_CYCLES;
}

/** Earliest time a merged light-up may show, or null if it can show at `now`. */
export function nextLitAllowedAt(state: CycleLimiterState, now: number): number | null {
  const starts = recent(state.litStarts, now);
  if (starts.length < MAX_CYCLES) return null;
  return Math.min(...starts) + WINDOW_MS;
}

/** True while the Ghost_Glow should still show. */
export function isGhostGlowActive(state: CycleLimiterState, now: number): boolean {
  return state.glowUntil !== null && now < state.glowUntil;
}

function tryLight(state: CycleLimiterState, at: number): CycleLimiterState {
  const starts = recent(state.litStarts, at);
  if (starts.length >= MAX_CYCLES) {
    return { ...state, litStarts: starts, pendingLit: true };
  }
  return { ...state, litStarts: [...starts, at], lit: true, pendingLit: false };
}

export function cycleLimiterReducer(
  state: CycleLimiterState,
  event: CycleLimiterEvent,
): CycleLimiterState {
  switch (event.type) {
    case 'press': {
      if (state.pressed) return state;
      const next: CycleLimiterState = { ...state, pressed: true, glowUntil: null };
      // Already lit: the press continues the same visible cycle.
      if (next.lit) return next;
      return tryLight(next, event.at);
    }
    case 'release': {
      if (!state.pressed) return state;
      return {
        ...state,
        litStarts: recent(state.litStarts, event.at),
        pressed: false,
        lit: false,
        pendingLit: false,
        glowUntil: event.wasDash ? event.at + GHOST_GLOW_MS : state.glowUntil,
      };
    }
    case 'tick': {
      if (state.pressed && state.pendingLit) return tryLight(state, event.at);
      return { ...state, litStarts: recent(state.litStarts, event.at) };
    }
  }
}
