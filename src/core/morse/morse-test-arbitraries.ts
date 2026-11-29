// Shared fast-check generators for the morse-core tests. Test support only.
import * as fc from 'fast-check';
import { MORSE_CHARACTERS, lookupPattern } from './morse-table';
import type { SupportedCharacter } from './morse-table';
import { SPECIAL_ACTIONS, lookupAction } from './special-codes';
import type { SpecialAction } from './special-codes';
import type { DecodeResult, EditingState } from './morse-types';
import { computeDriftBand } from './adaptive-timing';
import type { CalibrationSamples } from './calibration';
import type { TimingSettings } from './timing-settings';
import type { InputEvent, InputState, SwitchId, SwitchMode } from './switch-input';

const dotOrDash = fc.constantFrom('.', '-');

export const supportedCharacter: fc.Arbitrary<SupportedCharacter> = fc.constantFrom(
  ...MORSE_CHARACTERS,
);

export const lowercaseLetter: fc.Arbitrary<string> = fc.constantFrom(
  ...'abcdefghijklmnopqrstuvwxyz',
);

export const specialAction: fc.Arbitrary<SpecialAction> = fc.constantFrom(...SPECIAL_ACTIONS);

/** Dots and dashes. Mostly 0 to 12 long, sometimes 13 to 1,100 (past the 1,000 limit). */
export const dotDashString: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.array(dotOrDash, { maxLength: 12 }).map((s) => s.join('')), weight: 8 },
  {
    arbitrary: fc.array(dotOrDash, { minLength: 13, maxLength: 1100 }).map((s) => s.join('')),
    weight: 1,
  },
);

/** Dots and dashes that are in neither the Morse table nor the special code table. */
export const unknownDotDash: fc.Arbitrary<string> = dotDashString.filter(
  (s) => lookupPattern(s) === undefined && lookupAction(s) === undefined,
);

/** Any string, mixed with dot-dash strings so table hits are common. */
export const anyString: fc.Arbitrary<string> = fc.oneof(
  fc.string({ unit: 'binary', maxLength: 100 }),
  dotDashString,
);

const cleanWord: fc.Arbitrary<string> = fc
  .array(supportedCharacter, { minLength: 1, maxLength: 6 })
  .map((chars) => chars.join(''));

/** Text with no leading space and single spaces only. */
const cleanText: fc.Arbitrary<string> = fc
  .array(cleanWord, { maxLength: 5 })
  .map((words) => words.join(' '));

/** Edge-case text: may start with a space, contain double spaces, or end with spaces. */
const messyText: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom('A', 'B', 'E', 'T', ' '),
  maxLength: 12,
});

export const editingState: fc.Arbitrary<EditingState> = fc.record({
  text: fc.oneof({ arbitrary: cleanText, weight: 4 }, { arbitrary: messyText, weight: 1 }),
  consecutiveUndos: fc.nat(5),
});

export const decodeResult: fc.Arbitrary<DecodeResult> = fc.oneof(
  supportedCharacter.map((character): DecodeResult => ({ kind: 'character', character })),
  specialAction.map((action): DecodeResult => ({ kind: 'action', action })),
  anyString.map((pattern): DecodeResult => ({ kind: 'invalid', pattern })),
);

export const nonUndoResult: fc.Arbitrary<DecodeResult> = decodeResult.filter(
  (r) => !(r.kind === 'action' && r.action === 'undo'),
);

// ---------------------------------------------------------------------------
// Switch input generators (switch-input spec)
// ---------------------------------------------------------------------------

export const switchMode: fc.Arbitrary<SwitchMode> = fc.constantFrom<SwitchMode>(
  'one-switch',
  'two-switch',
  'three-switch',
);

const SWITCH_IDS_BY_MODE: Readonly<Record<SwitchMode, readonly SwitchId[]>> = {
  'one-switch': ['main'],
  'two-switch': ['dot', 'dash'],
  'three-switch': ['dot', 'dash', 'next'],
};

/** A Switch_Id that is valid for the given mode. */
export function switchIdFor(mode: SwitchMode): fc.Arbitrary<SwitchId> {
  return fc.constantFrom<SwitchId>(...SWITCH_IDS_BY_MODE[mode]);
}

const timingFieldValue: fc.Arbitrary<unknown> = fc.oneof(
  fc.integer({ min: -1000, max: 20000 }),
  fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  fc.constantFrom(NaN, Infinity, -Infinity),
  fc.string(),
  fc.boolean(),
  fc.constant(null),
  fc.constant(undefined),
  fc.constant({}),
  fc.constant([]),
);

/**
 * Timing settings input for clamping tests. Fields can be missing, out of range,
 * not finite, or not numbers at all (the cast is deliberate: it models bad input).
 */
export const timingSettingsPartial: fc.Arbitrary<Partial<TimingSettings>> = fc
  .record(
    { dashLimitMs: timingFieldValue, letterGapMs: timingFieldValue, minimumPressMs: timingFieldValue },
    { requiredKeys: [] },
  )
  .map((value) => value as unknown as Partial<TimingSettings>);

/** A finite, non-negative duration in ms: whole numbers and fractions. */
export const finiteDurationMs: fc.Arbitrary<number> = fc.oneof(
  { arbitrary: fc.integer({ min: 0, max: 10000 }), weight: 3 },
  {
    arbitrary: fc.double({ min: 0, max: 100000, noNaN: true, noDefaultInfinity: true }),
    weight: 1,
  },
);

export type CalibrationViolation =
  | 'too-few-taps'
  | 'too-few-holds'
  | 'no-pauses'
  | 'negative-sample'
  | 'non-finite-sample'
  | 'median-order'
  | 'switch-held';

export interface CalibrationCase {
  readonly samples: CalibrationSamples;
  /** `null` for valid samples. */
  readonly violation: CalibrationViolation | null;
  /** Pass this as `isAnySwitchHeld` to `calibrate`. True only for `'switch-held'`. */
  readonly anySwitchHeld: boolean;
}

const shortPressMs = fc.integer({ min: 30, max: 300 });
const longPressMs = fc.integer({ min: 400, max: 2000 });
const pauseMs = fc.integer({ min: 100, max: 3000 });
const validTaps = fc.array(shortPressMs, { minLength: 5, maxLength: 15 });
const validHolds = fc.array(longPressMs, { minLength: 5, maxLength: 15 });
const validPauses = fc.array(pauseMs, { minLength: 1, maxLength: 5 });

/** Samples that `calibrate` accepts (when no switch is held). */
export const validCalibrationSamples: fc.Arbitrary<CalibrationSamples> = fc.record({
  tapDurationsMs: validTaps,
  holdDurationsMs: validHolds,
  pauseDurationsMs: validPauses,
});

function replaceAt(values: readonly number[], index: number, value: number): readonly number[] {
  const copy = [...values];
  copy[index % copy.length] = value;
  return copy;
}

const validCase: fc.Arbitrary<CalibrationCase> = validCalibrationSamples.map((samples) => ({
  samples,
  violation: null,
  anySwitchHeld: false,
}));

const violationCases: fc.Arbitrary<CalibrationCase> = fc
  .tuple(
    validCalibrationSamples,
    fc.constantFrom<CalibrationViolation>(
      'too-few-taps',
      'too-few-holds',
      'no-pauses',
      'negative-sample',
      'non-finite-sample',
      'median-order',
      'switch-held',
    ),
    fc.nat(),
    fc.integer({ min: 0, max: 4 }),
    fc.integer({ min: -5000, max: -1 }),
    fc.constantFrom(NaN, Infinity, -Infinity),
  )
  .map(([valid, violation, index, shortCount, negative, nonFinite]): CalibrationCase => {
    const make = (samples: CalibrationSamples): CalibrationCase => ({
      samples,
      violation,
      anySwitchHeld: violation === 'switch-held',
    });
    switch (violation) {
      case 'too-few-taps':
        return make({ ...valid, tapDurationsMs: valid.tapDurationsMs.slice(0, shortCount) });
      case 'too-few-holds':
        return make({ ...valid, holdDurationsMs: valid.holdDurationsMs.slice(0, shortCount) });
      case 'no-pauses':
        return make({ ...valid, pauseDurationsMs: [] });
      case 'negative-sample':
        return make(
          index % 3 === 0
            ? { ...valid, tapDurationsMs: replaceAt(valid.tapDurationsMs, index, negative) }
            : index % 3 === 1
              ? { ...valid, holdDurationsMs: replaceAt(valid.holdDurationsMs, index, negative) }
              : { ...valid, pauseDurationsMs: replaceAt(valid.pauseDurationsMs, index, negative) },
        );
      case 'non-finite-sample':
        return make(
          index % 3 === 0
            ? { ...valid, tapDurationsMs: replaceAt(valid.tapDurationsMs, index, nonFinite) }
            : index % 3 === 1
              ? { ...valid, holdDurationsMs: replaceAt(valid.holdDurationsMs, index, nonFinite) }
              : { ...valid, pauseDurationsMs: replaceAt(valid.pauseDurationsMs, index, nonFinite) },
        );
      case 'median-order':
        // Taps and holds swapped: the median tap is longer than the median hold.
        return make({
          ...valid,
          tapDurationsMs: valid.holdDurationsMs,
          holdDurationsMs: valid.tapDurationsMs,
        });
      case 'switch-held':
        return make(valid);
    }
  });

/** Valid samples (about half) and one variant for each failure condition. */
export const calibrationSamples: fc.Arbitrary<CalibrationCase> = fc.oneof(
  validCase,
  violationCases,
);

/**
 * A calibrated 1-switch state: at least 3 entries in each window, and a
 * Dash_Limit inside the Drift_Band. No pending pattern and no held switches.
 */
export const calibratedInputState: fc.Arbitrary<InputState> = fc
  .record({
    calibratedMs: fc.integer({ min: 150, max: 2000 }),
    minimumPressMs: fc.integer({ min: 30, max: 75 }),
    letterGapMs: fc.integer({ min: 500, max: 10000 }),
    position: fc.nat(),
    taps: fc.array(fc.integer({ min: 30, max: 3000 }), { minLength: 3, maxLength: 10 }),
    holds: fc.array(fc.integer({ min: 30, max: 3000 }), { minLength: 3, maxLength: 10 }),
  })
  .map(({ calibratedMs, minimumPressMs, letterGapMs, position, taps, holds }): InputState => {
    const band = computeDriftBand(calibratedMs, minimumPressMs);
    const dashLimitMs = band.lowerMs + (position % (band.upperMs - band.lowerMs + 1));
    return {
      mode: 'one-switch',
      timingSettings: { dashLimitMs, letterGapMs, minimumPressMs },
      pendingPattern: '',
      heldSwitches: new Map<SwitchId, number>(),
      lastCountedReleaseMs: null,
      recentPresses: { taps, holds },
      calibratedFlag: true,
      calibratedDashLimitMs: calibratedMs,
    };
  });

const eventGapMs: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 200 }),
  fc.integer({ min: 0, max: 3000 }),
  fc.integer({ min: 1500, max: 6000 }),
);

/**
 * Event sequences for a mode, without `mode-change`. Timestamps never go down.
 * Releases come from held switches when any are held (otherwise they are stray
 * releases), and press starts are often repeated for held switches (key repeat).
 */
export function eventSequenceFor(mode: SwitchMode): fc.Arbitrary<readonly InputEvent[]> {
  const ids = SWITCH_IDS_BY_MODE[mode];
  const step = fc.tuple(eventGapMs, fc.integer({ min: 0, max: 9 }), fc.nat());
  return fc
    .tuple(fc.integer({ min: 0, max: 5000 }), fc.array(step, { maxLength: 60 }))
    .map(([startMs, steps]): readonly InputEvent[] => {
      const events: InputEvent[] = [];
      const held = new Set<SwitchId>();
      let atMs = startMs;
      for (const [gap, choice, seed] of steps) {
        atMs += gap;
        const heldIds = ids.filter((id) => held.has(id));
        const freeIds = ids.filter((id) => !held.has(id));
        if (choice <= 3 && freeIds.length > 0) {
          const switchId = freeIds[seed % freeIds.length];
          held.add(switchId);
          events.push({ kind: 'press-start', switchId, atMs });
        } else if (choice <= 4 && heldIds.length > 0) {
          events.push({ kind: 'press-start', switchId: heldIds[seed % heldIds.length], atMs });
        } else if (choice <= 8 && heldIds.length > 0) {
          const switchId = heldIds[seed % heldIds.length];
          held.delete(switchId);
          events.push({ kind: 'press-end', switchId, atMs });
        } else if (choice <= 8) {
          events.push({ kind: 'press-end', switchId: ids[seed % ids.length], atMs });
        } else {
          events.push({ kind: 'time-passed', atMs });
        }
      }
      return events;
    });
}
