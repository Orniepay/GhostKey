import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_RECENT_PRESSES,
  applyAdaptiveStep,
  computeDriftBand,
  isOutlierPress,
  median,
  type RecentPresses,
} from './adaptive-timing';
import type { TimingSettings } from './timing-settings';

const settings = (dashLimitMs: number, minimumPressMs = 30): TimingSettings => ({
  dashLimitMs,
  letterGapMs: 1500,
  minimumPressMs,
});

describe('computeDriftBand', () => {
  it('is 300..600 for a calibrated limit of 400', () => {
    expect(computeDriftBand(400, 30)).toEqual({ lowerMs: 300, upperMs: 600 });
  });

  it('collapses to the single upper value for a very large Minimum_Press', () => {
    expect(computeDriftBand(400, 200)).toEqual({ lowerMs: 400, upperMs: 600 });
    expect(computeDriftBand(150, 200)).toEqual({ lowerMs: 225, upperMs: 225 });
  });
});

describe('isOutlierPress', () => {
  it('treats 401 ms against a 400 ms limit as normal and 1201 ms as an outlier', () => {
    expect(isOutlierPress(401, 400)).toBe(false);
    expect(isOutlierPress(1200, 400)).toBe(false);
    expect(isOutlierPress(1201, 400)).toBe(true);
  });
});

describe('median', () => {
  it('sorts a copy and takes the middle value', () => {
    const input = [5, 1, 3];
    expect(median(input)).toBe(3);
    expect(input).toEqual([5, 1, 3]);
  });

  it('averages the two middle values for an even count', () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('applyAdaptiveStep', () => {
  const full: RecentPresses = { taps: [100, 100, 100], holds: [900, 900, 900] };

  it('moves from 400 toward a 500 target by exactly 20 ms', () => {
    const result = applyAdaptiveStep(full, 100, false, settings(400), 400);
    expect(result.dashLimitMs).toBe(420);
    const result2 = applyAdaptiveStep(
      { taps: [200, 200, 200], holds: [800, 800, 800] },
      200,
      false,
      settings(400),
      400,
    );
    expect(result2.dashLimitMs).toBe(420);
  });

  it('moves down by the step when the midpoint is below the limit', () => {
    const recent: RecentPresses = { taps: [100, 100, 100], holds: [500, 500, 500] };
    expect(applyAdaptiveStep(recent, 100, false, settings(400), 400).dashLimitMs).toBe(380);
  });

  it('leaves windows and limit unchanged for an outlier', () => {
    const result = applyAdaptiveStep(full, 1201, true, settings(400), 400);
    expect(result.recentPresses).toBe(full);
    expect(result.dashLimitMs).toBe(400);
  });

  it('keeps only the 10 most recent entries', () => {
    const recent: RecentPresses = { taps: [], holds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
    const result = applyAdaptiveStep(recent, 11, true, settings(400), 400);
    expect(result.recentPresses.holds).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('does not move with fewer than 3 taps or holds', () => {
    const result = applyAdaptiveStep(EMPTY_RECENT_PRESSES, 100, false, settings(400), 400);
    expect(result.dashLimitMs).toBe(400);
    expect(result.recentPresses.taps).toEqual([100]);
  });

  it('does not move when the median tap is not shorter than the median hold', () => {
    const recent: RecentPresses = { taps: [500, 500, 500], holds: [300, 300, 300] };
    expect(applyAdaptiveStep(recent, 500, false, settings(400), 400).dashLimitMs).toBe(400);
  });

  it('does not move when the midpoint equals the limit', () => {
    const recent: RecentPresses = { taps: [200, 200, 200], holds: [600, 600, 600] };
    expect(applyAdaptiveStep(recent, 200, false, settings(400), 400).dashLimitMs).toBe(400);
  });

  it('sets the flag at both band edges and clears it inside', () => {
    expect(applyAdaptiveStep(EMPTY_RECENT_PRESSES, 100, false, settings(300), 400).recalibrationFlag).toBe(true);
    expect(applyAdaptiveStep(EMPTY_RECENT_PRESSES, 100, false, settings(600), 400).recalibrationFlag).toBe(true);
    expect(applyAdaptiveStep(EMPTY_RECENT_PRESSES, 100, false, settings(450), 400).recalibrationFlag).toBe(false);
  });

  it('still computes the flag for an outlier press', () => {
    expect(applyAdaptiveStep(full, 5000, true, settings(600), 400).recalibrationFlag).toBe(true);
    expect(applyAdaptiveStep(full, 5000, true, settings(450), 400).recalibrationFlag).toBe(false);
  });

  it('clamps the target into the drift band', () => {
    // midpoint 1050 is above the band (300..600), so the target is clamped to 600.
    const recent: RecentPresses = { taps: [100, 100, 100], holds: [2000, 2000, 2000] };
    expect(applyAdaptiveStep(recent, 100, false, settings(590), 400).dashLimitMs).toBe(600);
  });
});

// Local generators. Shared ones come in task 8.1.
const dashLimitArb = fc.integer({ min: 150, max: 1500 });
const NUM_RUNS = 200;

function flagFor(dashLimitMs: number, calibratedMs: number, minimumPressMs: number): boolean {
  const band = computeDriftBand(calibratedMs, minimumPressMs);
  return dashLimitMs === band.lowerMs || dashLimitMs === band.upperMs;
}

describe('applyAdaptiveStep no-move conditions', () => {
  // Feature: switch-input, Property 11: Adaptive move does not happen below the sample floor or without a clear order
  // Validates: Requirements 8.2, 8.3, 8.4
  it('keeps the Dash_Limit when a window has fewer than 3 entries after the update', () => {
    fc.assert(
      fc.property(
        dashLimitArb,
        dashLimitArb,
        fc.boolean(),
        fc.boolean(),
        fc.nat(),
        fc.array(fc.nat(), { minLength: 0, maxLength: 10 }),
        fc.array(fc.nat(), { minLength: 0, maxLength: 2 }),
        (dashLimitMs, calibratedMs, shortIsTaps, pressIntoShort, pressSeed, longRaw, shortRaw) => {
          const maxShort = pressIntoShort ? 1 : 2;
          const shortWindow = shortRaw.slice(0, maxShort).map((n) => 30 + (n % (dashLimitMs - 29)));
          const longWindow = longRaw.map((n) => 30 + (n % (2 * dashLimitMs)));
          const recent: RecentPresses = shortIsTaps
            ? { taps: shortWindow, holds: longWindow }
            : { taps: longWindow, holds: shortWindow };
          const pressIsDash = pressIntoShort ? !shortIsTaps : shortIsTaps;
          const durationMs = 30 + (pressSeed % (2 * dashLimitMs));

          const result = applyAdaptiveStep(recent, durationMs, pressIsDash, settings(dashLimitMs), calibratedMs);

          expect(Math.min(result.recentPresses.taps.length, result.recentPresses.holds.length)).toBeLessThan(3);
          expect(result.dashLimitMs).toBe(dashLimitMs);
          expect(result.recalibrationFlag).toBe(flagFor(dashLimitMs, calibratedMs, 30));
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: switch-input, Property 11: Adaptive move does not happen below the sample floor or without a clear order
  // Validates: Requirements 8.2, 8.3, 8.4
  it('keeps the Dash_Limit when the median tap is not shorter than the median hold', () => {
    fc.assert(
      fc.property(
        dashLimitArb,
        dashLimitArb,
        fc.integer({ min: 30, max: 1500 }),
        fc.boolean(),
        fc.nat(),
        fc.array(fc.nat(), { minLength: 3, maxLength: 10 }),
        fc.array(fc.nat(), { minLength: 3, maxLength: 10 }),
        (dashLimitMs, calibratedMs, pivot, pressIsDash, pressSeed, tapRaw, holdRaw) => {
          const m = Math.min(pivot, 3 * dashLimitMs);
          const span = 3 * dashLimitMs - m + 1;
          // Every tap is >= m and every hold is <= m, so the medians are never in the right order.
          const taps = tapRaw.map((n) => m + (n % span));
          const holds = holdRaw.map((n) => 30 + (n % (m - 29)));
          const durationMs = pressIsDash ? 30 + (pressSeed % (m - 29)) : m + (pressSeed % span);
          const recent: RecentPresses = { taps, holds };

          const result = applyAdaptiveStep(recent, durationMs, pressIsDash, settings(dashLimitMs), calibratedMs);

          expect(result.recentPresses.taps.length).toBeGreaterThanOrEqual(3);
          expect(result.recentPresses.holds.length).toBeGreaterThanOrEqual(3);
          expect(median(result.recentPresses.taps)).toBeGreaterThanOrEqual(median(result.recentPresses.holds));
          expect(result.dashLimitMs).toBe(dashLimitMs);
          expect(result.recalibrationFlag).toBe(flagFor(dashLimitMs, calibratedMs, 30));
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: switch-input, Property 11: Adaptive move does not happen below the sample floor or without a clear order
  // Validates: Requirements 8.2, 8.3, 8.4
  it('stores nothing and keeps the Dash_Limit for an outlier press, even with a clear order', () => {
    fc.assert(
      fc.property(
        dashLimitArb,
        dashLimitArb,
        fc.integer({ min: 1, max: 20000 }),
        fc.array(fc.integer({ min: 30, max: 200 }), { minLength: 0, maxLength: 10 }),
        fc.array(fc.integer({ min: 600, max: 3000 }), { minLength: 0, maxLength: 10 }),
        (dashLimitMs, calibratedMs, extra, taps, holds) => {
          const durationMs = 3 * dashLimitMs + extra;
          expect(isOutlierPress(durationMs, dashLimitMs)).toBe(true);
          const recent: RecentPresses = { taps, holds };

          const result = applyAdaptiveStep(recent, durationMs, true, settings(dashLimitMs), calibratedMs);

          expect(result.recentPresses.taps).toEqual(taps);
          expect(result.recentPresses.holds).toEqual(holds);
          expect(result.dashLimitMs).toBe(dashLimitMs);
          expect(result.recalibrationFlag).toBe(flagFor(dashLimitMs, calibratedMs, 30));
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('applyAdaptiveStep bounded, directional moves', () => {
  // Feature: switch-input, Property 12: Adaptive move is bounded, directional, and never overshoots
  // Validates: Requirements 8.5, 8.6
  it('moves at most 5% toward the clamped target, never past the midpoint or the target', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 150, max: 1500 }),
        fc.integer({ min: 30, max: 75 }),
        fc.nat(),
        fc.nat(),
        fc.boolean(),
        fc.nat(),
        fc.array(fc.nat(), { minLength: 3, maxLength: 10 }),
        fc.array(fc.nat(), { minLength: 3, maxLength: 10 }),
        (calibratedMs, minimumPressMs, startSeed, pivotSeed, pressIsDash, pressSeed, tapRaw, holdRaw) => {
          const band = computeDriftBand(calibratedMs, minimumPressMs);
          const oldLimit = band.lowerMs + (startSeed % (band.upperMs - band.lowerMs + 1));

          // Every tap is <= m and every hold is > m, so a move can apply.
          const maxPivot = Math.min(3 * oldLimit - 1, 2900);
          const m = 30 + (pivotSeed % (maxPivot - 29));
          const recent: RecentPresses = {
            taps: tapRaw.map((n) => 30 + (n % (m - 29))),
            holds: holdRaw.map((n) => m + 1 + (n % (3000 - m))),
          };
          const durationMs = pressIsDash
            ? m + 1 + (pressSeed % (3 * oldLimit - m))
            : 30 + (pressSeed % (m - 29));

          const result = applyAdaptiveStep(
            recent,
            durationMs,
            pressIsDash,
            settings(oldLimit, minimumPressMs),
            calibratedMs,
          );

          const medianTap = median(result.recentPresses.taps);
          const medianHold = median(result.recentPresses.holds);
          fc.pre(medianTap < medianHold);

          const midpoint = (medianTap + medianHold) / 2;
          const rawTarget = midpoint > oldLimit ? Math.floor(midpoint) : Math.ceil(midpoint);
          const target = Math.min(band.upperMs, Math.max(band.lowerMs, rawTarget));
          const newLimit = result.dashLimitMs;
          const change = Math.abs(newLimit - oldLimit);

          expect(Number.isInteger(newLimit)).toBe(true);
          expect(change).toBeLessThanOrEqual(Math.floor(oldLimit * 0.05));

          if (midpoint > oldLimit) {
            expect(newLimit).toBeGreaterThanOrEqual(oldLimit);
            expect(newLimit).toBeLessThanOrEqual(midpoint);
          } else if (midpoint < oldLimit) {
            expect(newLimit).toBeLessThanOrEqual(oldLimit);
            expect(newLimit).toBeGreaterThanOrEqual(midpoint);
          } else {
            expect(newLimit).toBe(oldLimit);
          }

          if (target > oldLimit) {
            expect(newLimit).toBeGreaterThanOrEqual(oldLimit);
            expect(newLimit).toBeLessThanOrEqual(target);
          } else if (target < oldLimit) {
            expect(newLimit).toBeLessThanOrEqual(oldLimit);
            expect(newLimit).toBeGreaterThanOrEqual(target);
          } else {
            expect(newLimit).toBe(oldLimit);
          }

          if (Math.abs(target - oldLimit) >= 1) {
            expect(change).toBeGreaterThanOrEqual(1);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('applyAdaptiveStep drift band containment', () => {
  const calibratedArb = fc.integer({ min: 150, max: 3000 });
  const minimumPressArb = fc.integer({ min: 30, max: 75 });
  const pressMsArb = fc.integer({ min: 30, max: 3000 });
  const recentArb: fc.Arbitrary<RecentPresses> = fc.record({
    taps: fc.array(pressMsArb, { minLength: 0, maxLength: 10 }),
    holds: fc.array(pressMsArb, { minLength: 0, maxLength: 10 }),
  });
  const durationArb = fc.integer({ min: 1, max: 9000 });

  // Feature: switch-input, Property 13: Adaptive moves stay inside the drift band and above the minimum-press floor
  // Validates: Requirements 8.7, 8.8
  it('keeps a Dash_Limit that starts inside the band inside the band, above the floor, and in 150..3000', () => {
    fc.assert(
      fc.property(
        calibratedArb,
        minimumPressArb,
        fc.constantFrom('lower', 'upper', 'any'),
        fc.nat(),
        recentArb,
        durationArb,
        fc.boolean(),
        (calibratedMs, minimumPressMs, where, seed, recent, durationMs, isDash) => {
          const band = computeDriftBand(calibratedMs, minimumPressMs);
          const oldLimit =
            where === 'lower'
              ? band.lowerMs
              : where === 'upper'
                ? band.upperMs
                : band.lowerMs + (seed % (band.upperMs - band.lowerMs + 1));

          const result = applyAdaptiveStep(
            recent,
            durationMs,
            isDash,
            settings(oldLimit, minimumPressMs),
            calibratedMs,
          );

          expect(result.dashLimitMs).toBeGreaterThanOrEqual(band.lowerMs);
          expect(result.dashLimitMs).toBeLessThanOrEqual(band.upperMs);
          expect(result.dashLimitMs).toBeGreaterThanOrEqual(2 * minimumPressMs);
          expect(result.dashLimitMs).toBeGreaterThanOrEqual(150);
          expect(result.dashLimitMs).toBeLessThanOrEqual(3000);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: switch-input, Property 13: Adaptive moves stay inside the drift band and above the minimum-press floor
  // Validates: Requirements 8.7, 8.8
  it('moves a Dash_Limit that starts outside the band toward the clamped target, never away or past', () => {
    fc.assert(
      fc.property(
        calibratedArb,
        minimumPressArb,
        fc.boolean(),
        fc.nat(),
        recentArb,
        durationArb,
        fc.boolean(),
        (calibratedMs, minimumPressMs, startBelow, seed, recent, durationMs, isDash) => {
          const band = computeDriftBand(calibratedMs, minimumPressMs);
          const oldLimit = startBelow
            ? 1 + (seed % (band.lowerMs - 1))
            : band.upperMs + 1 + (seed % 5000);

          const result = applyAdaptiveStep(
            recent,
            durationMs,
            isDash,
            settings(oldLimit, minimumPressMs),
            calibratedMs,
          );

          const newLimit = result.dashLimitMs;
          const after = result.recentPresses;
          const canMove =
            !isOutlierPress(durationMs, oldLimit) &&
            after.taps.length >= 3 &&
            after.holds.length >= 3 &&
            median(after.taps) < median(after.holds);

          if (!canMove) {
            expect(newLimit).toBe(oldLimit);
            return;
          }

          const midpoint = (median(after.taps) + median(after.holds)) / 2;
          if (midpoint === oldLimit) {
            expect(newLimit).toBe(oldLimit);
            return;
          }
          const rawTarget = midpoint > oldLimit ? Math.floor(midpoint) : Math.ceil(midpoint);
          const target = Math.min(band.upperMs, Math.max(band.lowerMs, rawTarget));

          if (target > oldLimit) {
            expect(newLimit).toBeGreaterThanOrEqual(oldLimit);
            expect(newLimit).toBeLessThanOrEqual(target);
          } else if (target < oldLimit) {
            expect(newLimit).toBeLessThanOrEqual(oldLimit);
            expect(newLimit).toBeGreaterThanOrEqual(target);
          } else {
            expect(newLimit).toBe(oldLimit);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('applyAdaptiveStep sequences of classified presses', () => {
  const calibratedArb = fc.integer({ min: 150, max: 3000 });
  const minimumPressArb = fc.integer({ min: 30, max: 75 });

  function startLimit(calibratedMs: number, minimumPressMs: number, seed: number): number {
    const band = computeDriftBand(calibratedMs, minimumPressMs);
    return band.lowerMs + (seed % (band.upperMs - band.lowerMs + 1));
  }

  // Feature: switch-input, Property 15: Repeated identical presses converge and stay bounded
  // Validates: Requirements 8.14, 8.15, 8.16, 8.17
  it('keeps every step small, directional, inside the band, whole-millisecond, with windows of at most 10', () => {
    fc.assert(
      fc.property(
        calibratedArb,
        minimumPressArb,
        fc.nat(),
        fc.array(fc.tuple(fc.nat(), fc.nat()), { minLength: 1, maxLength: 80 }),
        (calibratedMs, minimumPressMs, startSeed, steps) => {
          const band = computeDriftBand(calibratedMs, minimumPressMs);
          let limit = startLimit(calibratedMs, minimumPressMs, startSeed);
          let recent: RecentPresses = EMPTY_RECENT_PRESSES;

          for (const [durationSeed, biasSeed] of steps) {
            // Mix short and long presses so both windows fill and the limit moves.
            const durationMs =
              biasSeed % 2 === 0
                ? 30 + (durationSeed % Math.max(1, limit - 30))
                : limit + (durationSeed % (2 * limit + 1));
            const isDash = durationMs >= limit;
            const oldLimit = limit;

            const result = applyAdaptiveStep(
              recent,
              durationMs,
              isDash,
              settings(oldLimit, minimumPressMs),
              calibratedMs,
            );
            const newLimit = result.dashLimitMs;
            const after = result.recentPresses;

            expect(Number.isInteger(newLimit)).toBe(true);
            expect(Math.abs(newLimit - oldLimit)).toBeLessThanOrEqual(Math.floor(oldLimit * 0.05));
            expect(newLimit).toBeGreaterThanOrEqual(band.lowerMs);
            expect(newLimit).toBeLessThanOrEqual(band.upperMs);
            expect(newLimit).toBeGreaterThanOrEqual(2 * minimumPressMs);
            expect(after.taps.length).toBeLessThanOrEqual(10);
            expect(after.holds.length).toBeLessThanOrEqual(10);

            const canMove =
              !isOutlierPress(durationMs, oldLimit) &&
              after.taps.length >= 3 &&
              after.holds.length >= 3 &&
              median(after.taps) < median(after.holds);
            if (!canMove) {
              expect(newLimit).toBe(oldLimit);
            } else {
              const midpoint = (median(after.taps) + median(after.holds)) / 2;
              if (midpoint > oldLimit) {
                expect(newLimit).toBeGreaterThanOrEqual(oldLimit);
                expect(newLimit).toBeLessThanOrEqual(midpoint);
              } else if (midpoint < oldLimit) {
                expect(newLimit).toBeLessThanOrEqual(oldLimit);
                expect(newLimit).toBeGreaterThanOrEqual(midpoint);
              } else {
                expect(newLimit).toBe(oldLimit);
              }
            }

            limit = newLimit;
            recent = after;
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: switch-input, Property 15: Repeated identical presses converge and stay bounded
  // Validates: Requirements 8.14, 8.15, 8.16, 8.17
  it('reaches the clamped whole-millisecond target and stays there when the same Tap and Hold repeat', () => {
    fc.assert(
      fc.property(
        calibratedArb,
        minimumPressArb,
        fc.nat(),
        fc.nat(),
        fc.nat(),
        (calibratedMs, minimumPressMs, startSeed, tapSeed, holdSeed) => {
          const band = computeDriftBand(calibratedMs, minimumPressMs);
          // Neither press is an outlier at any limit the band allows.
          const holdMax = Math.min(3000, 3 * band.lowerMs);
          const tapMs = 30 + (tapSeed % (holdMax - 30));
          const holdMs = tapMs + 1 + (holdSeed % (holdMax - tapMs));
          const midpoint = (tapMs + holdMs) / 2;

          let limit = startLimit(calibratedMs, minimumPressMs, startSeed);
          let recent: RecentPresses = EMPTY_RECENT_PRESSES;
          const press = (durationMs: number, isDash: boolean): void => {
            const result = applyAdaptiveStep(
              recent,
              durationMs,
              isDash,
              settings(limit, minimumPressMs),
              calibratedMs,
            );
            limit = result.dashLimitMs;
            recent = result.recentPresses;
            expect(recent.taps.length).toBeLessThanOrEqual(10);
            expect(recent.holds.length).toBeLessThanOrEqual(10);
            expect(Number.isInteger(limit)).toBe(true);
          };

          // At least 5% (>= 7 ms) per step, and at most 3000 ms to travel, so 600 pairs is plenty.
          for (let i = 0; i < 600; i++) {
            press(tapMs, false);
            press(holdMs, true);
          }

          const settled = limit;
          const rawTarget = midpoint > settled ? Math.floor(midpoint) : Math.ceil(midpoint);
          const target = Math.min(band.upperMs, Math.max(band.lowerMs, rawTarget));
          expect(settled).toBe(target);

          for (let i = 0; i < 10; i++) {
            press(tapMs, false);
            press(holdMs, true);
            expect(limit).toBe(settled);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
    // About 1200 steps per run; takes ~2.7 s alone, over 5 s under parallel load.
  }, 60_000);
});
