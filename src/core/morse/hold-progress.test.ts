import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeHoldProgress } from './hold-progress';

// Feature: switch-input, Property 2: Hold progress is a clamped ratio and is monotonic
// Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8
describe('Property 2: Hold progress is a clamped ratio and is monotonic', () => {
  const startArb = fc.double({ min: -1e9, max: 1e9, noNaN: true });
  const deltaArb = fc.double({ min: 0, max: 1e9, noNaN: true });
  const limitArb = fc.double({ min: 1e-3, max: 1e6, noNaN: true });
  const badLimitArb = fc.oneof(
    fc.double({ min: -1e6, max: 0, noNaN: true }),
    fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
  );

  it('matches min(1, elapsed / limit) and isDash = elapsed >= limit', () => {
    fc.assert(
      fc.property(startArb, deltaArb, limitArb, (start, delta, limit) => {
        const current = start + delta;
        const elapsed = current - start;
        const result = computeHoldProgress(start, current, limit);
        expect(result.holdProgress).toBe(Math.min(1, elapsed / limit));
        expect(result.isDash).toBe(elapsed >= limit);
        expect(result.holdProgress).toBeGreaterThanOrEqual(0);
        expect(result.holdProgress).toBeLessThanOrEqual(1);
      }),
      { numRuns: 200 },
    );
  });

  it('never decreases for a later current time, and isDash never turns back to false', () => {
    fc.assert(
      fc.property(startArb, deltaArb, deltaArb, limitArb, (start, d1, d2, limit) => {
        const earlier = computeHoldProgress(start, start + d1, limit);
        const later = computeHoldProgress(start, start + d1 + d2, limit);
        expect(later.holdProgress).toBeGreaterThanOrEqual(earlier.holdProgress);
        if (earlier.isDash) {
          expect(later.isDash).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('gives 0 and false without throwing when current is before start', () => {
    fc.assert(
      fc.property(
        startArb,
        fc.double({ min: 1e-3, max: 1e9, noNaN: true }),
        limitArb,
        (start, gap, limit) => {
          const current = start - gap;
          fc.pre(current < start);
          expect(() => computeHoldProgress(start, current, limit)).not.toThrow();
          expect(computeHoldProgress(start, current, limit)).toEqual({
            holdProgress: 0,
            isDash: false,
          });
        },
      ),
      { numRuns: 200 },
    );
  });

  it('gives 0 and false without throwing when the limit is zero, negative, or not finite', () => {
    fc.assert(
      fc.property(startArb, deltaArb, badLimitArb, (start, delta, limit) => {
        const current = start + delta;
        expect(() => computeHoldProgress(start, current, limit)).not.toThrow();
        expect(computeHoldProgress(start, current, limit)).toEqual({
          holdProgress: 0,
          isDash: false,
        });
      }),
      { numRuns: 200 },
    );
  });
});

describe('computeHoldProgress', () => {
  it('gives 1 and isDash true when elapsed equals the limit', () => {
    expect(computeHoldProgress(1000, 1400, 400)).toEqual({ holdProgress: 1, isDash: true });
  });

  it('is not a dash one ms under the limit', () => {
    const result = computeHoldProgress(1000, 1399, 400);
    expect(result.isDash).toBe(false);
    expect(result.holdProgress).toBeCloseTo(399 / 400);
  });

  it('gives exactly 1 when elapsed is above the limit', () => {
    expect(computeHoldProgress(0, 5000, 400)).toEqual({ holdProgress: 1, isDash: true });
  });

  it('gives 0 at the moment of press', () => {
    expect(computeHoldProgress(500, 500, 400)).toEqual({ holdProgress: 0, isDash: false });
  });

  it('gives 0 and false when the current time is earlier than the press start', () => {
    expect(computeHoldProgress(1000, 999, 400)).toEqual({ holdProgress: 0, isDash: false });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'gives 0 and false for dash limit %s without throwing',
    (limit) => {
      expect(() => computeHoldProgress(0, 1000, limit)).not.toThrow();
      expect(computeHoldProgress(0, 1000, limit)).toEqual({ holdProgress: 0, isDash: false });
    },
  );
});
