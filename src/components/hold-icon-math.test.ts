import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { angelPieceOffset, angelPieceOpacity, ringFraction } from './hold-icon-math';

const on = { held: true, halloween: true, reducedMotion: false };

describe('angelPieceOffset', () => {
  it('is 0, 0.5 and 1 at progress 0, 0.5 and 1', () => {
    expect(angelPieceOffset(0)).toBe(0);
    expect(angelPieceOffset(0.5)).toBe(0.5);
    expect(angelPieceOffset(1)).toBe(1);
  });

  it('clamps values outside 0 to 1', () => {
    expect(angelPieceOffset(-3)).toBe(0);
    expect(angelPieceOffset(7)).toBe(1);
  });

  it('gives 0 for non-finite input', () => {
    expect(angelPieceOffset(NaN)).toBe(0);
    expect(angelPieceOffset(Infinity)).toBe(0);
    expect(angelPieceOffset(-Infinity)).toBe(0);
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

// Feature: main-screen, Property 8: Ring fraction and Angel_Piece position are clamped and monotonic in Hold_Progress, and the Angel_Piece opacity follows its rule
// Validates: Requirements 4.1, 4.4, 4.5, 4.6, 4.11, 4.12
describe('Property 8: hold icon math', () => {
  const progress = fc.oneof(
    fc.double({ min: -5, max: 5, noNaN: true }),
    fc.constantFrom(NaN, Infinity, -Infinity, 0, 1, -0),
  );
  const state = fc.record({ held: fc.boolean(), halloween: fc.boolean(), reducedMotion: fc.boolean() });

  it('ring and offset are clamped to 0..1 and equal the clamped progress', () => {
    fc.assert(
      fc.property(progress, (p) => {
        const expected = Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;
        expect(ringFraction(p)).toBe(expected);
        expect(angelPieceOffset(p)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  it('ring and offset are monotonic for finite progress', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -5, max: 5, noNaN: true }),
        fc.double({ min: -5, max: 5, noNaN: true }),
        (a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          expect(ringFraction(lo)).toBeLessThanOrEqual(ringFraction(hi));
          expect(angelPieceOffset(lo)).toBeLessThanOrEqual(angelPieceOffset(hi));
        },
      ),
      { numRuns: 200 },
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