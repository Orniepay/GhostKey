import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMING_SETTINGS,
  clampTimingSettings,
  roundHalfUp,
  type TimingSettings,
} from './timing-settings';
import { timingSettingsPartial } from './morse-test-arbitraries';

describe('DEFAULT_TIMING_SETTINGS', () => {
  it('has the documented defaults', () => {
    expect(DEFAULT_TIMING_SETTINGS).toEqual({
      dashLimitMs: 400,
      letterGapMs: 1500,
      minimumPressMs: 30,
    });
  });
});

describe('roundHalfUp', () => {
  it('rounds .5 up and others to nearest', () => {
    expect(roundHalfUp(399.5)).toBe(400);
    expect(roundHalfUp(399.4)).toBe(399);
    expect(roundHalfUp(2.5)).toBe(3);
  });
});

describe('clampTimingSettings', () => {
  it('rounds a Dash_Limit of 399.5 to 400', () => {
    expect(clampTimingSettings({ dashLimitMs: 399.5 }).dashLimitMs).toBe(400);
  });

  it('lowers a Minimum_Press above half the Dash_Limit', () => {
    const result = clampTimingSettings({ dashLimitMs: 150, minimumPressMs: 150 });
    expect(result.minimumPressMs).toBe(75);
    expect(clampTimingSettings({ dashLimitMs: 151, minimumPressMs: 100 }).minimumPressMs).toBe(75);
  });

  it('uses the clamped Dash_Limit when limiting Minimum_Press', () => {
    const result = clampTimingSettings({ dashLimitMs: 10, minimumPressMs: 200 });
    expect(result).toEqual({ dashLimitMs: 150, letterGapMs: 1500, minimumPressMs: 75 });
  });

  it('leaves in-range input unchanged', () => {
    const input: TimingSettings = { dashLimitMs: 600, letterGapMs: 2000, minimumPressMs: 50 };
    expect(clampTimingSettings(input)).toEqual(input);
  });

  it('uses defaults for missing fields', () => {
    expect(clampTimingSettings({})).toEqual(DEFAULT_TIMING_SETTINGS);
    expect(clampTimingSettings({ letterGapMs: 2000 })).toEqual({
      ...DEFAULT_TIMING_SETTINGS,
      letterGapMs: 2000,
    });
  });

  it('uses defaults for NaN, Infinity and -Infinity without throwing', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(
        clampTimingSettings({ dashLimitMs: bad, letterGapMs: bad, minimumPressMs: bad }),
      ).toEqual(DEFAULT_TIMING_SETTINGS);
    }
  });

  it('uses defaults for non-number values without throwing', () => {
    const input = { dashLimitMs: '500', letterGapMs: null, minimumPressMs: {} };
    expect(clampTimingSettings(input as unknown as Partial<TimingSettings>)).toEqual(
      DEFAULT_TIMING_SETTINGS,
    );
  });

  it('keeps boundary values', () => {
    expect(clampTimingSettings({ dashLimitMs: 150 }).dashLimitMs).toBe(150);
    expect(clampTimingSettings({ dashLimitMs: 3000 }).dashLimitMs).toBe(3000);
    expect(clampTimingSettings({ letterGapMs: 500 }).letterGapMs).toBe(500);
    expect(clampTimingSettings({ letterGapMs: 10000 }).letterGapMs).toBe(10000);
    expect(clampTimingSettings({ minimumPressMs: 0 }).minimumPressMs).toBe(0);
    expect(clampTimingSettings({ dashLimitMs: 400, minimumPressMs: 200 }).minimumPressMs).toBe(200);
  });

  it('clamps values outside the ranges', () => {
    expect(clampTimingSettings({ dashLimitMs: 149 }).dashLimitMs).toBe(150);
    expect(clampTimingSettings({ dashLimitMs: 3001 }).dashLimitMs).toBe(3000);
    expect(clampTimingSettings({ letterGapMs: 499 }).letterGapMs).toBe(500);
    expect(clampTimingSettings({ letterGapMs: 10001 }).letterGapMs).toBe(10000);
    expect(clampTimingSettings({ minimumPressMs: -5 }).minimumPressMs).toBe(0);
    expect(clampTimingSettings({ dashLimitMs: 3000, minimumPressMs: 201 }).minimumPressMs).toBe(200);
  });
});

// Feature: switch-input, Property 1: Timing settings clamping is total, idempotent, and in range
// Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6
describe('Property 1: Timing settings clamping is total, idempotent, and in range', () => {
  const inRangeInput: fc.Arbitrary<TimingSettings> = fc
    .record({
      dashLimitMs: fc.integer({ min: 150, max: 3000 }),
      letterGapMs: fc.integer({ min: 500, max: 10000 }),
      minimumPressMs: fc.integer({ min: 0, max: 200 }),
    })
    .filter((s) => s.minimumPressMs <= Math.floor(s.dashLimitMs / 2));

  it('never throws, keeps every field in range, and clamping twice equals clamping once', () => {
    fc.assert(
      fc.property(timingSettingsPartial, (input) => {
        const result = clampTimingSettings(input);
        expect(Number.isInteger(result.dashLimitMs)).toBe(true);
        expect(result.dashLimitMs).toBeGreaterThanOrEqual(150);
        expect(result.dashLimitMs).toBeLessThanOrEqual(3000);
        expect(result.letterGapMs).toBeGreaterThanOrEqual(500);
        expect(result.letterGapMs).toBeLessThanOrEqual(10000);
        expect(result.minimumPressMs).toBeGreaterThanOrEqual(0);
        expect(result.minimumPressMs).toBeLessThanOrEqual(200);
        expect(result.minimumPressMs).toBeLessThanOrEqual(result.dashLimitMs / 2);
        expect(clampTimingSettings(result)).toEqual(result);
      }),
      { numRuns: 200 },
    );
  });

  it('returns in-range input unchanged', () => {
    fc.assert(
      fc.property(inRangeInput, (input) => {
        expect(clampTimingSettings(input)).toEqual(input);
      }),
      { numRuns: 200 },
    );
  });
});