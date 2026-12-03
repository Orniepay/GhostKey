/** Pure math for the hold icon: ring fill, Angel_Piece frame, and Angel_Piece opacity. */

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

/**
 * Which Angel_Piece frame to draw, from 0 (the start, above the pumpkin's head) to
 * frameCount - 1 (the bottom of the pumpkin). The hold is split into equal parts, one per
 * frame: with 4 frames, progress below 0.25 is frame 0, 0.25 up to 0.5 is frame 1,
 * 0.5 up to 0.75 is frame 2, and 0.75 up to and including 1 is frame 3.
 * A frameCount that is not a whole number of at least 1 counts as 1.
 */
export function angelFrame(holdProgress: number, frameCount: number): number {
  const count = validFrameCount(frameCount);
  return Math.min(count - 1, Math.floor(clampUnit(holdProgress) * count));
}

function validFrameCount(frameCount: number): number {
  return Number.isInteger(frameCount) && frameCount >= 1 ? frameCount : 1;
}

/** Two neighbouring Angel_Piece frames and how far the fade from one to the other has gone. */
export interface AngelFrameBlend {
  /** The frame that is fading out, or the only frame shown when `mix` is 0. */
  readonly from: number;
  /** The frame that is fading in. The same as `from` when no fade is running. */
  readonly to: number;
  /** How far the fade has gone, from 0 (only `from`) up to but not including 1. */
  readonly mix: number;
}

/**
 * The Angel_Piece frames to draw at a hold progress, so one frame fades into the next instead of
 * jumping. The hold is split into equal parts as in `angelFrame`. Around each boundary between two
 * parts, the frames fade into each other over `fadeWidth` of one part: half of it before the
 * boundary and half after. Away from the boundaries one frame shows alone. A `fadeWidth` outside
 * 0 to 1 is clamped, and a non-finite one counts as 0 (no fade).
 */
export function angelFrameBlend(
  holdProgress: number,
  frameCount: number,
  fadeWidth: number,
): AngelFrameBlend {
  const count = validFrameCount(frameCount);
  const width = Number.isFinite(fadeWidth) ? Math.min(1, Math.max(0, fadeWidth)) : 0;
  const position = clampUnit(holdProgress) * count;
  const boundary = Math.round(position);
  if (width > 0 && boundary >= 1 && boundary <= count - 1 && Math.abs(position - boundary) < width / 2) {
    return { from: boundary - 1, to: boundary, mix: (position - (boundary - width / 2)) / width };
  }
  const frame = Math.min(count - 1, Math.floor(position));
  return { from: frame, to: frame, mix: 0 };
}

/** 1 only while held, in Halloween mode, with motion allowed, and before the dash limit. */
export function angelPieceOpacity(
  holdProgress: number,
  { held, halloween, reducedMotion }: AngelPieceOpacityState,
): 0 | 1 {
  return held && halloween && !reducedMotion && clampUnit(holdProgress) < 1 ? 1 : 0;
}
