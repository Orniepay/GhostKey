import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  calibratedInputState,
  calibrationSamples,
  eventSequenceFor,
  switchMode,
} from './morse-test-arbitraries';
import type { CalibrationCase } from './morse-test-arbitraries';
import { computeDriftBand, median } from './adaptive-timing';
import { calibrate } from './calibration';
import { DEFAULT_TIMING_SETTINGS } from './timing-settings';
import type { SwitchId, SwitchMode } from './switch-input';

const RUNS = { numRuns: 100 };

const VALID_IDS: Readonly<Record<SwitchMode, readonly SwitchId[]>> = {
  'one-switch': ['main'],
  'two-switch': ['dot', 'dash'],
  'three-switch': ['dot', 'dash', 'next'],
};

function allSamples(c: CalibrationCase): readonly number[] {
  return [
    ...c.samples.tapDurationsMs,
    ...c.samples.holdDurationsMs,
    ...c.samples.pauseDurationsMs,
  ];
}

describe('eventSequenceFor', () => {
  // Validates: Requirements 10.3, 10.9
  it.each<SwitchMode>(['one-switch', 'two-switch', 'three-switch'])(
    'gives non-decreasing timestamps, mode-valid Switch_Ids, and no mode-change (%s)',
    (mode) => {
      fc.assert(
        fc.property(eventSequenceFor(mode), (events) => {
          let previous = -Infinity;
          for (const event of events) {
            expect(event.kind).not.toBe('mode-change');
            if (event.kind === 'mode-change') continue;
            expect(Number.isFinite(event.atMs)).toBe(true);
            expect(event.atMs).toBeGreaterThanOrEqual(previous);
            previous = event.atMs;
            if (event.kind === 'press-start' || event.kind === 'press-end') {
              expect(VALID_IDS[mode]).toContain(event.switchId);
            }
          }
        }),
        RUNS,
      );
    },
  );

  it('works for any mode drawn from switchMode', () => {
    fc.assert(
      fc.property(
        switchMode.chain((mode) =>
          eventSequenceFor(mode).map((events) => ({ mode, events })),
        ),
        ({ mode, events }) => {
          for (const event of events) {
            if (event.kind === 'press-start' || event.kind === 'press-end') {
              expect(VALID_IDS[mode]).toContain(event.switchId);
            }
          }
        },
      ),
      RUNS,
    );
  });
});

describe('calibratedInputState', () => {
  // Validates: Requirements 10.3, 10.9
  it('has 3 or more entries per window and a Dash_Limit inside the Drift_Band', () => {
    fc.assert(
      fc.property(calibratedInputState, (state) => {
        expect(state.calibratedFlag).toBe(true);
        expect(state.recentPresses.taps.length).toBeGreaterThanOrEqual(3);
        expect(state.recentPresses.holds.length).toBeGreaterThanOrEqual(3);
        expect(state.calibratedDashLimitMs).not.toBeNull();
        const calibrated = state.calibratedDashLimitMs ?? 0;
        const band = computeDriftBand(calibrated, state.timingSettings.minimumPressMs);
        expect(state.timingSettings.dashLimitMs).toBeGreaterThanOrEqual(band.lowerMs);
        expect(state.timingSettings.dashLimitMs).toBeLessThanOrEqual(band.upperMs);
      }),
      RUNS,
    );
  });
});

describe('calibrationSamples', () => {
  // Validates: Requirements 10.3, 10.9
  it('each variant really violates its stated condition', () => {
    fc.assert(
      fc.property(calibrationSamples, (c) => {
        const { tapDurationsMs: taps, holdDurationsMs: holds, pauseDurationsMs: pauses } =
          c.samples;
        expect(c.anySwitchHeld).toBe(c.violation === 'switch-held');
        switch (c.violation) {
          case null:
            expect(taps.length).toBeGreaterThanOrEqual(5);
            expect(holds.length).toBeGreaterThanOrEqual(5);
            expect(pauses.length).toBeGreaterThan(0);
            expect(allSamples(c).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
            expect(median(taps)).toBeLessThan(median(holds));
            break;
          case 'too-few-taps':
            expect(taps.length).toBeLessThan(5);
            break;
          case 'too-few-holds':
            expect(holds.length).toBeLessThan(5);
            break;
          case 'no-pauses':
            expect(pauses).toHaveLength(0);
            break;
          case 'negative-sample':
            expect(allSamples(c).some((v) => v < 0)).toBe(true);
            break;
          case 'non-finite-sample':
            expect(allSamples(c).some((v) => !Number.isFinite(v))).toBe(true);
            break;
          case 'median-order':
            expect(median(taps)).toBeGreaterThanOrEqual(median(holds));
            break;
          case 'switch-held':
            expect(c.anySwitchHeld).toBe(true);
            expect(taps.length).toBeGreaterThanOrEqual(5);
            expect(holds.length).toBeGreaterThanOrEqual(5);
            expect(pauses.length).toBeGreaterThan(0);
            expect(allSamples(c).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
            expect(median(taps)).toBeLessThan(median(holds));
            break;
        }
      }),
      RUNS,
    );
  });

  it('calibrate accepts non-violating cases and rejects violating ones', () => {
    fc.assert(
      fc.property(calibrationSamples, (c) => {
        const result = calibrate(c.samples, DEFAULT_TIMING_SETTINGS, c.anySwitchHeld);
        expect(result.kind).toBe(c.violation === null ? 'success' : 'failed');
      }),
      RUNS,
    );
  });

  it('produces both valid and violating cases', () => {
    const cases = fc.sample(calibrationSamples, 300);
    expect(cases.some((c) => c.violation === null)).toBe(true);
    expect(cases.some((c) => c.violation !== null)).toBe(true);
  });
});
