// Hold progress for the on-screen halo. Pure: the caller passes every timestamp.

export interface HoldProgressResult {
  /** 0 to 1: how far the held press is toward the dash limit. */
  readonly holdProgress: number;
  /** True once the elapsed time reaches the dash limit. */
  readonly isDash: boolean;
}

const NO_PROGRESS: HoldProgressResult = { holdProgress: 0, isDash: false };

export function computeHoldProgress(
  pressStartMs: number,
  currentTimeMs: number,
  dashLimitMs: number,
): HoldProgressResult {
  if (!Number.isFinite(dashLimitMs) || dashLimitMs <= 0) {
    return NO_PROGRESS;
  }
  if (currentTimeMs < pressStartMs) {
    return NO_PROGRESS;
  }
  const elapsed = currentTimeMs - pressStartMs;
  return {
    holdProgress: Math.min(1, elapsed / dashLimitMs),
    isDash: elapsed >= dashLimitMs,
  };
}
