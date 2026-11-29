// Calibration for switch input: turns measured presses and pauses into timing settings.
// Pure functions only. No UI, no browser code.

import { computeDriftBand, isOutlierPress, median, type RecentPresses } from './adaptive-timing';
import { roundHalfUp, type TimingSettings } from './timing-settings';

export interface CalibrationSamples {
  /** Short press durations in ms, oldest first. */
  readonly tapDurationsMs: readonly number[];
  /** Long press durations in ms, oldest first. */
  readonly holdDurationsMs: readonly number[];
  /** Pause durations in ms, oldest first. */
  readonly pauseDurationsMs: readonly number[];
}

export interface CalibrationSuccess {
  readonly kind: 'success';
  readonly timingSettings: TimingSettings;
  readonly calibratedDashLimitMs: number;
  readonly recentPresses: RecentPresses;
  readonly recalibrationFlag: boolean;
}

export interface CalibrationFailure {
  readonly kind: 'failed';
}

export type CalibrationResult = CalibrationSuccess | CalibrationFailure;

const MIN_TAPS = 5;
const MIN_HOLDS = 5;
const WINDOW_SIZE = 10;
const FAILED: CalibrationFailure = { kind: 'failed' };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function allValid(values: readonly number[]): boolean {
  return values.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
}

function seedWindow(values: readonly number[], dashLimitMs: number): readonly number[] {
  return values.filter((v) => !isOutlierPress(v, dashLimitMs)).slice(-WINDOW_SIZE);
}

/**
 * Computes new timing settings from calibration samples. Keeps the current
 * Minimum_Press unchanged. Returns `{ kind: 'failed' }` for any bad input. Never throws.
 */
export function calibrate(
  samples: CalibrationSamples,
  currentSettings: TimingSettings,
  isAnySwitchHeld: boolean,
): CalibrationResult {
  if (isAnySwitchHeld) return FAILED;

  const { tapDurationsMs: taps, holdDurationsMs: holds, pauseDurationsMs: pauses } = samples;
  if (taps.length < MIN_TAPS || holds.length < MIN_HOLDS || pauses.length < 1) return FAILED;
  if (!allValid(taps) || !allValid(holds) || !allValid(pauses)) return FAILED;

  const medianTap = median(taps);
  const medianHold = median(holds);
  if (medianTap >= medianHold) return FAILED;

  const minimumPressMs = currentSettings.minimumPressMs;
  const dashLimitMs = Math.max(
    clamp(roundHalfUp((medianTap + medianHold) / 2), 150, 3000),
    2 * minimumPressMs,
  );
  const letterGapMs = clamp(roundHalfUp(3 * median(pauses)), 500, 10000);

  const band = computeDriftBand(dashLimitMs, minimumPressMs);

  return {
    kind: 'success',
    timingSettings: { dashLimitMs, letterGapMs, minimumPressMs },
    calibratedDashLimitMs: dashLimitMs,
    recentPresses: {
      taps: seedWindow(taps, dashLimitMs),
      holds: seedWindow(holds, dashLimitMs),
    },
    recalibrationFlag: dashLimitMs === band.lowerMs || dashLimitMs === band.upperMs,
  };
}
