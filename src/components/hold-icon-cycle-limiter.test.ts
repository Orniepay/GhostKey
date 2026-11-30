import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pressReleaseTimestamps } from '../test-support/main-screen-arbitraries';
import {
  GHOST_GLOW_MS,
  MAX_CYCLES,
  WINDOW_MS,
  cycleLimiterReducer,
  initialCycleLimiterState,
  isGhostGlowActive,
  nextLitAllowedAt,
  wouldExceedCycleLimit,
  type CycleLimiterEvent,
  type CycleLimiterState,
} from './hold-icon-cycle-limiter';

function run(events: CycleLimiterEvent[], from = initialCycleLimiterState): CycleLimiterState {
  return events.reduce(cycleLimiterReducer, from);
}

const press = (at: number): CycleLimiterEvent => ({ type: 'press', at });
const release = (at: number, wasDash = false): CycleLimiterEvent => ({
  type: 'release',
  at,
  wasDash,
});
const tick = (at: number): CycleLimiterEvent => ({ type: 'tick', at });

describe('cycle limit', () => {
  it('allows three cycles in a second and merges the fourth', () => {
    const three = run([press(0), release(50), press(100), release(150), press(200), release(250)]);
    expect(three.litStarts).toEqual([0, 100, 200]);
    expect(wouldExceedCycleLimit(three, 300)).toBe(true);

    const fourth = run([press(300)], three);
    expect(fourth.lit).toBe(false);
    expect(fourth.pendingLit).toBe(true);
    expect(fourth.litStarts).toEqual([0, 100, 200]);
  });

  it('lights the merged press once the window has room', () => {
    const three = run([press(0), release(50), press(100), release(150), press(200), release(250)]);
    const merged = run([press(300)], three);
    expect(nextLitAllowedAt(merged, 300)).toBe(1000);
    expect(run([tick(999)], merged).lit).toBe(false);
    const lit = run([tick(1000)], merged);
    expect(lit.lit).toBe(true);
    expect(lit.litStarts).toEqual([100, 200, 1000]);
  });

  it('slides the window so a later cycle is allowed', () => {
    const three = run([press(0), release(50), press(100), release(150), press(200), release(250)]);
    expect(wouldExceedCycleLimit(three, 999)).toBe(true);
    expect(wouldExceedCycleLimit(three, 1000)).toBe(false);
    const next = run([press(1000)], three);
    expect(next.lit).toBe(true);
    expect(next.pendingLit).toBe(false);
  });

  it('ignores a repeated press while held', () => {
    const held = run([press(0)]);
    expect(run([press(10)], held)).toBe(held);
  });
});

describe('Ghost_Glow', () => {
  it('lasts 500 ms after a dash release', () => {
    const s = run([press(0), release(1000, true)]);
    expect(isGhostGlowActive(s, 1000)).toBe(true);
    expect(isGhostGlowActive(s, 1000 + GHOST_GLOW_MS - 1)).toBe(true);
    expect(isGhostGlowActive(s, 1000 + GHOST_GLOW_MS)).toBe(false);
  });

  it('does not start after a dot release', () => {
    expect(isGhostGlowActive(run([press(0), release(100, false)]), 100)).toBe(false);
  });

  it('ends at once on a new press', () => {
    const s = run([press(0), release(1000, true), press(1100)]);
    expect(isGhostGlowActive(s, 1100)).toBe(false);
  });
});

// Short gaps and holds, so many presses land inside one 1000 ms window.
const denseTimestamps = fc
  .array(fc.tuple(fc.integer({ min: 0, max: 300 }), fc.integer({ min: 0, max: 300 })), {
    maxLength: 40,
  })
  .map((pairs) => {
    const pressMs: number[] = [];
    const releaseMs: number[] = [];
    let now = 0;
    for (const [gap, hold] of pairs) {
      now += gap;
      pressMs.push(now);
      now += hold;
      releaseMs.push(now);
    }
    return { pressMs, releaseMs };
  });

/** Press/release events in order, with tick events merged in by time (ticks after events on ties). */
function buildEvents(
  pressMs: readonly number[],
  releaseMs: readonly number[],
  tickOffsets: readonly number[],
  wasDash: readonly boolean[],
): CycleLimiterEvent[] {
  const base: CycleLimiterEvent[] = [];
  pressMs.forEach((at, i) => {
    base.push(press(at));
    base.push(release(releaseMs[i], wasDash[i % wasDash.length] ?? false));
  });
  const last = base.length > 0 ? base[base.length - 1].at : 0;
  const ticks = tickOffsets.map((o) => tick(o % (last + 3000)));
  const tagged = [...base.map((e, i) => ({ e, order: i })), ...ticks.map((e, i) => ({ e, order: base.length + i }))];
  tagged.sort((a, b) => a.e.at - b.e.at || a.order - b.order);
  return tagged.map((x) => x.e);
}

describe('Property 9: lit-state visual cycles never exceed 3 per 1000 ms window', () => {
  // Feature: main-screen, Property 9: Lit-state visual cycles never exceed 3 per 1000 ms window
  // Validates: Requirements 3.4, 7.3
  it('has at most 3 visible dark-to-lit changes in any sliding 1000 ms window', () => {
    fc.assert(
      fc.property(
        fc.oneof(pressReleaseTimestamps, denseTimestamps),
        fc.array(fc.integer({ min: 0, max: 20000 }), { maxLength: 60 }),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 5 }),
        ({ pressMs, releaseMs }, tickOffsets, wasDash) => {
          const events = buildEvents(pressMs, releaseMs, tickOffsets, wasDash);
          for (let i = 1; i < events.length; i++) {
            expect(events[i].at).toBeGreaterThanOrEqual(events[i - 1].at);
          }
          const changes: number[] = [];
          let state = initialCycleLimiterState;
          for (const event of events) {
            const next = cycleLimiterReducer(state, event);
            if (!state.lit && next.lit) changes.push(event.at);
            state = next;
          }
          // Any MAX_CYCLES + 1 consecutive changes must span at least one full window.
          for (let i = 0; i + MAX_CYCLES < changes.length; i++) {
            expect(changes[i + MAX_CYCLES] - changes[i]).toBeGreaterThanOrEqual(WINDOW_MS);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});