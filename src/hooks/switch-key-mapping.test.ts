import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SwitchId, SwitchMode } from '../core/morse/switch-input';
import { anyKey, modeWithHeldSwitches, switchMode } from '../test-support/main-screen-arbitraries';
import { flushHeldSwitches, mapKeyToSwitch } from './switch-key-mapping';

const MODES: readonly SwitchMode[] = ['one-switch', 'two-switch', 'three-switch'];

const TABLE: Record<SwitchMode, ReadonlyArray<readonly [string, SwitchId]>> = {
  'one-switch': [[' ', 'main']],
  'two-switch': [
    ['f', 'dot'],
    ['j', 'dash'],
  ],
  'three-switch': [
    ['f', 'dot'],
    ['j', 'dash'],
    [' ', 'next'],
  ],
};

const ALL_KEYS = [' ', 'f', 'j', 'F', 'J', 'k', 'l', 'K', 'L', 'a', 'Enter'];

describe('mapKeyToSwitch mapping table', () => {
  for (const mode of MODES) {
    for (const [key, switchId] of TABLE[mode]) {
      it(`${mode}: "${key}" down starts ${switchId}`, () => {
        expect(mapKeyToSwitch(mode, key, true, false, false)).toEqual({
          kind: 'press-start',
          switchId,
        });
      });
      it(`${mode}: "${key}" up ends ${switchId} when held`, () => {
        expect(mapKeyToSwitch(mode, key, false, true, false)).toEqual({
          kind: 'press-end',
          switchId,
        });
      });
    }

    it(`${mode}: every key outside the table gives none`, () => {
      const mapped = TABLE[mode].map(([k]) => k);
      for (const key of ALL_KEYS) {
        if (mapped.includes(key.toLowerCase())) continue;
        expect(mapKeyToSwitch(mode, key, true, false, false)).toEqual({ kind: 'none' });
        expect(mapKeyToSwitch(mode, key, false, true, false)).toEqual({ kind: 'none' });
      }
    });
  }

  it('one-switch ignores F and J; two-switch ignores Space', () => {
    expect(mapKeyToSwitch('one-switch', 'f', true, false, false).kind).toBe('none');
    expect(mapKeyToSwitch('one-switch', 'j', true, false, false).kind).toBe('none');
    expect(mapKeyToSwitch('two-switch', ' ', true, false, false).kind).toBe('none');
  });

  it('three-switch uses Space to end the letter', () => {
    expect(mapKeyToSwitch('three-switch', ' ', true, false, false)).toEqual({
      kind: 'press-start',
      switchId: 'next',
    });
  });

  it('the old keys K and L no longer map in any mode', () => {
    for (const mode of MODES) {
      for (const key of ['k', 'K', 'l', 'L']) {
        expect(mapKeyToSwitch(mode, key, true, false, false).kind).toBe('none');
      }
    }
  });
});

describe('mapKeyToSwitch case handling', () => {
  it('matches F and J in upper case (Shift or Caps Lock)', () => {
    expect(mapKeyToSwitch('three-switch', 'F', true, false, false)).toEqual({
      kind: 'press-start',
      switchId: 'dot',
    });
    expect(mapKeyToSwitch('three-switch', 'J', false, true, false)).toEqual({
      kind: 'press-end',
      switchId: 'dash',
    });
  });
});

describe('mapKeyToSwitch modifiers', () => {
  it('returns none for any mapped key with a blocking modifier', () => {
    for (const mode of MODES) {
      for (const [key] of TABLE[mode]) {
        for (const isDown of [true, false]) {
          expect(mapKeyToSwitch(mode, key, isDown, true, true)).toEqual({ kind: 'none' });
          expect(mapKeyToSwitch(mode, key, isDown, false, true)).toEqual({ kind: 'none' });
        }
      }
    }
  });

  it('a blocking modifier wins even for a repeat', () => {
    expect(mapKeyToSwitch('one-switch', ' ', true, false, true)).toEqual({ kind: 'none' });
  });
});

describe('mapKeyToSwitch repeat and release', () => {
  it('ignores a repeat for an already-held switch', () => {
    for (const mode of MODES) {
      for (const [key] of TABLE[mode]) {
        expect(mapKeyToSwitch(mode, key, true, true, false)).toEqual({ kind: 'none' });
      }
    }
  });

  it('ignores a key-down for an already-held switch even without the repeat flag', () => {
    expect(mapKeyToSwitch('one-switch', ' ', true, true, false)).toEqual({ kind: 'none' });
  });

  it('ignores a release for a switch that is not held', () => {
    for (const mode of MODES) {
      for (const [key] of TABLE[mode]) {
        expect(mapKeyToSwitch(mode, key, false, false, false)).toEqual({ kind: 'none' });
      }
    }
  });
});

describe('flushHeldSwitches', () => {
  it('returns an empty list for an empty set', () => {
    expect(flushHeldSwitches(new Set<SwitchId>())).toEqual([]);
  });

  it('returns each held switch once in order main, dot, dash, next', () => {
    const held = new Set<SwitchId>(['next', 'dash', 'main', 'dot']);
    expect(flushHeldSwitches(held)).toEqual(['main', 'dot', 'dash', 'next']);
  });

  it('returns only the held switches, in order', () => {
    expect(flushHeldSwitches(new Set<SwitchId>(['dash', 'dot']))).toEqual(['dot', 'dash']);
  });
});

// Feature: main-screen, Property 1: Key mapping is a pure, total function of mode and key state
// Validates: Requirements 1.1-1.8, 1.16, 1.17
describe('Property 1: mapKeyToSwitch is pure and total', () => {
  /** Independent expectation written from the requirements, not from the implementation. */
  function expected(
    mode: SwitchMode,
    key: string,
    isDown: boolean,
    alreadyHeld: boolean,
    blocked: boolean,
  ) {
    const none = { kind: 'none' } as const;
    if (blocked) return none;
    const row = TABLE[mode].find(([k]) => k === key.toLowerCase());
    if (row === undefined) return none;
    const switchId = row[1];
    if (isDown) return alreadyHeld ? none : { kind: 'press-start', switchId };
    return alreadyHeld ? { kind: 'press-end', switchId } : none;
  }

  it('matches the mapping rules for every input and gives the same answer twice', () => {
    fc.assert(
      fc.property(
        switchMode,
        anyKey,
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (mode, key, isDown, alreadyHeld, blocked) => {
          const first = mapKeyToSwitch(mode, key, isDown, alreadyHeld, blocked);
          const second = mapKeyToSwitch(mode, key, isDown, alreadyHeld, blocked);
          expect(first).toEqual(second);
          expect(first).toEqual(expected(mode, key, isDown, alreadyHeld, blocked));
        },
      ),
      { numRuns: 200 },
    );
  });

  it('never throws for arbitrary key strings', () => {
    fc.assert(
      fc.property(
        switchMode,
        fc.string(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (mode, key, isDown, alreadyHeld, blocked) => {
          const result = mapKeyToSwitch(mode, key, isDown, alreadyHeld, blocked);
          expect(['press-start', 'press-end', 'none']).toContain(result.kind);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// Feature: main-screen, Property 2: Flushing held switches releases each one exactly once, in a fixed order
// Validates: Requirements 1.15, 1.18
describe('Property 2: flushHeldSwitches releases each held switch once, in fixed order', () => {
  const ORDER: readonly SwitchId[] = ['main', 'dot', 'dash', 'next'];

  it('returns each member exactly once in the order main, dot, dash, next', () => {
    fc.assert(
      fc.property(modeWithHeldSwitches, ({ held }) => {
        const result = flushHeldSwitches(held);
        // Exactly once: no duplicates, and the same members as the set.
        expect(new Set(result).size).toBe(result.length);
        expect(result.length).toBe(held.size);
        for (const id of held) expect(result).toContain(id);
        // Fixed order.
        const positions = result.map((id) => ORDER.indexOf(id));
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        // Empty set gives an empty list.
        if (held.size === 0) expect(result).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });
});
