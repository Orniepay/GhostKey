import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { angelFrame, angelFrameBlend, angelPieceOpacity, ringFraction } from './hold-icon-math';

const on = { held: true, halloween: true, reducedMotion: false };

describe('angelFrame', () => {
  it('splits the hold into four equal parts, one per frame', () => {
    expect(angelFrame(0, 4)).toBe(0);
    expect(angelFrame(0.24, 4)).toBe(0);
    expect(angelFrame(0.25, 4)).toBe(1);
    expect(angelFrame(0.49, 4)).toBe(1);
    expect(angelFrame(0.5, 4)).toBe(2);
    expect(angelFrame(0.75, 4)).toBe(3);
    expect(angelFrame(0.99, 4)).toBe(3);
  });

  it('stays on the last frame at progress 1 and above', () => {
    expect(angelFrame(1, 4)).toBe(3);
    expect(angelFrame(7, 4)).toBe(3);
  });

  it('gives frame 0 below 0 and for non-finite input', () => {
    expect(angelFrame(-3, 4)).toBe(0);
    expect(angelFrame(NaN, 4)).toBe(0);
    expect(angelFrame(Infinity, 4)).toBe(0);
    expect(angelFrame(-Infinity, 4)).toBe(0);
  });

  it('counts a frame count that is not a whole number of at least 1 as 1', () => {
    for (const count of [0, -2, 2.5, NaN, Infinity]) {
      expect(angelFrame(0.9, count)).toBe(0);
    }
  });
});

describe('angelFrameBlend', () => {
  const blend = (p: number) => angelFrameBlend(p, 4, 0.5);

  it('shows one frame alone away from the boundaries', () => {
    expect(blend(0)).toEqual({ from: 0, to: 0, mix: 0 });
    expect(blend(0.1)).toEqual({ from: 0, to: 0, mix: 0 });
    expect(blend(0.375)).toEqual({ from: 1, to: 1, mix: 0 });
    expect(blend(0.625)).toEqual({ from: 2, to: 2, mix: 0 });
    expect(blend(0.9)).toEqual({ from: 3, to: 3, mix: 0 });
    expect(blend(1)).toEqual({ from: 3, to: 3, mix: 0 });
  });

  it('is half way through the fade exactly at each boundary', () => {
    expect(blend(0.25)).toEqual({ from: 0, to: 1, mix: 0.5 });
    expect(blend(0.5)).toEqual({ from: 1, to: 2, mix: 0.5 });
    expect(blend(0.75)).toEqual({ from: 2, to: 3, mix: 0.5 });
  });

  it('starts the fade a quarter part before the boundary and ends it a quarter part after', () => {
    expect(blend(0.1875)).toEqual({ from: 0, to: 0, mix: 0 });
    const early = blend(0.2);
    expect([early.from, early.to]).toEqual([0, 1]);
    expect(early.mix).toBeCloseTo(0.1, 9);
    const late = blend(0.3);
    expect([late.from, late.to]).toEqual([0, 1]);
    expect(late.mix).toBeCloseTo(0.9, 9);
    expect(blend(0.3125)).toEqual({ from: 1, to: 1, mix: 0 });
  });

  it('never fades with a width of 0 or a non-finite width, and gives frame 0 for non-finite progress', () => {
    for (const p of [0, 0.25, 0.5, 0.74, 1]) {
      const frame = angelFrame(p, 4);
      expect(angelFrameBlend(p, 4, 0)).toEqual({ from: frame, to: frame, mix: 0 });
      expect(angelFrameBlend(p, 4, NaN)).toEqual({ from: frame, to: frame, mix: 0 });
    }
    expect(blend(NaN)).toEqual({ from: 0, to: 0, mix: 0 });
    expect(blend(-Infinity)).toEqual({ from: 0, to: 0, mix: 0 });
  });
});

describe('ringFraction', () => {
  it('matches the clamped progress', () => {
    expect(ringFraction(0.25)).toBe(0.25);
    expect(ringFraction(-1)).toBe(0);
    expect(ringFraction(2)).toBe(1);
    expect(ringFraction(NaN)).toBe(0);
  });
});

describe('angelPieceOpacity', () => {
  it('is 1 while held in Halloween mode with motion and progress below 1', () => {
    expect(angelPieceOpacity(0, on)).toBe(1);
    expect(angelPieceOpacity(0.99, on)).toBe(1);
  });

  it('is 0 at progress 1 or more', () => {
    expect(angelPieceOpacity(1, on)).toBe(0);
    expect(angelPieceOpacity(2, on)).toBe(0);
  });

  it('is 0 under reduced motion', () => {
    expect(angelPieceOpacity(0.5, { ...on, reducedMotion: true })).toBe(0);
  });

  it('is 0 in Calm mode', () => {
    expect(angelPieceOpacity(0.5, { ...on, halloween: false })).toBe(0);
  });

  it('is 0 when not held', () => {
    expect(angelPieceOpacity(0.5, { ...on, held: false })).toBe(0);
  });
});

// Feature: main-screen, Property 8: Ring fraction and Angel_Piece frame are clamped and monotonic in Hold_Progress, and the Angel_Piece opacity follows its rule
// Validates: Requirements 4.1, 4.4, 4.5, 4.6, 4.11, 4.12
describe('Property 8: hold icon math', () => {
  const progress = fc.oneof(
    fc.double({ min: -5, max: 5, noNaN: true }),
    fc.constantFrom(NaN, Infinity, -Infinity, 0, 1, -0),
  );
  const state = fc.record({ held: fc.boolean(), halloween: fc.boolean(), reducedMotion: fc.boolean() });

  const frameCount = fc.integer({ min: 1, max: 12 });

  it('ring equals the clamped progress, and the frame is the part of the hold it falls in', () => {
    fc.assert(
      fc.property(progress, frameCount, (p, count) => {
        const expected = Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;
        expect(ringFraction(p)).toBe(expected);
        const frame = angelFrame(p, count);
        expect(Number.isInteger(frame)).toBe(true);
        expect(frame).toBeGreaterThanOrEqual(0);
        expect(frame).toBeLessThanOrEqual(count - 1);
        expect(frame).toBe(Math.min(count - 1, Math.floor(expected * count)));
      }),
      { numRuns: 200 },
    );
  });

  it('ring and frame are monotonic for finite progress', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -5, max: 5, noNaN: true }),
        fc.double({ min: -5, max: 5, noNaN: true }),
        frameCount,
        (a, b, count) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          expect(ringFraction(lo)).toBeLessThanOrEqual(ringFraction(hi));
          expect(angelFrame(lo, count)).toBeLessThanOrEqual(angelFrame(hi, count));
        },
      ),
      { numRuns: 200 },
    );
  });

  it('the fade goes from one frame to the next one, and only forward as progress grows', () => {
    const width = fc.double({ min: 0, max: 1, noNaN: true });
    fc.assert(
      fc.property(progress, progress, frameCount, width, (a, b, count, w) => {
        for (const p of [a, b]) {
          const { from, to, mix } = angelFrameBlend(p, count, w);
          expect(from).toBeGreaterThanOrEqual(0);
          expect(to).toBeLessThanOrEqual(count - 1);
          expect([from, from + 1]).toContain(to);
          expect(mix).toBeGreaterThanOrEqual(0);
          expect(mix).toBeLessThan(1);
          expect(mix === 0).toBe(from === to);
          expect([from, to]).toContain(angelFrame(p, count));
        }
        const [lo, hi] = (Number.isFinite(a) ? a : 0) <= (Number.isFinite(b) ? b : 0) ? [a, b] : [b, a];
        const at = (p: number) => {
          const r = angelFrameBlend(p, count, w);
          return r.from + r.mix;
        };
        expect(at(lo)).toBeLessThanOrEqual(at(hi) + 1e-9);
      }),
      { numRuns: 300 },
    );
  });

  it('opacity is 1 only while held, Halloween, motion allowed, and progress below 1', () => {
    fc.assert(
      fc.property(progress, state, (p, s) => {
        const clamped = Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;
        const expected = s.held && s.halloween && !s.reducedMotion && clamped < 1 ? 1 : 0;
        expect(angelPieceOpacity(p, s)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});