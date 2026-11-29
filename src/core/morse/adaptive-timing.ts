// Adaptive timing for 1-switch input: recent press windows, drift band and the
// small step that moves the Dash_Limit. Pure functions only. No UI, no browser code.

import { roundHalfUp, type TimingSettings } from './timing-settings';

export interface RecentPresses {
  /** Durations in ms, oldest first, at most 10. */
  readonly taps: readonly number[];
  /** Durations in ms, oldest first, at most 10. */
  readonly holds: readonly number[];
}

export const EMPTY_RECENT_PRESSES: RecentPresses = { taps: [], holds: [] };

export interface DriftBand {
  readonly lowerMs: number;
  /** A single-value band has lowerMs === upperMs. */
  readonly upperMs: number;
}

const WINDOW_SIZE = 10;
const MIN_SAMPLES = 3;

export function computeDriftBand(
  calibratedDashLimitMs: number,
  minimumPressMs: number,
): DriftBand {
  const lower = Math.max(roundHalfUp(0.75 * calibratedDashLimitMs), 150, 2 * minimumPressMs);
  const upper = Math.min(roundHalfUp(1.5 * calibratedDashLimitMs), 3000);
  return lower > upper ? { lowerMs: upper, upperMs: upper } : { lowerMs: lower, upperMs: upper };
}

/** A press longer than 3 times the Dash_Limit from before any move. */
export function isOutlierPress(durationMs: number, dashLimitMsBeforeMove: number): boolean {
  return durationMs > 3 * dashLimitMsBeforeMove;
}

/** Median of the values in any order. An even count averages the two middle values. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface AdaptiveStepResult {
  readonly recentPresses: RecentPresses;
  readonly dashLimitMs: number;
  readonly recalibrationFlag: boolean;
}

function nextDashLimit(recent: RecentPresses, dashLimitMs: number, band: DriftBand): number {
  if (recent.taps.length < MIN_SAMPLES || recent.holds.length < MIN_SAMPLES) return dashLimitMs;

  const medianTap = median(recent.taps);
  const medianHold = median(recent.holds);
  if (medianTap >= medianHold) return dashLimitMs;

  const midpoint = (medianTap + medianHold) / 2;
  if (midpoint === dashLimitMs) return dashLimitMs;

  const rawTarget = midpoint > dashLimitMs ? Math.floor(midpoint) : Math.ceil(midpoint);
  const target = Math.min(band.upperMs, Math.max(band.lowerMs, rawTarget));

  const distance = Math.abs(target - dashLimitMs);
  const step = Math.min(distance, Math.floor(dashLimitMs * 0.05));
  return target > dashLimitMs ? dashLimitMs + step : dashLimitMs - step;
}

/**
 * Applies Requirement 8 to one classified press in 1-switch mode while calibrated.
 * `isDash` is the classification already made with the pre-move dashLimitMs.
 */
export function applyAdaptiveStep(
  recentPresses: RecentPresses,
  durationMs: number,
  isDash: boolean,
  settings: TimingSettings,
  calibratedDashLimitMs: number,
): AdaptiveStepResult {
  const band = computeDriftBand(calibratedDashLimitMs, settings.minimumPressMs);

  let recent = recentPresses;
  let dashLimitMs = settings.dashLimitMs;

  if (!isOutlierPress(durationMs, settings.dashLimitMs)) {
    recent = isDash
      ? { taps: recentPresses.taps, holds: [...recentPresses.holds, durationMs].slice(-WINDOW_SIZE) }
      : { taps: [...recentPresses.taps, durationMs].slice(-WINDOW_SIZE), holds: recentPresses.holds };
    dashLimitMs = nextDashLimit(recent, dashLimitMs, band);
  }

  const recalibrationFlag = dashLimitMs === band.lowerMs || dashLimitMs === band.upperMs;
  return { recentPresses: recent, dashLimitMs, recalibrationFlag };
}
