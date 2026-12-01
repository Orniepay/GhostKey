// Shared fast-check generators for the main-screen tests. Test support only.
import * as fc from 'fast-check';
import {
  decodeResult,
  dotDashString,
  switchIdFor,
  switchMode,
} from '../core/morse/morse-test-arbitraries';
import type { SwitchId, SwitchMode } from '../core/morse/switch-input';
import type { DecodeResult } from '../core/morse/morse-types';

// Re-exported so main-screen tests import everything from one place.
export { decodeResult, switchMode };

/** Local structural type. The real `SavedSettings` lives in services (task 4.3). */
export interface SavedSettingsShape {
  readonly calmMode: boolean;
  readonly switchMode: SwitchMode;
}

/** The letter keys F and J in either case. */
export const letterSwitchKey: fc.Arbitrary<string> = fc.constantFrom('f', 'j', 'F', 'J');

/** Keys that can map to a switch in some mode: Space, and F and J in both cases. */
export const mappedKey: fc.Arbitrary<string> = fc.oneof(fc.constant(' '), letterSwitchKey);

const MAPPED_KEYS: ReadonlySet<string> = new Set([' ', 'f', 'j', 'F', 'J']);

/** Keys that map to no switch in any mode. */
export const unmappedKey: fc.Arbitrary<string> = fc
  .oneof(
    fc.constantFrom(
      'Enter',
      'Escape',
      'Tab',
      'Backspace',
      'ArrowUp',
      'ArrowDown',
      'Shift',
      'Control',
      'Alt',
      'Meta',
      'CapsLock',
      'F1',
      'a',
      'A',
      'z',
      '0',
      '.',
      'k',
      'K',
      'l',
      'L',
    ),
    fc.string({ minLength: 1, maxLength: 3 }),
  )
  .filter((key) => !MAPPED_KEYS.has(key));

/** Any key: mapped, unmapped, or F/J in either case. */
export const anyKey: fc.Arbitrary<string> = fc.oneof(mappedKey, unmappedKey);

export interface ModifierFlags {
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}

export const modifierFlags: fc.Arbitrary<ModifierFlags> = fc.record({
  ctrlKey: fc.boolean(),
  altKey: fc.boolean(),
  metaKey: fc.boolean(),
  shiftKey: fc.boolean(),
});

/** Modifier flags where at least one of Control, Alt, or Meta is set. */
export const blockingModifierFlags: fc.Arbitrary<ModifierFlags> = modifierFlags.filter(
  (m) => m.ctrlKey || m.altKey || m.metaKey,
);

/** A set of held switches, valid for the given mode (possibly empty). */
export function heldSwitchesFor(mode: SwitchMode): fc.Arbitrary<ReadonlySet<SwitchId>> {
  return fc.uniqueArray(switchIdFor(mode), { maxLength: 4 }).map((ids) => new Set(ids));
}

/** A mode with a held-switch set valid for it. */
export const modeWithHeldSwitches: fc.Arbitrary<{
  readonly mode: SwitchMode;
  readonly held: ReadonlySet<SwitchId>;
}> = switchMode.chain((mode) => heldSwitchesFor(mode).map((held) => ({ mode, held })));

/**
 * A pending pattern: empty, a dot-dash string (often matching no character),
 * or a prefix of a long unmatched run.
 */
export const pendingPattern: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.constant(''), weight: 1 },
  { arbitrary: dotDashString, weight: 4 },
  {
    // Longer than any table code, so it matches nothing.
    arbitrary: fc.array(fc.constantFrom('.', '-'), { minLength: 10, maxLength: 20 }).map((s) => s.join('')),
    weight: 1,
  },
);

/** Lists of decode results, as the telegraph tape receives them. */
export const decodeResultList: fc.Arbitrary<readonly DecodeResult[]> = fc.array(decodeResult, {
  maxLength: 30,
});

export const savedSettings: fc.Arbitrary<SavedSettingsShape> = fc.record({
  calmMode: fc.boolean(),
  switchMode,
});

/** Stored text that is not valid settings: empty, non-JSON, wrong types, or very long. */
export const corruptedSettingsText: fc.Arbitrary<string> = fc.oneof(
  fc.constant(''),
  fc.constantFrom('{', 'not json', 'undefined', '{"calmMode":', '}{', 'null'),
  fc.constantFrom(
    '[]',
    '42',
    'true',
    '"text"',
    '{"calmMode":"yes","switchMode":5}',
    '{"calmMode":1,"switchMode":"four-switch"}',
    '{"calmMode":null,"switchMode":null}',
    '{"switchMode":["one-switch"]}',
  ),
  fc.string({ maxLength: 200 }),
  fc.string({ unit: 'binary', minLength: 10001, maxLength: 12000 }),
);

export interface PressTimestamps {
  readonly pressMs: readonly number[];
  readonly releaseMs: readonly number[];
}

/**
 * Press and release timestamps in ms. Each release follows its press,
 * and each press follows the previous release. Lists have equal length.
 */
export const pressReleaseTimestamps: fc.Arbitrary<PressTimestamps> = fc
  .tuple(
    fc.integer({ min: 0, max: 5000 }),
    fc.array(fc.tuple(fc.integer({ min: 0, max: 3000 }), fc.integer({ min: 0, max: 2000 })), {
      maxLength: 40,
    }),
  )
  .map(([start, pairs]) => {
    const pressMs: number[] = [];
    const releaseMs: number[] = [];
    let now = start;
    for (const [gap, hold] of pairs) {
      now += gap;
      pressMs.push(now);
      now += hold;
      releaseMs.push(now);
    }
    return { pressMs, releaseMs };
  });
