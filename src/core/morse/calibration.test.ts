import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { calibrate, type CalibrationSamples, type CalibrationSuccess } from './calibration';
import { DEFAULT_TIMING_SETTINGS, type TimingSettings } from './timing-settings';

const rep = (value: number, count: number): number[] => Array.from({ length: count }, () => value);

const GOOD: CalibrationSamples = {
  tapDurationsMs: rep(100, 5),
  holdDurationsMs: rep(500, 5),
  pauseDurationsMs: [1000],
};

function success(
  samples: CalibrationSamples,
  settings: TimingSettings = DEFAULT_TIMING_SETTINGS,
): CalibrationSuccess {
  const result = calibrate(samples, settings, false);
  if (result.kind !== 'success') throw new Error('expected success');
  return result;
}

describe('calibrate', () => {
  it('computes dash 300 and gap 3000 for the basic example', () => {
    const result = success(GOOD);
    expect(result.timingSettings.dashLimitMs).toBe(300);
    expect(result.timingSettings.letterGapMs).toBe(3000);
    expect(result.calibratedDashLimitMs).toBe(300);
  });

  it('fails when a switch is held', () => {
    expect(calibrate(GOOD, DEFAULT_TIMING_SETTINGS, true)).toEqual({ kind: 'failed' });
  });

  it('fails with fewer than 5 taps', () => {
    const samples = { ...GOOD, tapDurationsMs: rep(100, 4) };
    expect(calibrate(samples, DEFAULT_TIMING_SETTINGS, false).kind).toBe('failed');
  });

  it('fails with fewer than 5 holds', () => {
    const samples = { ...GOOD, holdDurationsMs: rep(500, 4) };
    expect(calibrate(samples, DEFAULT_TIMING_SETTINGS, false).kind).toBe('failed');
  });

  it('fails with no pauses', () => {
    const samples = { ...GOOD, pauseDurationsMs: [] };
    expect(calibrate(samples, DEFAULT_TIMING_SETTINGS, false).kind).toBe('failed');
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('fails with bad sample %s', (bad) => {
    for (const key of ['tapDurationsMs', 'holdDurationsMs', 'pauseDurationsMs'] as const) {
      const samples = { ...GOOD, [key]: [...GOOD[key], bad] };
      expect(calibrate(samples, DEFAULT_TIMING_SETTINGS, false).kind).toBe('failed');
    }
  });

  it('fails when the median tap is not below the median hold', () => {
    const equal = { ...GOOD, tapDurationsMs: rep(500, 5) };
    const above = { ...GOOD, tapDurationsMs: rep(600, 5) };
    expect(calibrate(equal, DEFAULT_TIMING_SETTINGS, false).kind).toBe('failed');
    expect(calibrate(above, DEFAULT_TIMING_SETTINGS, false).kind).toBe('failed');
  });

  it('rounds half up for even-count medians', () => {
    // median tap 100.5 (100, 101), median hold 500, midpoint 300.25 -> 300
    // median pause 1000.5 (1000, 1001) -> 3001.5 -> 3002
    const samples: CalibrationSamples = {
      tapDurationsMs: [100, 100, 100, 101, 101, 101],
      holdDurationsMs: rep(500, 5),
      pauseDurationsMs: [1000, 1001],
    };
    const result = success(samples);
    expect(result.timingSettings.letterGapMs).toBe(3002);
    // midpoint exactly x.5: taps 100, holds 501 -> 300.5 -> 301
    const half = success({ ...GOOD, holdDurationsMs: rep(501, 5) });
    expect(half.timingSettings.dashLimitMs).toBe(301);
  });

  it('clamps dash and gap into their ranges', () => {
    const low = success({
      tapDurationsMs: rep(10, 5),
      holdDurationsMs: rep(20, 5),
      pauseDurationsMs: [10],
    });
    expect(low.timingSettings.dashLimitMs).toBe(150);
    expect(low.timingSettings.letterGapMs).toBe(500);
    const high = success({
      tapDurationsMs: rep(5000, 5),
      holdDurationsMs: rep(9000, 5),
      pauseDurationsMs: [9000],
    });
    expect(high.timingSettings.dashLimitMs).toBe(3000);
    expect(high.timingSettings.letterGapMs).toBe(10000);
  });

  it('raises a low dash limit to 2 * Minimum_Press and keeps Minimum_Press', () => {
    const settings = { ...DEFAULT_TIMING_SETTINGS, minimumPressMs: 200 };
    const samples = { ...GOOD, tapDurationsMs: rep(10, 5), holdDurationsMs: rep(20, 5) };
    const result = success(samples, settings);
    expect(result.timingSettings.dashLimitMs).toBe(400);
    expect(result.timingSettings.minimumPressMs).toBe(200);
  });

  it('keeps Minimum_Press unchanged in the normal case', () => {
    const settings = { ...DEFAULT_TIMING_SETTINGS, minimumPressMs: 75 };
    expect(success(GOOD, settings).timingSettings.minimumPressMs).toBe(75);
  });

  it('drops outliers and keeps the newest 10 when seeding', () => {
    const taps = [...rep(99, 3), ...Array.from({ length: 12 }, (_, i) => 100 + i)];
    const holds = [...rep(500, 6), 5000, 501];
    const result = success({ ...GOOD, tapDurationsMs: taps, holdDurationsMs: holds });
    // median tap 106, median hold 500 -> dash 303; outlier limit 909
    expect(result.recentPresses.taps).toEqual(taps.slice(-10));
    expect(result.recentPresses.holds).toEqual([...rep(500, 6), 501]);
  });

  it('sets the recalibration flag only when dash is at a drift band edge', () => {
    expect(success(GOOD).recalibrationFlag).toBe(false);
    const atFloor = success({
      tapDurationsMs: rep(10, 5),
      holdDurationsMs: rep(20, 5),
      pauseDurationsMs: [1000],
    });
    expect(atFloor.recalibrationFlag).toBe(true);
  });
});

describe('calibrate seeding properties', () => {
  // Feature: switch-input, Property 18: Calibration seeds recent presses from the newest, non-outlier samples
  // Validates: Requirements 7.5, 7.14
  it('seeds each window from the newest non-outlier samples', () => {
    const tapsArb = fc.array(fc.integer({ min: 1, max: 2000 }), { minLength: 5, maxLength: 40 });
    const holdsArb = fc.array(fc.integer({ min: 1, max: 20000 }), { minLength: 5, maxLength: 40 });
    const pausesArb = fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 1, maxLength: 10 });
    fc.assert(
      fc.property(tapsArb, holdsArb, pausesArb, (taps, holds, pauses) => {
        const result = calibrate(
          { tapDurationsMs: taps, holdDurationsMs: holds, pauseDurationsMs: pauses },
          DEFAULT_TIMING_SETTINGS,
          false,
        );
        fc.pre(result.kind === 'success');
        if (result.kind !== 'success') return;
        const limit = 3 * result.timingSettings.dashLimitMs;
        const expected = (values: readonly number[]): number[] =>
          values.filter((v) => !(v > limit)).slice(-10);
        const seeded = result.recentPresses;
        expect(seeded.taps).toEqual(expected(taps));
        expect(seeded.holds).toEqual(expected(holds));
        for (const window of [seeded.taps, seeded.holds]) {
          expect(window.length).toBeLessThanOrEqual(10);
          expect(window.every((v) => v <= limit)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('calibrate order independence', () => {
  // Local generators: a list (sometimes too short, sometimes with bad values) paired with a
  // shuffled copy that has the same values.
  const sampleValue = (max: number): fc.Arbitrary<number> =>
    fc.oneof(
      { weight: 20, arbitrary: fc.integer({ min: 0, max }) },
      { weight: 1, arbitrary: fc.constantFrom(-1, Number.NaN, Number.POSITIVE_INFINITY) },
    );

  const listWithShuffle = (
    max: number,
    minLength: number,
    maxLength: number,
  ): fc.Arbitrary<{ original: number[]; shuffled: number[] }> =>
    fc
      .array(sampleValue(max), { minLength, maxLength })
      .chain((original) =>
        fc
          .shuffledSubarray(original, { minLength: original.length, maxLength: original.length })
          .map((shuffled) => ({ original, shuffled })),
      );

  // Feature: switch-input, Property 19: Calibration is order-independent except for seeding
  // Validates: Requirements 7.11
  it('gives the same result kind, timing settings, and dash limit for shuffled samples', () => {
    fc.assert(
      fc.property(
        listWithShuffle(2000, 0, 30),
        listWithShuffle(20000, 0, 30),
        listWithShuffle(5000, 0, 10),
        (taps, holds, pauses) => {
          const a = calibrate(
            {
              tapDurationsMs: taps.original,
              holdDurationsMs: holds.original,
              pauseDurationsMs: pauses.original,
            },
            DEFAULT_TIMING_SETTINGS,
            false,
          );
          const b = calibrate(
            {
              tapDurationsMs: taps.shuffled,
              holdDurationsMs: holds.shuffled,
              pauseDurationsMs: pauses.shuffled,
            },
            DEFAULT_TIMING_SETTINGS,
            false,
          );
          expect(b.kind).toBe(a.kind);
          if (a.kind === 'success' && b.kind === 'success') {
            expect(b.timingSettings).toEqual(a.timingSettings);
            expect(b.calibratedDashLimitMs).toBe(a.calibratedDashLimitMs);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('covers both success and failure outcomes with the same generators', () => {
    const kinds = new Set<string>();
    fc.assert(
      fc.property(
        listWithShuffle(2000, 0, 30),
        listWithShuffle(20000, 0, 30),
        listWithShuffle(5000, 0, 10),
        (taps, holds, pauses) => {
          kinds.add(
            calibrate(
              {
                tapDurationsMs: taps.original,
                holdDurationsMs: holds.original,
                pauseDurationsMs: pauses.original,
              },
              DEFAULT_TIMING_SETTINGS,
              false,
            ).kind,
          );
        },
      ),
      { numRuns: 300 },
    );
    expect(kinds).toEqual(new Set(['success', 'failed']));
  });
});

describe('calibrate success and failure', () => {
  // Local generators.
  const list = (min: number, max: number, minLength: number, maxLength: number): fc.Arbitrary<number[]> =>
    fc.array(fc.integer({ min, max }), { minLength, maxLength });

  // Every tap is at most 1000 and every hold is at least 1001, so median tap < median hold.
  const validSamples: fc.Arbitrary<CalibrationSamples> = fc.record({
    tapDurationsMs: list(0, 1000, 5, 15),
    holdDurationsMs: list(1001, 20000, 5, 15),
    pauseDurationsMs: list(0, 8000, 1, 6),
  });

  const settingsArb: fc.Arbitrary<TimingSettings> = fc
    .integer({ min: 0, max: 200 })
    .map((minimumPressMs) => ({ dashLimitMs: 3000, letterGapMs: 1500, minimumPressMs }));

  const listKey = fc.constantFrom(
    'tapDurationsMs' as const,
    'holdDurationsMs' as const,
    'pauseDurationsMs' as const,
  );

  // Feature: switch-input, Property 17: Calibration succeeds only with enough valid, well-ordered samples
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12
  it('succeeds with valid, well-ordered samples and sound results', () => {
    fc.assert(
      fc.property(validSamples, settingsArb, (samples, settings) => {
        const result = calibrate(samples, settings, false);
        expect(result.kind).toBe('success');
        if (result.kind !== 'success') return;
        const t = result.timingSettings;
        expect(Number.isInteger(t.dashLimitMs)).toBe(true);
        expect(t.dashLimitMs).toBeGreaterThanOrEqual(150);
        expect(t.dashLimitMs).toBeLessThanOrEqual(3000);
        expect(t.letterGapMs).toBeGreaterThanOrEqual(500);
        expect(t.letterGapMs).toBeLessThanOrEqual(10000);
        expect(t.dashLimitMs).toBeGreaterThanOrEqual(2 * settings.minimumPressMs);
        expect(t.minimumPressMs).toBe(settings.minimumPressMs);
        expect(result.calibratedDashLimitMs).toBe(t.dashLimitMs);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 17: Calibration succeeds only with enough valid, well-ordered samples
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12
  it('fails with too few taps, holds, or pauses', () => {
    fc.assert(
      fc.property(
        validSamples,
        listKey,
        fc.nat({ max: 4 }),
        settingsArb,
        (samples, key, keep, settings) => {
          const limit = key === 'pauseDurationsMs' ? 0 : keep;
          const broken = { ...samples, [key]: samples[key].slice(0, limit) };
          expect(calibrate(broken, settings, false)).toEqual({ kind: 'failed' });
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 17: Calibration succeeds only with enough valid, well-ordered samples
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12
  it('fails when any sample is negative, NaN, or infinite', () => {
    fc.assert(
      fc.property(
        validSamples,
        listKey,
        fc.constantFrom(-1, -500, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
        fc.nat(),
        settingsArb,
        (samples, key, bad, position, settings) => {
          const values = [...samples[key]];
          values.splice(position % (values.length + 1), 0, bad);
          const broken = { ...samples, [key]: values };
          expect(calibrate(broken, settings, false)).toEqual({ kind: 'failed' });
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 17: Calibration succeeds only with enough valid, well-ordered samples
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12
  it('fails when the median tap is not shorter than the median hold', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        list(0, 5000, 5, 15),
        list(0, 5000, 5, 15),
        list(0, 8000, 1, 6),
        settingsArb,
        (boundary, rawTaps, rawHolds, pauses, settings) => {
          // Every tap is at least `boundary` and every hold is at most `boundary`.
          const samples: CalibrationSamples = {
            tapDurationsMs: rawTaps.map((v) => boundary + v),
            holdDurationsMs: rawHolds.map((v) => Math.max(0, boundary - v)),
            pauseDurationsMs: pauses,
          };
          expect(calibrate(samples, settings, false)).toEqual({ kind: 'failed' });
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 17: Calibration succeeds only with enough valid, well-ordered samples
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12
  it('fails when any switch is held, even with valid samples', () => {
    fc.assert(
      fc.property(validSamples, settingsArb, (samples, settings) => {
        expect(calibrate(samples, settings, true)).toEqual({ kind: 'failed' });
      }),
      { numRuns: 100 },
    );
  });
});
