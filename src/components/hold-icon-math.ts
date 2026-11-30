/** Pure math for the hold icon: ring fill and Angel_Piece position and opacity. */

export interface AngelPieceOpacityState {
  readonly held: boolean;
  readonly halloween: boolean;
  readonly reducedMotion: boolean;
}

function clampUnit(p: number): number {
  if (!Number.isFinite(p)) return 0;
  return Math.min(1, Math.max(0, p));
}

/** Fraction of the ring that is filled, from 0 to 1. */
export function ringFraction(holdProgress: number): number {
  return clampUnit(holdProgress);
}

/** Angel_Piece position as a fraction of its travel, from 0 to 1. */
export function angelPieceOffset(holdProgress: number): number {
  return clampUnit(holdProgress);
}

/** 1 only while held, in Halloween mode, with motion allowed, and before the dash limit. */
export function angelPieceOpacity(
  holdProgress: number,
  { held, halloween, reducedMotion }: AngelPieceOpacityState,
): 0 | 1 {
  return held && halloween && !reducedMotion && clampUnit(holdProgress) < 1 ? 1 : 0;
}
