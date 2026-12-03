// Timing settings for switch input: defaults, ranges and clamping.
// Pure functions only. No UI, no browser code.

export interface TimingSettings {
  /** Whole number, 150 to 3000, and at least 2 * minimumPressMs. */
  readonly dashLimitMs: number;
  /** 500 to 10000. */
  readonly letterGapMs: number;
  /** 0 to 200, and at most half of dashLimitMs. */
  readonly minimumPressMs: number;
}

export const DEFAULT_TIMING_SETTINGS: TimingSettings = {
  dashLimitMs: 800,
  letterGapMs: 1500,
  minimumPressMs: 30,
};

/** Rounds to the nearest whole number. A value halfway between rounds up. */
export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Returns a complete, valid TimingSettings. Applies the steps in this order:
 * Dash_Limit, then Letter_Gap, then Minimum_Press (limited by the Dash_Limit).
 * Missing, non-finite or non-number fields use the default. Never throws.
 */
export function clampTimingSettings(input: Partial<TimingSettings>): TimingSettings {
  const source: Partial<Record<keyof TimingSettings, unknown>> =
    typeof input === 'object' && input !== null ? input : {};

  const dashLimitMs = clampRange(
    roundHalfUp(finiteOr(source.dashLimitMs, DEFAULT_TIMING_SETTINGS.dashLimitMs)),
    150,
    3000,
  );
  const letterGapMs = clampRange(
    finiteOr(source.letterGapMs, DEFAULT_TIMING_SETTINGS.letterGapMs),
    500,
    10000,
  );
  const minimumPressMs = Math.min(
    clampRange(finiteOr(source.minimumPressMs, DEFAULT_TIMING_SETTINGS.minimumPressMs), 0, 200),
    Math.floor(dashLimitMs / 2),
  );

  return { dashLimitMs, letterGapMs, minimumPressMs };
}
