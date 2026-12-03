import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyAdaptiveStep, computeDriftBand } from './adaptive-timing';
import { calibrate, type CalibrationSamples } from './calibration';
import { computeHoldProgress } from './hold-progress';
import { decodePattern } from './morse-decoder';
import { lookupPattern, MORSE_TABLE } from './morse-table';
import { matchingCharacters } from './prefix-matcher';
import { lookupAction, SPECIAL_CODE_TABLE } from './special-codes';
import { eventSequenceFor } from './morse-test-arbitraries';
import { DEFAULT_TIMING_SETTINGS, type TimingSettings } from './timing-settings';
import {
  applyCalibration,
  createInitialInputState,
  pendingPatternOf,
  transition,
  type InputEvent,
  type InputState,
  type SwitchId,
  type SwitchMode,
} from './switch-input';

const MODES: readonly SwitchMode[] = ['one-switch', 'two-switch', 'three-switch'];

const WRONG_SWITCH: Record<SwitchMode, readonly SwitchId[]> = {
  'one-switch': ['dot', 'dash', 'next'],
  'two-switch': ['main', 'next'],
  'three-switch': ['main'],
};

describe('createInitialInputState', () => {
  it.each(MODES)('returns the fixed initial state for %s', (mode) => {
    const state = createInitialInputState(mode);
    expect(state.mode).toBe(mode);
    expect(state.timingSettings).toEqual(DEFAULT_TIMING_SETTINGS);
    expect(state.calibratedFlag).toBe(false);
    expect(state.calibratedDashLimitMs).toBeNull();
    expect(state.recentPresses).toEqual({ taps: [], holds: [] });
    expect(state.pendingPattern).toBe('');
    expect(state.heldSwitches.size).toBe(0);
    expect(state.lastCountedReleaseMs).toBeNull();
  });
});

describe('transition: mode-change', () => {
  it('keeps settings and calibration, clears pattern, held switches and release time', () => {
    const base = createInitialInputState('one-switch');
    const state: InputState = {
      ...base,
      timingSettings: { dashLimitMs: 500, letterGapMs: 2000, minimumPressMs: 40 },
      pendingPattern: '.-',
      heldSwitches: new Map<SwitchId, number>([['main', 100]]),
      lastCountedReleaseMs: 90,
      recentPresses: { taps: [100, 110, 120], holds: [800, 900, 950] },
      calibratedFlag: true,
      calibratedDashLimitMs: 500,
    };
    const out = transition(state, { kind: 'mode-change', mode: 'two-switch' });
    expect(out.finishedPattern).toBeNull();
    expect(out.recalibrationFlag).toBe(false);
    expect(out.state.mode).toBe('two-switch');
    expect(out.state.timingSettings).toEqual(state.timingSettings);
    expect(out.state.recentPresses).toEqual(state.recentPresses);
    expect(out.state.calibratedFlag).toBe(true);
    expect(out.state.calibratedDashLimitMs).toBe(500);
    expect(out.state.pendingPattern).toBe('');
    expect(out.state.heldSwitches.size).toBe(0);
    expect(out.state.lastCountedReleaseMs).toBeNull();
    expect(state.pendingPattern).toBe('.-');
    expect(state.heldSwitches.size).toBe(1);
  });
});

describe('transition: guards', () => {
  it.each(MODES)('returns the same state for a wrong-mode switch id in %s', (mode) => {
    const state = createInitialInputState(mode);
    for (const switchId of WRONG_SWITCH[mode]) {
      for (const kind of ['press-start', 'press-end'] as const) {
        const out = transition(state, { kind, switchId, atMs: 100 });
        expect(out.state).toBe(state);
        expect(out.finishedPattern).toBeNull();
        expect(out.recalibrationFlag).toBe(false);
      }
    }
  });

  const BAD_TIMES = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1];

  it.each(MODES)('returns the same state for bad timestamps in %s', (mode) => {
    const state = createInitialInputState(mode);
    const validId: SwitchId = mode === 'one-switch' ? 'main' : 'dot';
    for (const atMs of BAD_TIMES) {
      const events: InputEvent[] = [
        { kind: 'press-start', switchId: validId, atMs },
        { kind: 'press-end', switchId: validId, atMs },
        { kind: 'time-passed', atMs },
      ];
      for (const event of events) {
        const out = transition(state, event);
        expect(out.state).toBe(state);
        expect(out.state).toEqual(createInitialInputState(mode));
        expect(out.finishedPattern).toBeNull();
        expect(out.recalibrationFlag).toBe(false);
      }
    }
  });
});

describe('pendingPatternOf', () => {
  it('returns the pending pattern and does not change the state', () => {
    const state: InputState = { ...createInitialInputState('one-switch'), pendingPattern: '.-.' };
    const copy: InputState = { ...state };
    expect(pendingPatternOf(state)).toBe('.-.');
    expect(state).toEqual(copy);
    expect(pendingPatternOf(createInitialInputState('three-switch'))).toBe('');
  });
});

describe('one-switch handling', () => {
  function run(state: InputState, events: readonly InputEvent[]): { state: InputState; finished: (string | null)[] } {
    let current = state;
    const finished: (string | null)[] = [];
    for (const event of events) {
      const out = transition(current, event);
      current = out.state;
      finished.push(out.finishedPattern);
    }
    return { state: current, finished };
  }
  const start = (atMs: number): InputEvent => ({ kind: 'press-start', switchId: 'main', atMs });
  const end = (atMs: number): InputEvent => ({ kind: 'press-end', switchId: 'main', atMs });
  const tick = (atMs: number): InputEvent => ({ kind: 'time-passed', atMs });
  const fresh = (): InputState => createInitialInputState('one-switch');

  it('799 ms is a dot and 800 ms is a dash', () => {
    expect(run(fresh(), [start(1000), end(1799)]).state.pendingPattern).toBe('.');
    expect(run(fresh(), [start(1000), end(1800)]).state.pendingPattern).toBe('-');
  });

  it('29 ms is ignored and 30 ms counts', () => {
    const ignored = run(fresh(), [start(1000), end(1029)]).state;
    expect(ignored.pendingPattern).toBe('');
    expect(ignored.lastCountedReleaseMs).toBeNull();
    expect(ignored.heldSwitches.size).toBe(0);
    const counted = run(fresh(), [start(1000), end(1030)]).state;
    expect(counted.pendingPattern).toBe('.');
    expect(counted.lastCountedReleaseMs).toBe(1030);
  });

  it('an ignored press does not restart the letter gap', () => {
    const s = run(fresh(), [start(1000), end(1100), start(2000), end(2010)]).state;
    expect(s.lastCountedReleaseMs).toBe(1100);
    expect(s.pendingPattern).toBe('.');
    const out = transition(s, tick(2600));
    expect(out.finishedPattern).toBe('.');
  });

  it('ends the letter exactly at the Letter_Gap, not 1 ms earlier', () => {
    const s = run(fresh(), [start(1000), end(1100)]).state;
    const early = transition(s, tick(2599));
    expect(early.finishedPattern).toBeNull();
    expect(early.state).toBe(s);
    const exact = transition(s, tick(2600));
    expect(exact.finishedPattern).toBe('.');
    expect(exact.state.pendingPattern).toBe('');
    expect(exact.state.lastCountedReleaseMs).toBeNull();
  });

  it('a late press ends the previous letter and is held', () => {
    const s = run(fresh(), [start(1000), end(1100)]).state;
    const out = transition(s, start(2600));
    expect(out.finishedPattern).toBe('.');
    expect(out.state.pendingPattern).toBe('');
    expect(out.state.lastCountedReleaseMs).toBeNull();
    expect(out.state.heldSwitches.get('main')).toBe(2600);
  });

  it('an early press continues the same letter', () => {
    const s = run(fresh(), [start(1000), end(1100)]).state;
    const out = transition(s, start(2599));
    expect(out.finishedPattern).toBeNull();
    expect(out.state.pendingPattern).toBe('.');
    expect(out.state.heldSwitches.get('main')).toBe(2599);
  });

  it('time-passed earlier than the last release counts as 0 ms elapsed', () => {
    const s = run(fresh(), [start(1000), end(1100)]).state;
    const out = transition(s, tick(500));
    expect(out.finishedPattern).toBeNull();
    expect(out.state).toBe(s);
  });

  it('ignores a negative duration when minimumPressMs is 0', () => {
    const base = fresh();
    const state: InputState = { ...base, timingSettings: { ...base.timingSettings, minimumPressMs: 0 } };
    const s = run(state, [start(1000), end(900)]).state;
    expect(s.pendingPattern).toBe('');
    expect(s.heldSwitches.size).toBe(0);
    const zero = run(state, [start(1000), end(1000)]).state;
    expect(zero.pendingPattern).toBe('.');
  });

  it('returns the same state for Key_Repeat and a stray release', () => {
    const held = transition(fresh(), start(1000)).state;
    const repeat = transition(held, start(1200));
    expect(repeat.state).toBe(held);
    expect(repeat.finishedPattern).toBeNull();
    const stray = transition(fresh(), end(1000));
    expect(stray.state).toEqual(fresh());
    expect(stray.finishedPattern).toBeNull();
  });

  it('time-passed while a switch is held does nothing', () => {
    const s = run(fresh(), [start(1000), end(1100), start(1200)]).state;
    const out = transition(s, tick(10000));
    expect(out.state).toBe(s);
    expect(out.finishedPattern).toBeNull();
  });

  it('does not mutate the input state or its map', () => {
    const held = transition(fresh(), start(1000)).state;
    const before = new Map(held.heldSwitches);
    transition(held, end(1500));
    expect(new Map(held.heldSwitches)).toEqual(before);
    expect(held.pendingPattern).toBe('');
  });
});

describe('two-switch handling', () => {
  function run(state: InputState, events: readonly InputEvent[]): InputState {
    let current = state;
    for (const event of events) {
      current = transition(current, event).state;
    }
    return current;
  }
  const start = (switchId: SwitchId, atMs: number): InputEvent => ({ kind: 'press-start', switchId, atMs });
  const end = (switchId: SwitchId, atMs: number): InputEvent => ({ kind: 'press-end', switchId, atMs });
  const tick = (atMs: number): InputEvent => ({ kind: 'time-passed', atMs });
  const fresh = (minimumPressMs?: number): InputState => {
    const base = createInitialInputState('two-switch');
    return minimumPressMs === undefined
      ? base
      : { ...base, timingSettings: { ...base.timingSettings, minimumPressMs } };
  };

  it('holding dot for 2000 ms appends one dot', () => {
    const s = run(fresh(), [start('dot', 1000), end('dot', 3000)]);
    expect(s.pendingPattern).toBe('.');
    expect(s.lastCountedReleaseMs).toBe(3000);
    expect(s.heldSwitches.size).toBe(0);
  });

  it('a 1 ms dash press with minimumPressMs 0 appends a dash', () => {
    expect(run(fresh(0), [start('dash', 1000), end('dash', 1001)]).pendingPattern).toBe('-');
  });

  it('both switches held at once each add their own symbol', () => {
    let s = run(fresh(), [start('dot', 1000), start('dash', 1100)]);
    expect(s.heldSwitches.get('dot')).toBe(1000);
    expect(s.heldSwitches.get('dash')).toBe(1100);
    s = run(s, [end('dash', 1500), end('dot', 1600)]);
    expect(s.pendingPattern).toBe('-.');
    expect(s.lastCountedReleaseMs).toBe(1600);
    expect(s.heldSwitches.size).toBe(0);
  });

  it('an ignored press does not restart the letter gap', () => {
    const s = run(fresh(), [start('dot', 1000), end('dot', 1100), start('dash', 2000), end('dash', 2010)]);
    expect(s.lastCountedReleaseMs).toBe(1100);
    expect(s.pendingPattern).toBe('.');
    expect(s.heldSwitches.size).toBe(0);
    expect(transition(s, tick(2600)).finishedPattern).toBe('.');
  });

  it('ends the letter exactly at the Letter_Gap, not 1 ms earlier', () => {
    const s = run(fresh(), [start('dash', 1000), end('dash', 1100)]);
    const early = transition(s, tick(2599));
    expect(early.finishedPattern).toBeNull();
    expect(early.state).toBe(s);
    const exact = transition(s, tick(2600));
    expect(exact.finishedPattern).toBe('-');
    expect(exact.state.pendingPattern).toBe('');
    expect(exact.state.lastCountedReleaseMs).toBeNull();
  });

  it('a late press ends the previous letter and is held', () => {
    const s = run(fresh(), [start('dot', 1000), end('dot', 1100)]);
    const out = transition(s, start('dash', 2600));
    expect(out.finishedPattern).toBe('.');
    expect(out.state.pendingPattern).toBe('');
    expect(out.state.lastCountedReleaseMs).toBeNull();
    expect(out.state.heldSwitches.get('dash')).toBe(2600);
  });

  it('returns the same state for Key_Repeat and a stray release', () => {
    const held = transition(fresh(), start('dot', 1000)).state;
    expect(transition(held, start('dot', 1200)).state).toBe(held);
    const stray = transition(fresh(), end('dash', 1000));
    expect(stray.state).toEqual(fresh());
    expect(stray.finishedPattern).toBeNull();
  });

  it('time-passed while a switch is held does nothing', () => {
    const s = run(fresh(), [start('dot', 1000), end('dot', 1100), start('dash', 1200)]);
    const out = transition(s, tick(10000));
    expect(out.state).toBe(s);
    expect(out.finishedPattern).toBeNull();
  });

  it('ignores a negative duration when minimumPressMs is 0', () => {
    const s = run(fresh(0), [start('dot', 1000), end('dot', 900)]);
    expect(s.pendingPattern).toBe('');
    expect(s.heldSwitches.size).toBe(0);
  });

  it('never changes timing settings, recent presses, or the calibrated limit', () => {
    const base = fresh();
    const s = run(base, [start('dot', 1000), end('dot', 1500), start('dash', 1600), end('dash', 1650)]);
    expect(s.timingSettings).toBe(base.timingSettings);
    expect(s.recentPresses).toBe(base.recentPresses);
    expect(s.calibratedDashLimitMs).toBeNull();
    expect(transition(base, end('dot', 5)).recalibrationFlag).toBe(false);
  });
});

describe('three-switch handling', () => {
  function run(state: InputState, events: readonly InputEvent[]): InputState {
    let current = state;
    for (const event of events) {
      current = transition(current, event).state;
    }
    return current;
  }
  const start = (switchId: SwitchId, atMs: number): InputEvent => ({ kind: 'press-start', switchId, atMs });
  const end = (switchId: SwitchId, atMs: number): InputEvent => ({ kind: 'press-end', switchId, atMs });
  const tick = (atMs: number): InputEvent => ({ kind: 'time-passed', atMs });
  const fresh = (minimumPressMs?: number): InputState => {
    const base = createInitialInputState('three-switch');
    return minimumPressMs === undefined
      ? base
      : { ...base, timingSettings: { ...base.timingSettings, minimumPressMs } };
  };
  const SWITCHES: readonly SwitchId[] = ['dot', 'dash', 'next'];

  it('releasing next with ".-" pending returns ".-" in the same event and clears the pattern', () => {
    const s = run(fresh(), [start('dot', 1000), end('dot', 1100), start('dash', 1200), end('dash', 1300)]);
    expect(s.pendingPattern).toBe('.-');
    const held = run(s, [start('next', 1400)]);
    const out = transition(held, end('next', 1500));
    expect(out.finishedPattern).toBe('.-');
    expect(out.state.pendingPattern).toBe('');
    expect(out.state.heldSwitches.size).toBe(0);
    expect(out.state.lastCountedReleaseMs).toBeNull();
    expect(out.recalibrationFlag).toBe(false);
  });

  it('releasing next with an empty pattern returns nothing and removes the switch', () => {
    const held = run(fresh(), [start('next', 1000)]);
    const out = transition(held, end('next', 1500));
    expect(out.finishedPattern).toBeNull();
    expect(out.state.pendingPattern).toBe('');
    expect(out.state.heldSwitches.size).toBe(0);
  });

  it.each(SWITCHES)('a short press on %s does nothing but remove the switch', (id) => {
    const base = run(fresh(), [start('dot', 100), end('dot', 200)]);
    const out = transition(run(base, [start(id, 1000)]), end(id, 1010));
    expect(out.finishedPattern).toBeNull();
    expect(out.state.pendingPattern).toBe('.');
    expect(out.state.heldSwitches.size).toBe(0);
  });

  it('time-passed changes nothing whether or not a switch is held', () => {
    const idle = run(fresh(), [start('dot', 1000), end('dot', 1100)]);
    const idleOut = transition(idle, tick(100000));
    expect(idleOut.state).toBe(idle);
    expect(idleOut.finishedPattern).toBeNull();
    const held = run(idle, [start('dash', 1200)]);
    const heldOut = transition(held, tick(100000));
    expect(heldOut.state).toBe(held);
    expect(heldOut.finishedPattern).toBeNull();
  });

  it('ignores a negative duration when minimumPressMs is 0', () => {
    const s = run(fresh(0), [start('dot', 1000), end('dot', 900)]);
    expect(s.pendingPattern).toBe('');
    expect(s.heldSwitches.size).toBe(0);
  });

  it('dot and dash of any length add one symbol', () => {
    expect(run(fresh(), [start('dot', 1000), end('dot', 6000)]).pendingPattern).toBe('.');
    expect(run(fresh(), [start('dash', 1000), end('dash', 1040)]).pendingPattern).toBe('-');
    expect(run(fresh(), [start('dash', 1000), end('dash', 9000)]).pendingPattern).toBe('-');
  });

  it('returns the same state for Key_Repeat and a stray release', () => {
    const held = transition(fresh(), start('dot', 1000)).state;
    expect(transition(held, start('dot', 1200)).state).toBe(held);
    const base = fresh();
    expect(transition(base, end('next', 1000)).state).toBe(base);
  });

  it('keeps lastCountedReleaseMs null and timing state untouched', () => {
    const base = fresh();
    const s = run(base, [start('dot', 1000), end('dot', 1500), start('dash', 1600), end('dash', 1900)]);
    expect(s.lastCountedReleaseMs).toBeNull();
    expect(s.timingSettings).toBe(base.timingSettings);
    expect(s.recentPresses).toBe(base.recentPresses);
    expect(s.calibratedFlag).toBe(false);
    expect(s.calibratedDashLimitMs).toBeNull();
  });
});

describe('one-switch adaptive timing', () => {
  // A user calibrated at 400 ms, whatever the factory default is.
  const calibrated = (overrides: Partial<InputState> = {}): InputState => ({
    ...createInitialInputState('one-switch'),
    timingSettings: { ...DEFAULT_TIMING_SETTINGS, dashLimitMs: 400 },
    calibratedFlag: true,
    calibratedDashLimitMs: 400,
    recentPresses: { taps: [100, 100, 100], holds: [800, 800, 800] },
    ...overrides,
  });
  const press = (state: InputState, startMs: number, durationMs: number): ReturnType<typeof transition> => {
    const down = transition(state, { kind: 'press-start', switchId: 'main', atMs: startMs });
    return transition(down.state, { kind: 'press-end', switchId: 'main', atMs: startMs + durationMs });
  };

  it('classifies with the pre-move limit, then moves the limit', () => {
    const out = press(calibrated(), 1000, 410);
    expect(out.state.pendingPattern).toBe('-');
    expect(out.state.timingSettings.dashLimitMs).toBe(420);
    expect(out.state.recentPresses.holds).toEqual([800, 800, 800, 410]);
  });

  it('moves the limit by at most 5 percent per press and keeps other settings', () => {
    const state = calibrated();
    const out = press(state, 1000, 100);
    expect(out.state.timingSettings.dashLimitMs).toBe(420);
    expect(out.state.timingSettings.letterGapMs).toBe(state.timingSettings.letterGapMs);
    expect(out.state.timingSettings.minimumPressMs).toBe(state.timingSettings.minimumPressMs);
    expect(out.state.calibratedDashLimitMs).toBe(400);
    expect(out.state.recentPresses.taps).toEqual([100, 100, 100, 100]);
  });

  it('appends a dash for an outlier press without storing it or moving the limit', () => {
    const state = calibrated();
    const out = press(state, 1000, 1201);
    expect(out.state.pendingPattern).toBe('-');
    expect(out.state.recentPresses).toEqual(state.recentPresses);
    expect(out.state.timingSettings.dashLimitMs).toBe(400);
  });

  it('sets the recalibration flag at a drift band edge only', () => {
    const atEdge = calibrated({
      timingSettings: { ...DEFAULT_TIMING_SETTINGS, dashLimitMs: 300 },
      recentPresses: { taps: [], holds: [] },
    });
    expect(press(atEdge, 1000, 100).recalibrationFlag).toBe(true);
    const inside = calibrated({ recentPresses: { taps: [], holds: [] } });
    expect(press(inside, 1000, 100).recalibrationFlag).toBe(false);
  });

  it('changes no timing or window and gives flag false when not calibrated', () => {
    const state = createInitialInputState('one-switch');
    const out = press(state, 1000, 100);
    expect(out.state.pendingPattern).toBe('.');
    expect(out.state.timingSettings).toEqual(state.timingSettings);
    expect(out.state.recentPresses).toEqual(state.recentPresses);
    expect(out.recalibrationFlag).toBe(false);
  });

  it('changes neither windows nor limit for an ignored press', () => {
    const state = calibrated();
    const out = press(state, 1000, 10);
    expect(out.state.pendingPattern).toBe('');
    expect(out.state.recentPresses).toEqual(state.recentPresses);
    expect(out.state.timingSettings).toEqual(state.timingSettings);
    expect(out.recalibrationFlag).toBe(false);
  });
});

describe('applyCalibration', () => {
  const samples = {
    tapDurationsMs: [100, 100, 100, 100, 100],
    holdDurationsMs: [500, 500, 500, 500, 500],
    pauseDurationsMs: [1000],
  };

  it('stores the new settings, sets the calibrated flag and keeps the pending pattern', () => {
    const base: InputState = {
      ...createInitialInputState('one-switch'),
      pendingPattern: '.-',
      lastCountedReleaseMs: 900,
    };
    const out = applyCalibration(base, samples);
    expect(out.finishedPattern).toBeNull();
    expect(out.state.timingSettings.dashLimitMs).toBe(300);
    expect(out.state.timingSettings.letterGapMs).toBe(3000);
    expect(out.state.calibratedFlag).toBe(true);
    expect(out.state.calibratedDashLimitMs).toBe(300);
    expect(out.state.recentPresses.taps).toHaveLength(5);
    expect(out.state.pendingPattern).toBe('.-');
    expect(out.state.lastCountedReleaseMs).toBe(900);
    expect(out.state.mode).toBe('one-switch');
    expect(base.calibratedFlag).toBe(false);
  });

  it('returns the same state while a switch is held', () => {
    const held: InputState = {
      ...createInitialInputState('one-switch'),
      heldSwitches: new Map<SwitchId, number>([['main', 100]]),
    };
    const out = applyCalibration(held, samples);
    expect(out.state).toBe(held);
    expect(out.finishedPattern).toBeNull();
    expect(out.recalibrationFlag).toBe(false);
  });

  it('returns the same state when there are too few samples', () => {
    const state = createInitialInputState('one-switch');
    const out = applyCalibration(state, { ...samples, tapDurationsMs: [100, 100] });
    expect(out.state).toBe(state);
    expect(out.recalibrationFlag).toBe(false);
  });
});

describe('applyCalibration properties', () => {
  // Local generators.
  const list = (min: number, max: number, minLength: number, maxLength: number): fc.Arbitrary<number[]> =>
    fc.array(fc.integer({ min, max }), { minLength, maxLength });

  const validSamples: fc.Arbitrary<CalibrationSamples> = fc.record({
    tapDurationsMs: list(0, 1000, 5, 15),
    holdDurationsMs: list(1001, 20000, 5, 15),
    pauseDurationsMs: list(0, 8000, 1, 6),
  });

  const invalidSamples: fc.Arbitrary<CalibrationSamples> = fc
    .tuple(validSamples, fc.constantFrom('few-taps', 'few-holds', 'no-pauses', 'bad', 'order'))
    .map(([samples, fault]): CalibrationSamples => {
      switch (fault) {
        case 'few-taps':
          return { ...samples, tapDurationsMs: samples.tapDurationsMs.slice(0, 4) };
        case 'few-holds':
          return { ...samples, holdDurationsMs: samples.holdDurationsMs.slice(0, 4) };
        case 'no-pauses':
          return { ...samples, pauseDurationsMs: [] };
        case 'bad':
          return { ...samples, tapDurationsMs: [...samples.tapDurationsMs, Number.NaN] };
        default:
          return { ...samples, tapDurationsMs: samples.holdDurationsMs, holdDurationsMs: samples.tapDurationsMs };
      }
    });

  const modeArb = fc.constantFrom<SwitchMode>('one-switch', 'two-switch', 'three-switch');
  const switchIdArb = fc.constantFrom<SwitchId>('main', 'dot', 'dash', 'next');

  const timingArb: fc.Arbitrary<TimingSettings> = fc
    .integer({ min: 0, max: 200 })
    .chain((minimumPressMs) =>
      fc.record({
        dashLimitMs: fc.integer({ min: Math.max(150, 2 * minimumPressMs), max: 3000 }),
        letterGapMs: fc.integer({ min: 500, max: 10000 }),
        minimumPressMs: fc.constant(minimumPressMs),
      }),
    );

  const stateArb = (held: fc.Arbitrary<Map<SwitchId, number>>): fc.Arbitrary<InputState> =>
    fc.record({
      mode: modeArb,
      timingSettings: timingArb,
      pendingPattern: fc.stringMatching(/^[.-]{0,6}$/),
      heldSwitches: held,
      lastCountedReleaseMs: fc.option(fc.integer({ min: 0, max: 100000 }), { nil: null }),
      recentPresses: fc.record({ taps: list(0, 2000, 0, 10), holds: list(0, 2000, 0, 10) }),
      calibratedFlag: fc.boolean(),
      calibratedDashLimitMs: fc.option(fc.integer({ min: 150, max: 3000 }), { nil: null }),
    });

  const emptyHeld = fc.constant(new Map<SwitchId, number>());
  const nonEmptyHeld = fc
    .array(fc.tuple(switchIdArb, fc.integer({ min: 0, max: 100000 })), { minLength: 1, maxLength: 3 })
    .map((entries) => new Map<SwitchId, number>(entries));

  // Feature: switch-input, Property 17: Calibration succeeds only with enough valid, well-ordered samples
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12
  it('on success stores the new settings and keeps the rest of the state', () => {
    fc.assert(
      fc.property(stateArb(emptyHeld), validSamples, (state, samples) => {
        const expected = calibrate(samples, state.timingSettings, false);
        expect(expected.kind).toBe('success');
        if (expected.kind !== 'success') return;
        const out = applyCalibration(state, samples);
        expect(out.finishedPattern).toBeNull();
        expect(out.state.timingSettings).toEqual(expected.timingSettings);
        expect(out.state.calibratedFlag).toBe(true);
        expect(out.state.calibratedDashLimitMs).toBe(expected.timingSettings.dashLimitMs);
        expect(out.state.recentPresses).toEqual(expected.recentPresses);
        expect(out.state.heldSwitches.size).toBe(0);
        expect(out.state.pendingPattern).toBe(state.pendingPattern);
        expect(out.state.lastCountedReleaseMs).toBe(state.lastCountedReleaseMs);
        expect(out.state.mode).toBe(state.mode);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 17: Calibration succeeds only with enough valid, well-ordered samples
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12
  it('on failure returns the same state with the recalibration flag false', () => {
    fc.assert(
      fc.property(stateArb(emptyHeld), invalidSamples, (state, samples) => {
        const out = applyCalibration(state, samples);
        expect(out.state).toBe(state);
        expect(out.finishedPattern).toBeNull();
        expect(out.recalibrationFlag).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 17: Calibration succeeds only with enough valid, well-ordered samples
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12
  it('returns the same state while any switch is held, even with valid samples', () => {
    fc.assert(
      fc.property(stateArb(nonEmptyHeld), validSamples, (state, samples) => {
        const out = applyCalibration(state, samples);
        expect(out.state).toBe(state);
        expect(out.finishedPattern).toBeNull();
        expect(out.recalibrationFlag).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});

describe('recalibration flag properties', () => {
  // Local generators.
  const durations = (maxLength: number): fc.Arbitrary<number[]> =>
    fc.array(fc.integer({ min: 0, max: 4000 }), { minLength: 0, maxLength });

  /** Timing settings that obey the range rules, with a Dash_Limit often on or near a band edge. */
  const calibratedStateArb: fc.Arbitrary<InputState> = fc
    .record({
      minimumPressMs: fc.integer({ min: 0, max: 75 }),
      calibratedDashLimitMs: fc.integer({ min: 150, max: 3000 }),
      letterGapMs: fc.integer({ min: 500, max: 10000 }),
      pick: fc.constantFrom('lower', 'upper', 'inside', 'any'),
      offset: fc.double({ min: 0, max: 1, noNaN: true }),
      anyLimit: fc.integer({ min: 150, max: 3000 }),
      recentPresses: fc.record({ taps: durations(10), holds: durations(10) }),
    })
    .map(({ minimumPressMs, calibratedDashLimitMs, letterGapMs, pick, offset, anyLimit, recentPresses }) => {
      const band = computeDriftBand(calibratedDashLimitMs, minimumPressMs);
      const inside = band.lowerMs + Math.floor(offset * (band.upperMs - band.lowerMs));
      const wanted =
        pick === 'lower' ? band.lowerMs : pick === 'upper' ? band.upperMs : pick === 'inside' ? inside : anyLimit;
      const dashLimitMs = Math.min(3000, Math.max(150, 2 * minimumPressMs, wanted));
      const state: InputState = {
        ...createInitialInputState('one-switch'),
        timingSettings: { dashLimitMs, letterGapMs, minimumPressMs },
        recentPresses,
        calibratedFlag: true,
        calibratedDashLimitMs,
      };
      return state;
    });

  const pressDurationArb = fc.oneof(
    fc.integer({ min: 0, max: 400 }),
    fc.integer({ min: 0, max: 4000 }),
    fc.integer({ min: 0, max: 12000 }),
  );

  // Feature: switch-input, Property 14: The recalibration flag matches the drift-band edges
  // Validates: Requirements 7.13, 8.9, 9.12
  it('after a counted press the flag is true exactly at a drift band edge and state matches applyAdaptiveStep', () => {
    fc.assert(
      fc.property(calibratedStateArb, fc.integer({ min: 0, max: 100000 }), pressDurationArb, (state, startMs, d) => {
        const calibratedLimit = state.calibratedDashLimitMs;
        if (calibratedLimit === null) throw new Error('generator must calibrate');
        const down = transition(state, { kind: 'press-start', switchId: 'main', atMs: startMs });
        expect(down.recalibrationFlag).toBe(false);
        const out = transition(down.state, { kind: 'press-end', switchId: 'main', atMs: startMs + d });
        const { minimumPressMs, dashLimitMs } = state.timingSettings;
        if (d < minimumPressMs) {
          expect(out.recalibrationFlag).toBe(false);
          expect(out.state.timingSettings).toEqual(state.timingSettings);
          expect(out.state.recentPresses).toEqual(state.recentPresses);
          return;
        }
        const isDash = d >= dashLimitMs;
        expect(out.state.pendingPattern).toBe(isDash ? '-' : '.');
        const band = computeDriftBand(calibratedLimit, minimumPressMs);
        const newLimit = out.state.timingSettings.dashLimitMs;
        expect(out.recalibrationFlag).toBe(newLimit === band.lowerMs || newLimit === band.upperMs);
        const step = applyAdaptiveStep(state.recentPresses, d, isDash, state.timingSettings, calibratedLimit);
        expect(out.recalibrationFlag).toBe(step.recalibrationFlag);
        expect(out.state.timingSettings.dashLimitMs).toBe(step.dashLimitMs);
        expect(out.state.recentPresses).toEqual(step.recentPresses);
        expect(out.state.calibratedDashLimitMs).toBe(calibratedLimit);
      }),
      { numRuns: 500 },
    );
  });

  type Step = {
    readonly kind: 'start' | 'end' | 'tick' | 'mode';
    readonly switchId: SwitchId;
    readonly mode: SwitchMode;
    readonly delta: number;
  };

  const stepArb: fc.Arbitrary<Step> = fc.record({
    kind: fc.constantFrom<Step['kind']>('start', 'end', 'end', 'tick', 'mode'),
    switchId: fc.oneof(
      { weight: 5, arbitrary: fc.constant<SwitchId>('main') },
      { weight: 3, arbitrary: fc.constantFrom<SwitchId>('dot', 'dash', 'next') },
    ),
    mode: fc.constantFrom<SwitchMode>('one-switch', 'two-switch', 'three-switch'),
    delta: fc.oneof(fc.integer({ min: 0, max: 60 }), fc.integer({ min: 0, max: 2000 }), fc.integer({ min: 0, max: 5000 })),
  });

  const startStateArb: fc.Arbitrary<InputState> = fc
    .tuple(
      calibratedStateArb,
      fc.constantFrom<SwitchMode>('one-switch', 'one-switch', 'two-switch', 'three-switch'),
      fc.constantFrom('calibrated', 'calibrated', 'uncalibrated', 'flag-without-limit'),
    )
    .map(([state, mode, calibration]): InputState => {
      if (calibration === 'uncalibrated') return { ...state, mode, calibratedFlag: false, calibratedDashLimitMs: null };
      if (calibration === 'flag-without-limit') return { ...state, mode, calibratedDashLimitMs: null };
      return { ...state, mode };
    });

  // Feature: switch-input, Property 14: The recalibration flag matches the drift-band edges
  // Validates: Requirements 7.13, 8.9, 9.12
  it('the flag is false for every event that is not a counted press in calibrated 1-switch mode', () => {
    fc.assert(
      fc.property(startStateArb, fc.array(stepArb, { minLength: 1, maxLength: 40 }), (initial, steps) => {
        let state = initial;
        let nowMs = 1000;
        for (const step of steps) {
          nowMs += step.delta;
          const event: InputEvent =
            step.kind === 'start'
              ? { kind: 'press-start', switchId: step.switchId, atMs: nowMs }
              : step.kind === 'end'
                ? { kind: 'press-end', switchId: step.switchId, atMs: nowMs }
                : step.kind === 'tick'
                  ? { kind: 'time-passed', atMs: nowMs }
                  : { kind: 'mode-change', mode: step.mode };

          const heldStart = event.kind === 'press-end' ? state.heldSwitches.get(event.switchId) : undefined;
          const countedAdaptive =
            event.kind === 'press-end' &&
            state.mode === 'one-switch' &&
            event.switchId === 'main' &&
            state.calibratedFlag &&
            state.calibratedDashLimitMs !== null &&
            heldStart !== undefined &&
            event.atMs - heldStart >= state.timingSettings.minimumPressMs;

          const out = transition(state, event);
          if (countedAdaptive && event.kind === 'press-end' && heldStart !== undefined && state.calibratedDashLimitMs !== null) {
            const d = event.atMs - heldStart;
            const isDash = d >= state.timingSettings.dashLimitMs;
            const band = computeDriftBand(state.calibratedDashLimitMs, state.timingSettings.minimumPressMs);
            const newLimit = out.state.timingSettings.dashLimitMs;
            expect(out.recalibrationFlag).toBe(newLimit === band.lowerMs || newLimit === band.upperMs);
            const step2 = applyAdaptiveStep(
              state.recentPresses,
              d,
              isDash,
              state.timingSettings,
              state.calibratedDashLimitMs,
            );
            expect(out.state.timingSettings.dashLimitMs).toBe(step2.dashLimitMs);
            expect(out.state.recentPresses).toEqual(step2.recentPresses);
          } else {
            expect(out.recalibrationFlag).toBe(false);
          }
          state = out.state;
        }
      }),
      { numRuns: 300 },
    );
  });

  const rangeList = (min: number, max: number, minLength: number, maxLength: number): fc.Arbitrary<number[]> =>
    fc.array(fc.integer({ min, max }), { minLength, maxLength });

  const successSamples: fc.Arbitrary<CalibrationSamples> = fc.oneof(
    fc.record({
      tapDurationsMs: rangeList(0, 1000, 5, 12),
      holdDurationsMs: rangeList(1001, 20000, 5, 12),
      pauseDurationsMs: rangeList(0, 8000, 1, 5),
    }),
    // Small and large medians push the Dash_Limit onto the 150 and 3000 clamps.
    fc.record({
      tapDurationsMs: rangeList(0, 60, 5, 12),
      holdDurationsMs: rangeList(61, 200, 5, 12),
      pauseDurationsMs: rangeList(0, 8000, 1, 5),
    }),
    fc.record({
      tapDurationsMs: rangeList(4000, 6000, 5, 12),
      holdDurationsMs: rangeList(6001, 20000, 5, 12),
      pauseDurationsMs: rangeList(0, 8000, 1, 5),
    }),
  );

  const anyStateArb: fc.Arbitrary<InputState> = fc
    .tuple(calibratedStateArb, fc.constantFrom<SwitchMode>('one-switch', 'two-switch', 'three-switch'), fc.boolean())
    .map(([state, mode, calibrated]): InputState =>
      calibrated ? { ...state, mode } : { ...state, mode, calibratedFlag: false, calibratedDashLimitMs: null },
    );

  // Feature: switch-input, Property 14: The recalibration flag matches the drift-band edges
  // Validates: Requirements 7.13, 8.9, 9.12
  it('after a successful calibrate and applyCalibration the flag follows the band edges of the new limit', () => {
    fc.assert(
      fc.property(anyStateArb, successSamples, (state, samples) => {
        const expected = calibrate(samples, state.timingSettings, false);
        expect(expected.kind).toBe('success');
        if (expected.kind !== 'success') return;
        const band = computeDriftBand(expected.calibratedDashLimitMs, expected.timingSettings.minimumPressMs);
        const newLimit = expected.timingSettings.dashLimitMs;
        const shouldFlag = newLimit === band.lowerMs || newLimit === band.upperMs;
        expect(expected.recalibrationFlag).toBe(shouldFlag);
        const out = applyCalibration(state, samples);
        expect(out.recalibrationFlag).toBe(shouldFlag);
        expect(out.state.timingSettings.dashLimitMs).toBe(newLimit);
        expect(out.state.calibratedDashLimitMs).toBe(newLimit);
      }),
      { numRuns: 300 },
    );
  });

  // Feature: switch-input, Property 14: The recalibration flag matches the drift-band edges
  // Validates: Requirements 7.13, 8.9, 9.12
  it('the flag is false for a failed calibration', () => {
    fc.assert(
      fc.property(anyStateArb, successSamples, (state, samples) => {
        const swapped: CalibrationSamples = {
          ...samples,
          tapDurationsMs: samples.holdDurationsMs,
          holdDurationsMs: samples.tapDurationsMs,
        };
        const out = applyCalibration(state, swapped);
        expect(out.state).toBe(state);
        expect(out.recalibrationFlag).toBe(false);
        const held: InputState = { ...state, heldSwitches: new Map<SwitchId, number>([['main', 5]]) };
        const out2 = applyCalibration(held, samples);
        expect(out2.state).toBe(held);
        expect(out2.recalibrationFlag).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});

describe('hold progress properties', () => {
  // Local generators.
  const timingArb: fc.Arbitrary<TimingSettings> = fc
    .record({
      minimumPressMs: fc.integer({ min: 0, max: 200 }),
      extraMs: fc.integer({ min: 0, max: 2800 }),
      letterGapMs: fc.integer({ min: 500, max: 10000 }),
    })
    .map(({ minimumPressMs, extraMs, letterGapMs }) => ({
      minimumPressMs,
      dashLimitMs: Math.min(3000, Math.max(150, 2 * minimumPressMs) + extraMs),
      letterGapMs,
    }));

  // Feature: switch-input, Property 3: Hold progress agrees with 1-switch release classification
  // Validates: Requirements 3.9
  it('hold progress isDash equals the character a 1-switch release appends', () => {
    fc.assert(
      fc.property(
        timingArb,
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 4000 }),
        fc.boolean(),
        (timing, startMs, offset, nearLimit) => {
          // Mix wide random elapsed values with values right around the dash limit.
          const raw = nearLimit ? timing.dashLimitMs - 2 + (offset % 5) : offset;
          const elapsed = Math.max(timing.minimumPressMs, raw);
          const base = createInitialInputState('one-switch');
          const state: InputState = { ...base, timingSettings: timing };
          const pressed = transition(state, { kind: 'press-start', switchId: 'main', atMs: startMs });
          const released = transition(pressed.state, {
            kind: 'press-end',
            switchId: 'main',
            atMs: startMs + elapsed,
          });
          expect(released.state.pendingPattern).toMatch(/^[.-]$/);
          const { isDash } = computeHoldProgress(startMs, startMs + elapsed, timing.dashLimitMs);
          expect(isDash).toBe(released.state.pendingPattern === '-');
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('1-switch classification properties', () => {
  // Local generators.
  const timingArb: fc.Arbitrary<TimingSettings> = fc
    .record({
      minimumPressMs: fc.integer({ min: 0, max: 200 }),
      dashLimitMs: fc.integer({ min: 150, max: 3000 }),
      letterGapMs: fc.integer({ min: 500, max: 10000 }),
    })
    .map(({ minimumPressMs, dashLimitMs, letterGapMs }) => ({
      minimumPressMs: Math.min(minimumPressMs, Math.floor(dashLimitMs / 2)),
      dashLimitMs,
      letterGapMs,
    }));

  const patternArb: fc.Arbitrary<string> = fc
    .array(fc.constantFrom('.', '-'), { maxLength: 6 })
    .map((chars) => chars.join(''));

  // Duration biased toward the three class boundaries, and sometimes negative.
  const durationArb = (t: TimingSettings): fc.Arbitrary<number> =>
    fc.oneof(
      fc.integer({ min: -2000, max: 4000 }),
      fc.integer({ min: -3, max: 3 }).map((d) => t.minimumPressMs + d),
      fc.integer({ min: -3, max: 3 }).map((d) => t.dashLimitMs + d),
    );

  const scenarioArb = fc.record({
    timing: timingArb,
    pattern: patternArb,
    pressStartMs: fc.integer({ min: 2000, max: 1_000_000 }),
    lastRelease: fc.option(fc.integer({ min: 0, max: 1_000_000 }), { nil: null }),
  }).chain((base) =>
    durationArb(base.timing).map((durationMs) => ({ ...base, durationMs })),
  );

  // Feature: switch-input, Property 4: 1-switch release classifies by duration against the dash limit
  // Validates: Requirements 2.2, 2.3, 2.4, 2.10
  it('a release is ignored, a dot, or a dash depending on its duration', () => {
    fc.assert(
      fc.property(scenarioArb, ({ timing, pattern, pressStartMs, lastRelease, durationMs }) => {
        const state: InputState = {
          ...createInitialInputState('one-switch'),
          timingSettings: timing,
          pendingPattern: pattern,
          lastCountedReleaseMs: lastRelease,
          heldSwitches: new Map<SwitchId, number>([['main', pressStartMs]]),
        };
        const endMs = pressStartMs + durationMs;
        const out = transition(state, { kind: 'press-end', switchId: 'main', atMs: endMs });

        expect(out.state.heldSwitches.has('main')).toBe(false);
        expect(out.finishedPattern).toBeNull();

        if (durationMs < timing.minimumPressMs) {
          expect(out.state.pendingPattern).toBe(pattern);
          expect(out.state.lastCountedReleaseMs).toBe(lastRelease);
        } else {
          const symbol = durationMs < timing.dashLimitMs ? '.' : '-';
          expect(out.state.pendingPattern).toBe(pattern + symbol);
          expect(out.state.pendingPattern.length).toBe(pattern.length + 1);
          expect(out.state.lastCountedReleaseMs).toBe(endMs);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('2-switch and 3-switch classification properties', () => {
  // Local generators.
  const timingArb: fc.Arbitrary<TimingSettings> = fc
    .record({
      minimumPressMs: fc.integer({ min: 0, max: 200 }),
      dashLimitMs: fc.integer({ min: 150, max: 3000 }),
      letterGapMs: fc.integer({ min: 500, max: 10000 }),
    })
    .map(({ minimumPressMs, dashLimitMs, letterGapMs }) => ({
      minimumPressMs: Math.min(minimumPressMs, Math.floor(dashLimitMs / 2)),
      dashLimitMs,
      letterGapMs,
    }));

  const patternArb: fc.Arbitrary<string> = fc
    .array(fc.constantFrom('.', '-'), { maxLength: 6 })
    .map((chars) => chars.join(''));

  // Duration near the Minimum_Press boundary, near the Dash_Limit, far above it, or negative.
  const durationArb = (t: TimingSettings): fc.Arbitrary<number> =>
    fc.oneof(
      fc.integer({ min: -2000, max: 5000 }),
      fc.integer({ min: -3, max: 3 }).map((d) => t.minimumPressMs + d),
      fc.integer({ min: -3, max: 3 }).map((d) => t.dashLimitMs + d),
      fc.integer({ min: 5000, max: 100_000 }),
    );

  const scenarioArb = fc
    .record({
      mode: fc.constantFrom<SwitchMode>('two-switch', 'three-switch'),
      switchId: fc.constantFrom<SwitchId>('dot', 'dash'),
      timing: timingArb,
      pattern: patternArb,
      pressStartMs: fc.integer({ min: 2000, max: 1_000_000 }),
      lastRelease: fc.option(fc.integer({ min: 0, max: 1_000_000 }), { nil: null }),
    })
    .chain((base) => durationArb(base.timing).map((durationMs) => ({ ...base, durationMs })));

  // Feature: switch-input, Property 5: 2-switch and 3-switch releases append their own symbol regardless of length
  // Validates: Requirements 4.2, 4.3, 4.4, 4.6, 5.2, 5.3, 5.6, 5.8
  it('a release appends its own symbol at any length, or is ignored below Minimum_Press', () => {
    fc.assert(
      fc.property(
        scenarioArb,
        ({ mode, switchId, timing, pattern, pressStartMs, lastRelease, durationMs }) => {
          const initialRelease = mode === 'two-switch' ? lastRelease : null;
          const state: InputState = {
            ...createInitialInputState(mode),
            timingSettings: timing,
            pendingPattern: pattern,
            lastCountedReleaseMs: initialRelease,
            heldSwitches: new Map<SwitchId, number>([[switchId, pressStartMs]]),
          };
          const endMs = pressStartMs + durationMs;
          const out = transition(state, { kind: 'press-end', switchId, atMs: endMs });

          expect(out.state.heldSwitches.has(switchId)).toBe(false);
          expect(out.finishedPattern).toBeNull();

          if (durationMs < timing.minimumPressMs) {
            expect(out.state.pendingPattern).toBe(pattern);
            expect(out.state.lastCountedReleaseMs).toBe(initialRelease);
          } else {
            const symbol = switchId === 'dot' ? '.' : '-';
            expect(out.state.pendingPattern).toBe(pattern + symbol);
            expect(out.state.lastCountedReleaseMs).toBe(mode === 'two-switch' ? endMs : null);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  // Feature: switch-input, Property 5: 2-switch and 3-switch releases append their own symbol regardless of length
  // Validates: Requirements 4.2, 4.3, 4.4, 4.6, 5.2, 5.3, 5.6, 5.8
  it('3-switch next with a counted press and a non-empty pattern ends the letter', () => {
    fc.assert(
      fc.property(
        timingArb,
        patternArb.filter((p) => p !== ''),
        fc.integer({ min: 2000, max: 1_000_000 }),
        fc.integer({ min: 0, max: 100_000 }),
        (timing, pattern, pressStartMs, extraMs) => {
          const state: InputState = {
            ...createInitialInputState('three-switch'),
            timingSettings: timing,
            pendingPattern: pattern,
            heldSwitches: new Map<SwitchId, number>([['next', pressStartMs]]),
          };
          const out = transition(state, {
            kind: 'press-end',
            switchId: 'next',
            atMs: pressStartMs + timing.minimumPressMs + extraMs,
          });
          expect(out.finishedPattern).toBe(pattern);
          expect(out.state.pendingPattern).toBe('');
          expect(out.state.lastCountedReleaseMs).toBeNull();
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('letter-gap timeout properties', () => {
  // Local generators.
  type TimedMode = 'one-switch' | 'two-switch';

  interface GapCase {
    readonly mode: TimedMode;
    readonly state: InputState;
    readonly gap: number;
    readonly releaseMs: number;
    readonly pattern: string;
    readonly switchId: SwitchId;
  }

  const gapCaseArb: fc.Arbitrary<GapCase> = fc
    .record({
      mode: fc.constantFrom<TimedMode>('one-switch', 'two-switch'),
      gap: fc.integer({ min: 500, max: 10000 }),
      releaseMs: fc.integer({ min: 0, max: 100000 }),
      pattern: fc.stringMatching(/^[.-]{1,8}$/),
      dashSide: fc.boolean(),
    })
    .map(({ mode, gap, releaseMs, pattern, dashSide }) => {
      const switchId: SwitchId = mode === 'one-switch' ? 'main' : dashSide ? 'dash' : 'dot';
      const state: InputState = {
        ...createInitialInputState(mode),
        timingSettings: { ...DEFAULT_TIMING_SETTINGS, letterGapMs: gap },
        pendingPattern: pattern,
        lastCountedReleaseMs: releaseMs,
      };
      return { mode, state, gap, releaseMs, pattern, switchId };
    });

  // Elapsed times at or after the gap (the gap itself is always included).
  const atOrAfterGapArb = (gap: number): fc.Arbitrary<number> =>
    fc.oneof(fc.constant(gap), fc.integer({ min: gap, max: gap + 20000 }));

  // Elapsed times before the gap (exactly one ms before is always included).
  const beforeGapArb = (gap: number): fc.Arbitrary<number> =>
    fc.oneof(fc.constant(gap - 1), fc.constant(0), fc.integer({ min: 0, max: gap - 1 }));

  // Feature: switch-input, Property 6: Letter-gap timeout ends a letter at or after the gap, however it is triggered
  // Validates: Requirements 2.5, 2.6, 2.11, 2.12, 4.7, 4.8, 4.11, 4.12, 4.13
  it('time-passed at or after the gap returns the pattern and clears pattern and release', () => {
    fc.assert(
      fc.property(
        gapCaseArb.chain((c) => atOrAfterGapArb(c.gap).map((elapsed) => ({ c, elapsed }))),
        ({ c, elapsed }) => {
          const out = transition(c.state, { kind: 'time-passed', atMs: c.releaseMs + elapsed });
          expect(out.finishedPattern).toBe(c.pattern);
          expect(out.state.pendingPattern).toBe('');
          expect(out.state.lastCountedReleaseMs).toBeNull();
          expect(out.state.mode).toBe(c.mode);
          expect(out.state.timingSettings).toEqual(c.state.timingSettings);
          expect(out.state.heldSwitches.size).toBe(0);
          expect(out.recalibrationFlag).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 6: Letter-gap timeout ends a letter at or after the gap, however it is triggered
  // Validates: Requirements 2.5, 2.6, 2.11, 2.12, 4.7, 4.8, 4.11, 4.12, 4.13
  it('time-passed before the gap changes nothing', () => {
    fc.assert(
      fc.property(
        gapCaseArb.chain((c) => beforeGapArb(c.gap).map((elapsed) => ({ c, elapsed }))),
        ({ c, elapsed }) => {
          const out = transition(c.state, { kind: 'time-passed', atMs: c.releaseMs + elapsed });
          expect(out.finishedPattern).toBeNull();
          expect(out.state).toEqual(c.state);
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 6: Letter-gap timeout ends a letter at or after the gap, however it is triggered
  // Validates: Requirements 2.5, 2.6, 2.11, 2.12, 4.7, 4.8, 4.11, 4.12, 4.13
  it('a time-passed event earlier than the last counted release counts as 0 ms elapsed', () => {
    fc.assert(
      fc.property(
        gapCaseArb.chain((c) =>
          fc.integer({ min: 0, max: c.releaseMs }).map((atMs) => ({ c, atMs })),
        ),
        ({ c, atMs }) => {
          const out = transition(c.state, { kind: 'time-passed', atMs });
          expect(out.finishedPattern).toBeNull();
          expect(out.state).toEqual(c.state);
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: switch-input, Property 6: Letter-gap timeout ends a letter at or after the gap, however it is triggered
  // Validates: Requirements 2.5, 2.6, 2.11, 2.12, 4.7, 4.8, 4.11, 4.12, 4.13
  it('press-start at or after the gap returns the old pattern and holds the new switch', () => {
    fc.assert(
      fc.property(
        gapCaseArb.chain((c) => atOrAfterGapArb(c.gap).map((elapsed) => ({ c, elapsed }))),
        ({ c, elapsed }) => {
          const atMs = c.releaseMs + elapsed;
          const out = transition(c.state, { kind: 'press-start', switchId: c.switchId, atMs });
          expect(out.finishedPattern).toBe(c.pattern);
          expect(out.state.pendingPattern).toBe('');
          expect(out.state.lastCountedReleaseMs).toBeNull();
          expect(out.state.heldSwitches.get(c.switchId)).toBe(atMs);
          expect(out.state.heldSwitches.size).toBe(1);
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 6: Letter-gap timeout ends a letter at or after the gap, however it is triggered
  // Validates: Requirements 2.5, 2.6, 2.11, 2.12, 4.7, 4.8, 4.11, 4.12, 4.13
  it('press-start before the gap keeps the pattern and only holds the switch', () => {
    fc.assert(
      fc.property(
        gapCaseArb.chain((c) => beforeGapArb(c.gap).map((elapsed) => ({ c, elapsed }))),
        ({ c, elapsed }) => {
          const atMs = c.releaseMs + elapsed;
          const out = transition(c.state, { kind: 'press-start', switchId: c.switchId, atMs });
          expect(out.finishedPattern).toBeNull();
          expect(out.state.pendingPattern).toBe(c.pattern);
          expect(out.state.lastCountedReleaseMs).toBe(c.releaseMs);
          expect(out.state.heldSwitches.get(c.switchId)).toBe(atMs);
          expect(out.state.heldSwitches.size).toBe(1);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('no-op event properties', () => {
  // Local generators.
  const VALID_SWITCHES: Record<SwitchMode, readonly SwitchId[]> = {
    'one-switch': ['main'],
    'two-switch': ['dot', 'dash'],
    'three-switch': ['dot', 'dash', 'next'],
  };

  const modeArb: fc.Arbitrary<SwitchMode> = fc.constantFrom(...MODES);
  const timedModeArb: fc.Arbitrary<SwitchMode> = fc.constantFrom<SwitchMode>('one-switch', 'two-switch');
  const patternArb: fc.Arbitrary<string> = fc
    .array(fc.constantFrom('.', '-'), { minLength: 0, maxLength: 8 })
    .map((chars) => chars.join(''));
  const nonEmptyPatternArb: fc.Arbitrary<string> = fc
    .array(fc.constantFrom('.', '-'), { minLength: 1, maxLength: 8 })
    .map((chars) => chars.join(''));
  const timeArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 100000 });
  const startTimesArb: fc.Arbitrary<number[]> = fc.array(timeArb, { minLength: 3, maxLength: 3 });
  const gapArb: fc.Arbitrary<number> = fc.integer({ min: 500, max: 10000 });

  function buildState(
    mode: SwitchMode,
    pattern: string,
    held: readonly SwitchId[],
    startTimes: readonly number[],
    releaseMs: number | null,
    letterGapMs: number,
  ): InputState {
    const base = createInitialInputState(mode);
    const heldSwitches = new Map<SwitchId, number>();
    held.forEach((id, index) => heldSwitches.set(id, startTimes[index] ?? 0));
    return {
      ...base,
      pendingPattern: pattern,
      heldSwitches,
      lastCountedReleaseMs: releaseMs,
      timingSettings: { ...DEFAULT_TIMING_SETTINGS, letterGapMs },
    };
  }

  interface Case {
    readonly mode: SwitchMode;
    readonly state: InputState;
    readonly held: readonly SwitchId[];
    readonly notHeld: readonly SwitchId[];
  }

  /** A state in any mode with a random subset of switches held (at least `minHeld`). */
  const caseArb = (minHeld: number, patternGen: fc.Arbitrary<string> = patternArb): fc.Arbitrary<Case> =>
    modeArb.chain((mode) =>
      fc
        .tuple(
          patternGen,
          fc.subarray([...VALID_SWITCHES[mode]], { minLength: Math.min(minHeld, VALID_SWITCHES[mode].length) }),
          startTimesArb,
          fc.option(timeArb, { nil: null }),
          gapArb,
        )
        .map(([pattern, held, startTimes, releaseMs, gap]) => ({
          mode,
          state: buildState(mode, pattern, held, startTimes, releaseMs, gap),
          held,
          notHeld: VALID_SWITCHES[mode].filter((id) => !held.includes(id)),
        })),
    );

  const expectNoOp = (before: InputState, out: ReturnType<typeof transition>): void => {
    expect(out.state).toBe(before);
    expect(out.finishedPattern).toBeNull();
    expect(out.recalibrationFlag).toBe(false);
  };

  // Feature: switch-input, Property 7: Held switches, stray events, and wrong-mode ids never change state
  // Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9
  it('a press-start for an already held switch (Key_Repeat) changes nothing', () => {
    fc.assert(
      fc.property(caseArb(1), timeArb, ({ state, held }, atMs) => {
        for (const switchId of held) {
          const before = new Map(state.heldSwitches);
          const out = transition(state, { kind: 'press-start', switchId, atMs });
          expectNoOp(state, out);
          expect(state.heldSwitches).toEqual(before);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 7: Held switches, stray events, and wrong-mode ids never change state
  // Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9
  it('a press-end for a switch that is not held changes nothing', () => {
    fc.assert(
      fc.property(caseArb(0), timeArb, ({ state, notHeld }, atMs) => {
        for (const switchId of notHeld) {
          const out = transition(state, { kind: 'press-end', switchId, atMs });
          expectNoOp(state, out);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 7: Held switches, stray events, and wrong-mode ids never change state
  // Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9
  it('press-start and press-end with a switch id that is invalid for the mode change nothing', () => {
    fc.assert(
      fc.property(caseArb(0), timeArb, ({ mode, state }, atMs) => {
        for (const switchId of WRONG_SWITCH[mode]) {
          expectNoOp(state, transition(state, { kind: 'press-start', switchId, atMs }));
          expectNoOp(state, transition(state, { kind: 'press-end', switchId, atMs }));
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 7: Held switches, stray events, and wrong-mode ids never change state
  // Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9
  it('time-passed while any switch is held keeps the pattern in 1-switch and 2-switch mode', () => {
    fc.assert(
      fc.property(
        timedModeArb.chain((mode) =>
          fc.tuple(
            fc.constant(mode),
            nonEmptyPatternArb,
            fc.subarray([...VALID_SWITCHES[mode]], { minLength: 1 }),
            startTimesArb,
            fc.option(timeArb, { nil: null }),
            gapArb,
            fc.integer({ min: 0, max: 10000000 }),
          ),
        ),
        ([mode, pattern, held, startTimes, releaseMs, gap, atMs]) => {
          const state = buildState(mode, pattern, held, startTimes, releaseMs, gap);
          const out = transition(state, { kind: 'time-passed', atMs });
          expectNoOp(state, out);
          expect(pendingPatternOf(out.state)).toBe(pattern);
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 7: Held switches, stray events, and wrong-mode ids never change state
  // Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9
  it('time-passed in 3-switch mode never changes the state, held or not', () => {
    fc.assert(
      fc.property(
        patternArb,
        fc.subarray([...VALID_SWITCHES['three-switch']]),
        startTimesArb,
        gapArb,
        fc.integer({ min: 0, max: 10000000 }),
        (pattern, held, startTimes, gap, atMs) => {
          const state = buildState('three-switch', pattern, held, startTimes, null, gap);
          expectNoOp(state, transition(state, { kind: 'time-passed', atMs }));
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 7: Held switches, stray events, and wrong-mode ids never change state
  // Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9
  it('time-passed with an empty pattern changes nothing in every mode', () => {
    fc.assert(
      fc.property(caseArb(0, fc.constant('')), fc.integer({ min: 0, max: 10000000 }), ({ state }, atMs) => {
        expectNoOp(state, transition(state, { kind: 'time-passed', atMs }));
      }),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 7: Held switches, stray events, and wrong-mode ids never change state
  // Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9
  it('a press-start for a different, not held switch only holds it and keeps the pattern', () => {
    fc.assert(
      fc.property(
        modeArb.chain((mode) =>
          fc
            .tuple(
              fc.constant(mode),
              patternArb,
              fc.constantFrom(...VALID_SWITCHES[mode]),
              startTimesArb,
              timeArb,
              gapArb,
            )
            .chain(([m, pattern, target, startTimes, releaseMs, gap]) =>
              fc
                .tuple(
                  fc.subarray(VALID_SWITCHES[m].filter((id) => id !== target)),
                  fc.integer({ min: 0, max: gap - 1 }),
                )
                .map(([held, offset]) => ({ m, pattern, target, startTimes, releaseMs, gap, held, offset })),
            ),
        ),
        ({ m, pattern, target, startTimes, releaseMs, gap, held, offset }) => {
          const state = buildState(m, pattern, held, startTimes, releaseMs, gap);
          const atMs = releaseMs + offset;
          const out = transition(state, { kind: 'press-start', switchId: target, atMs });
          expect(out.state.pendingPattern).toBe(pattern);
          expect(out.finishedPattern).toBeNull();
          expect(out.recalibrationFlag).toBe(false);
          expect(out.state.heldSwitches.get(target)).toBe(atMs);
          expect(out.state.heldSwitches.size).toBe(held.length + 1);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('key repeat invisibility properties', () => {
  // Local generators.
  type RepeatMode = 'two-switch' | 'three-switch';

  interface Step {
    readonly switchId: SwitchId;
    readonly gapMs: number;
    readonly durationMs: number;
    /** Offsets from the press start, sorted, each between 0 and the duration. */
    readonly repeatOffsetsMs: readonly number[];
    /** Optional time-passed event after the release, this many ms later. */
    readonly tickAfterMs: number | null;
  }

  const SWITCHES: Record<RepeatMode, readonly SwitchId[]> = {
    'two-switch': ['dot', 'dash'],
    'three-switch': ['dot', 'dash', 'next'],
  };

  const stepArb = (mode: RepeatMode): fc.Arbitrary<Step> =>
    fc
      .tuple(
        fc.constantFrom(...SWITCHES[mode]),
        fc.integer({ min: 0, max: 4000 }),
        fc.integer({ min: 0, max: 2500 }),
      )
      .chain(([switchId, gapMs, durationMs]) =>
        fc
          .tuple(
            fc.array(fc.integer({ min: 0, max: durationMs }), { minLength: 0, maxLength: 6 }),
            fc.option(fc.integer({ min: 0, max: 3000 }), { nil: null }),
          )
          .map(([offsets, tickAfterMs]) => ({
            switchId,
            gapMs,
            durationMs,
            repeatOffsetsMs: [...offsets].sort((a, b) => a - b),
            tickAfterMs,
          })),
      );

  const caseArb: fc.Arbitrary<{ mode: RepeatMode; steps: readonly Step[] }> = fc
    .constantFrom<RepeatMode>('two-switch', 'three-switch')
    .chain((mode) =>
      fc.array(stepArb(mode), { minLength: 1, maxLength: 20 }).map((steps) => ({ mode, steps })),
    );

  function buildEvents(steps: readonly Step[], withRepeats: boolean): InputEvent[] {
    const events: InputEvent[] = [];
    let now = 0;
    for (const step of steps) {
      const startMs = now + step.gapMs;
      const endMs = startMs + step.durationMs;
      events.push({ kind: 'press-start', switchId: step.switchId, atMs: startMs });
      if (withRepeats) {
        for (const offset of step.repeatOffsetsMs) {
          events.push({ kind: 'press-start', switchId: step.switchId, atMs: startMs + offset });
        }
      }
      events.push({ kind: 'press-end', switchId: step.switchId, atMs: endMs });
      now = endMs;
      if (step.tickAfterMs !== null) {
        now = endMs + step.tickAfterMs;
        events.push({ kind: 'time-passed', atMs: now });
      }
    }
    return events;
  }

  function replay(mode: RepeatMode, events: readonly InputEvent[]): { state: InputState; finished: string[] } {
    let state = createInitialInputState(mode);
    const finished: string[] = [];
    for (const event of events) {
      const out = transition(state, event);
      state = out.state;
      if (out.finishedPattern !== null) {
        finished.push(out.finishedPattern);
      }
    }
    return { state, finished };
  }

  // Feature: switch-input, Property 8: Held-switch key repeat is invisible to the result
  // Validates: Requirements 4.15, 5.11
  it('extra press-start events for a held switch do not change the result', () => {
    fc.assert(
      fc.property(caseArb, ({ mode, steps }) => {
        const plain = replay(mode, buildEvents(steps, false));
        const repeated = replay(mode, buildEvents(steps, true));
        expect(repeated.state.pendingPattern).toBe(plain.state.pendingPattern);
        expect(repeated.finished).toEqual(plain.finished);
        if (mode === 'two-switch') {
          expect(repeated.state.lastCountedReleaseMs).toBe(plain.state.lastCountedReleaseMs);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('pending pattern growth properties', () => {
  // Local generators.
  const ALL_SWITCHES: readonly SwitchId[] = ['main', 'dot', 'dash', 'next'];

  interface Step {
    readonly kind: 'start' | 'end' | 'tick' | 'mode';
    /** Picks a switch from the held ones (end, repeat) or from all ids. */
    readonly pick: number;
    readonly useHeld: boolean;
    readonly deltaMs: number;
    readonly badTime: number | null;
    readonly mode: SwitchMode;
  }

  const stepArb: fc.Arbitrary<Step> = fc.record({
    kind: fc.constantFrom<Step['kind']>('start', 'start', 'end', 'end', 'end', 'tick', 'mode'),
    pick: fc.nat({ max: 1000 }),
    useHeld: fc.boolean(),
    deltaMs: fc.oneof(fc.integer({ min: 0, max: 200 }), fc.integer({ min: 0, max: 4000 })),
    badTime: fc.option(fc.constantFrom(Number.NaN, -1, Infinity, -Infinity), { nil: null }),
    mode: fc.constantFrom<SwitchMode>(...MODES),
  });

  const caseArb = fc.record({
    mode: fc.constantFrom<SwitchMode>(...MODES),
    dashLimitMs: fc.integer({ min: 150, max: 1500 }),
    letterGapMs: fc.integer({ min: 500, max: 3000 }),
    minimumPressMs: fc.integer({ min: 0, max: 75 }),
    steps: fc.array(stepArb, { minLength: 1, maxLength: 60 }),
  });

  function isCountedPress(state: InputState, event: InputEvent): boolean {
    if (event.kind !== 'press-end') return false;
    const valid =
      state.mode === 'one-switch'
        ? event.switchId === 'main'
        : state.mode === 'two-switch'
          ? event.switchId === 'dot' || event.switchId === 'dash'
          : event.switchId === 'dot' || event.switchId === 'dash' || event.switchId === 'next';
    if (!valid || !Number.isFinite(event.atMs) || event.atMs < 0) return false;
    const startMs = state.heldSwitches.get(event.switchId);
    if (startMs === undefined) return false;
    if (event.atMs - startMs < state.timingSettings.minimumPressMs) return false;
    return !(state.mode === 'three-switch' && event.switchId === 'next');
  }

  // Feature: switch-input, Property 9: Pending pattern grows by at most one valid character per event
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.8, 9.9, 9.10
  it('the pending pattern only grows by one valid character on a counted press end', () => {
    fc.assert(
      fc.property(caseArb, ({ mode, dashLimitMs, letterGapMs, minimumPressMs, steps }) => {
        let state: InputState = {
          ...createInitialInputState(mode),
          timingSettings: { dashLimitMs, letterGapMs, minimumPressMs },
        };
        let now = 0;
        for (const step of steps) {
          const held = [...state.heldSwitches.keys()];
          const switchId: SwitchId =
            step.useHeld && held.length > 0
              ? held[step.pick % held.length]
              : ALL_SWITCHES[step.pick % ALL_SWITCHES.length];
          if (step.badTime === null) now += step.deltaMs;
          const atMs = step.badTime ?? now;
          const event: InputEvent =
            step.kind === 'start'
              ? { kind: 'press-start', switchId, atMs }
              : step.kind === 'end'
                ? { kind: 'press-end', switchId, atMs }
                : step.kind === 'tick'
                  ? { kind: 'time-passed', atMs }
                  : { kind: 'mode-change', mode: step.mode };

          const before = state;
          const oldPattern = pendingPatternOf(before);
          const out = transition(before, event);
          state = out.state;
          const newPattern = pendingPatternOf(state);

          expect(newPattern).toMatch(/^[.-]*$/);

          if (event.kind === 'mode-change') {
            expect(out.finishedPattern).toBeNull();
            expect(newPattern).toBe('');
          } else if (out.finishedPattern === null) {
            if (newPattern !== oldPattern) {
              expect(newPattern.length).toBe(oldPattern.length + 1);
              expect(newPattern.startsWith(oldPattern)).toBe(true);
              expect(isCountedPress(before, event)).toBe(true);
            }
          } else {
            // A finished letter is the pattern from just before the event, and it is cleared.
            expect(out.finishedPattern).toBe(oldPattern);
            expect(out.finishedPattern).toMatch(/^[.-]+$/);
            expect(newPattern).toBe('');
          }

          if (event.kind !== 'press-end' && event.kind !== 'mode-change') {
            // Press starts, key repeats and time passing never add a character.
            expect(newPattern.length).toBeLessThanOrEqual(oldPattern.length);
          }
          if (event.kind === 'press-end' && !isCountedPress(before, event)) {
            expect(newPattern.length).toBeLessThanOrEqual(oldPattern.length);
          }

          const matches = matchingCharacters(newPattern);
          if (newPattern.length === 1) {
            expect(matches.length).toBeGreaterThan(0);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('3-switch next switch properties', () => {
  // Local generators.
  const patternArb: fc.Arbitrary<string> = fc
    .array(fc.constantFrom('.', '-'), { minLength: 0, maxLength: 12 })
    .map((chars) => chars.join(''));

  const caseArb = fc.record({
    dashLimitMs: fc.integer({ min: 150, max: 3000 }),
    letterGapMs: fc.integer({ min: 500, max: 10000 }),
    minimumPressMs: fc.integer({ min: 0, max: 200 }),
    pattern: patternArb,
    // Start is at least 500 so a negative duration of up to -500 still gives a valid timestamp.
    startMs: fc.integer({ min: 500, max: 100000 }),
    short: fc.boolean(),
    offset: fc.integer({ min: 0, max: 500 }),
    longExtra: fc.integer({ min: 0, max: 5000 }),
    otherHeld: fc.boolean(),
    tickTimes: fc.array(fc.integer({ min: 0, max: 1000000000 }), { minLength: 1, maxLength: 10 }),
  });

  // Feature: switch-input, Property 10: Next-switch release ends a 3-switch letter immediately, with no timer
  // Validates: Requirements 5.4, 5.5, 5.10
  it('releasing next ends the letter at once, and time never changes the state', () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        const held = new Map<SwitchId, number>([['next', c.startMs]]);
        if (c.otherHeld) held.set('dot', c.startMs - 100);
        const start: InputState = {
          ...createInitialInputState('three-switch'),
          timingSettings: {
            dashLimitMs: c.dashLimitMs,
            letterGapMs: c.letterGapMs,
            minimumPressMs: c.minimumPressMs,
          },
          pendingPattern: c.pattern,
          heldSwitches: held,
        };

        // Time passing while next is held changes nothing.
        for (const atMs of c.tickTimes) {
          const out = transition(start, { kind: 'time-passed', atMs });
          expect(out.state).toBe(start);
          expect(out.finishedPattern).toBeNull();
        }

        const durationMs = c.short ? c.minimumPressMs - 1 - c.offset : c.minimumPressMs + c.longExtra;
        const out = transition(start, { kind: 'press-end', switchId: 'next', atMs: c.startMs + durationMs });

        expect(out.state.heldSwitches.has('next')).toBe(false);
        expect(out.state.heldSwitches.has('dot')).toBe(c.otherHeld);
        expect(out.state.lastCountedReleaseMs).toBeNull();
        expect(out.recalibrationFlag).toBe(false);
        expect(out.state.timingSettings).toEqual(start.timingSettings);

        if (!c.short && c.pattern !== '') {
          expect(out.finishedPattern).toBe(c.pattern);
          expect(out.state.pendingPattern).toBe('');
        } else if (!c.short) {
          expect(out.finishedPattern).toBeNull();
          expect(out.state.pendingPattern).toBe('');
        } else {
          expect(out.finishedPattern).toBeNull();
          expect(out.state.pendingPattern).toBe(c.pattern);
        }

        // No timer: time passing after the release changes nothing and finishes nothing.
        for (const atMs of c.tickTimes) {
          const later = transition(out.state, { kind: 'time-passed', atMs: c.startMs + durationMs + atMs });
          expect(later.state).toBe(out.state);
          expect(later.finishedPattern).toBeNull();
          expect(later.state.lastCountedReleaseMs).toBeNull();
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('2-switch and 3-switch timing isolation properties', () => {
  // Local generators.
  type FixedMode = 'two-switch' | 'three-switch';
  const SWITCHES: readonly SwitchId[] = ['main', 'dot', 'dash', 'next'];

  const modeArb: fc.Arbitrary<FixedMode> = fc.constantFrom<FixedMode>('two-switch', 'three-switch');

  const timingArb: fc.Arbitrary<TimingSettings> = fc.record({
    dashLimitMs: fc.integer({ min: 150, max: 3000 }),
    letterGapMs: fc.integer({ min: 500, max: 10000 }),
    minimumPressMs: fc.integer({ min: 0, max: 200 }),
  });

  const windowArb: fc.Arbitrary<number[]> = fc.array(fc.integer({ min: 0, max: 6000 }), {
    minLength: 0,
    maxLength: 10,
  });

  const startArb = fc.record({
    mode: modeArb,
    timingSettings: timingArb,
    calibratedFlag: fc.boolean(),
    calibratedDashLimitMs: fc.option(fc.integer({ min: 150, max: 3000 }), { nil: null }),
    taps: windowArb,
    holds: windowArb,
    pendingPattern: fc
      .array(fc.constantFrom('.', '-'), { minLength: 0, maxLength: 6 })
      .map((chars) => chars.join('')),
    lastCountedReleaseMs: fc.option(fc.integer({ min: 0, max: 100000 }), { nil: null }),
  });

  // Each step is a time gap (sometimes very long, so presses of any length occur) plus an event shape.
  const stepArb = fc.record({
    kind: fc.constantFrom('press-start', 'press-end', 'time-passed'),
    switchId: fc.constantFrom(...SWITCHES),
    gapMs: fc.oneof(fc.integer({ min: 0, max: 600 }), fc.integer({ min: 0, max: 10000 }), fc.integer({ min: 0, max: 5000000 })),
  });

  const stepsArb = fc.array(stepArb, { minLength: 1, maxLength: 40 });

  // Feature: switch-input, Property 16: 2-switch and 3-switch modes never touch timing or calibration state
  // Validates: Requirements 8.10, 8.11, 8.12, 8.13, 9.12
  it('keeps timing settings, recent presses and calibration unchanged and never asks to recalibrate', () => {
    fc.assert(
      fc.property(startArb, stepsArb, (s, steps) => {
        const start: InputState = {
          ...createInitialInputState(s.mode),
          timingSettings: s.timingSettings,
          calibratedFlag: s.calibratedFlag,
          calibratedDashLimitMs: s.calibratedDashLimitMs,
          recentPresses: { taps: s.taps, holds: s.holds },
          pendingPattern: s.pendingPattern,
          lastCountedReleaseMs: s.lastCountedReleaseMs,
        };
        const expectedTiming = structuredClone(start.timingSettings);
        const expectedRecent = structuredClone(start.recentPresses);

        let current = start;
        let clockMs = 0;
        for (const step of steps) {
          clockMs += step.gapMs;
          const event: InputEvent =
            step.kind === 'time-passed'
              ? { kind: 'time-passed', atMs: clockMs }
              : { kind: step.kind, switchId: step.switchId, atMs: clockMs };
          const out = transition(current, event);

          expect(out.state.mode).toBe(s.mode);
          expect(out.state.timingSettings).toEqual(expectedTiming);
          expect(out.state.recentPresses).toEqual(expectedRecent);
          expect(out.state.calibratedFlag).toBe(s.calibratedFlag);
          expect(out.state.calibratedDashLimitMs).toBe(s.calibratedDashLimitMs);
          expect(out.recalibrationFlag).toBe(false);
          current = out.state;
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('immutability and determinism properties', () => {
  // Local generators.
  const VALID_IDS: Record<SwitchMode, readonly SwitchId[]> = {
    'one-switch': ['main'],
    'two-switch': ['dot', 'dash'],
    'three-switch': ['dot', 'dash', 'next'],
  };

  const modeArb = fc.constantFrom<SwitchMode>('one-switch', 'two-switch', 'three-switch');
  const anyIdArb = fc.constantFrom<SwitchId>('main', 'dot', 'dash', 'next');
  const pressList = (minLength: number): fc.Arbitrary<number[]> =>
    fc.array(fc.integer({ min: 0, max: 2000 }), { minLength, maxLength: 10 });

  const timingArb: fc.Arbitrary<TimingSettings> = fc
    .integer({ min: 0, max: 200 })
    .chain((minimumPressMs) =>
      fc.record({
        dashLimitMs: fc.integer({ min: Math.max(150, 2 * minimumPressMs), max: 3000 }),
        letterGapMs: fc.integer({ min: 500, max: 10000 }),
        minimumPressMs: fc.constant(minimumPressMs),
      }),
    );

  // Random states, including calibrated ones with non-empty windows and held switches.
  const stateArb: fc.Arbitrary<InputState> = modeArb.chain((mode) =>
    fc.record({
      mode: fc.constant(mode),
      timingSettings: timingArb,
      pendingPattern: fc.stringMatching(/^[.-]{0,6}$/),
      heldSwitches: fc
        .array(fc.tuple(fc.constantFrom(...VALID_IDS[mode]), fc.integer({ min: 0, max: 100000 })), {
          maxLength: 3,
        })
        .map((entries) => new Map<SwitchId, number>(entries)),
      lastCountedReleaseMs: fc.option(fc.integer({ min: 0, max: 100000 }), { nil: null }),
      recentPresses: fc.record({ taps: pressList(3), holds: pressList(3) }),
      calibratedFlag: fc.boolean(),
      calibratedDashLimitMs: fc.option(fc.integer({ min: 150, max: 3000 }), { nil: null }),
    }),
  );

  const timeArb = fc.integer({ min: 0, max: 200000 });
  const eventArb = (kind: InputEvent['kind']): fc.Arbitrary<InputEvent> => {
    switch (kind) {
      case 'press-start':
        return fc.record({ kind: fc.constant(kind), switchId: anyIdArb, atMs: timeArb });
      case 'press-end':
        return fc.record({ kind: fc.constant(kind), switchId: anyIdArb, atMs: timeArb });
      case 'time-passed':
        return fc.record({ kind: fc.constant(kind), atMs: timeArb });
      case 'mode-change':
        return fc.record({ kind: fc.constant(kind), mode: modeArb });
    }
  };

  const sampleList = fc.array(
    fc.oneof(fc.integer({ min: 0, max: 20000 }), fc.double({ noDefaultInfinity: false })),
    { maxLength: 12 },
  );
  const samplesArb: fc.Arbitrary<CalibrationSamples> = fc.record({
    tapDurationsMs: sampleList,
    holdDurationsMs: sampleList,
    pauseDurationsMs: sampleList,
  });

  const KINDS: readonly InputEvent['kind'][] = ['press-start', 'press-end', 'time-passed', 'mode-change'];

  // Feature: switch-input, Property 20: Transitions do not mutate input and are deterministic
  // Validates: Requirements 9.3, 9.7
  it.each(KINDS)('transition with %s does not mutate its input and is deterministic', (kind) => {
    fc.assert(
      fc.property(stateArb, eventArb(kind), (state, event) => {
        const stateCopy = structuredClone(state);
        const eventCopy = structuredClone(event);

        const first = transition(state, event);
        expect(state).toEqual(stateCopy);
        expect(state.heldSwitches).toEqual(stateCopy.heldSwitches);
        expect(event).toEqual(eventCopy);

        const second = transition(state, event);
        expect(second).toEqual(first);
        expect(state).toEqual(stateCopy);

        // The output state must not share the input's held-switches map.
        if (first.state.heldSwitches !== state.heldSwitches) {
          expect(state.heldSwitches).toEqual(stateCopy.heldSwitches);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: switch-input, Property 20: Transitions do not mutate input and are deterministic
  // Validates: Requirements 9.3, 9.7
  it('applyCalibration does not mutate its input and is deterministic', () => {
    fc.assert(
      fc.property(stateArb, samplesArb, (state, samples) => {
        const stateCopy = structuredClone(state);
        const samplesCopy = structuredClone(samples);

        const first = applyCalibration(state, samples);
        expect(state).toEqual(stateCopy);
        expect(samples).toEqual(samplesCopy);

        const second = applyCalibration(state, samples);
        expect(second).toEqual(first);
        expect(state).toEqual(stateCopy);
        expect(samples).toEqual(samplesCopy);
      }),
      { numRuns: 200 },
    );
  });
});

describe('decodePattern integration', () => {
  // Validates: Requirement 10.5
  const GAP_MS = DEFAULT_TIMING_SETTINGS.letterGapMs;
  /** A press 100 ms past the default dash limit: a dash. */
  const LONG_PRESS_MS = DEFAULT_TIMING_SETTINGS.dashLimitMs + 100;

  function finishedPatterns(mode: SwitchMode, events: readonly InputEvent[]): string[] {
    let state = createInitialInputState(mode);
    const finished: string[] = [];
    for (const event of events) {
      const out = transition(state, event);
      state = out.state;
      if (out.finishedPattern !== null) {
        finished.push(out.finishedPattern);
      }
    }
    return finished;
  }

  const press = (switchId: SwitchId, startMs: number, endMs: number): InputEvent[] => [
    { kind: 'press-start', switchId, atMs: startMs },
    { kind: 'press-end', switchId, atMs: endMs },
  ];

  const expectedA = { kind: 'character', character: 'A' } as const;

  it('1-switch: short then long press, then a letter gap, decodes as A', () => {
    const longEnd = 200 + LONG_PRESS_MS;
    const finished = finishedPatterns('one-switch', [
      ...press('main', 0, 100),
      ...press('main', 200, longEnd),
      { kind: 'time-passed', atMs: longEnd + GAP_MS },
    ]);
    expect(finished).toEqual(['.-']);
    const decoded = decodePattern(finished[0] ?? '');
    expect(decoded).toEqual(expectedA);
    expect(MORSE_TABLE.get('A')).toBe('.-');
    expect(decoded).toEqual({ kind: 'character', character: lookupPattern('.-') });
  });

  it('2-switch: dot then dash, then a letter gap, decodes as A', () => {
    const finished = finishedPatterns('two-switch', [
      ...press('dot', 0, 100),
      ...press('dash', 200, 300),
      { kind: 'time-passed', atMs: 300 + GAP_MS },
    ]);
    expect(finished).toEqual(['.-']);
    const decoded = decodePattern(finished[0] ?? '');
    expect(decoded).toEqual(expectedA);
    expect(decoded).toEqual({ kind: 'character', character: lookupPattern('.-') });
  });

  it('3-switch: dot, dash, next decodes as A with no time-passed event', () => {
    const finished = finishedPatterns('three-switch', [
      ...press('dot', 0, 100),
      ...press('dash', 200, 300),
      ...press('next', 400, 500),
    ]);
    expect(finished).toEqual(['.-']);
    const decoded = decodePattern(finished[0] ?? '');
    expect(decoded).toEqual(expectedA);
    expect(decoded).toEqual({ kind: 'character', character: lookupPattern('.-') });
  });

  const undoPattern = SPECIAL_CODE_TABLE.get('undo');

  it('1-switch: four long presses decode as the undo action', () => {
    // Four presses of LONG_PRESS_MS, 100 ms apart.
    const starts = [0, 1, 2, 3].map((i) => i * (LONG_PRESS_MS + 100));
    const lastEnd = (starts[3] ?? 0) + LONG_PRESS_MS;
    const finished = finishedPatterns('one-switch', [
      ...starts.flatMap((s) => press('main', s, s + LONG_PRESS_MS)),
      { kind: 'time-passed', atMs: lastEnd + GAP_MS },
    ]);
    expect(finished).toEqual(['----']);
    const decoded = decodePattern(finished[0] ?? '');
    expect(decoded).toEqual({ kind: 'action', action: 'undo' });
    expect(decoded).toEqual({ kind: 'action', action: lookupAction('----') });
    expect(undoPattern).toBe('----');
  });

  it('2-switch: four dash presses decode as the undo action', () => {
    const finished = finishedPatterns('two-switch', [
      ...press('dash', 0, 100),
      ...press('dash', 200, 300),
      ...press('dash', 400, 500),
      ...press('dash', 600, 700),
      { kind: 'time-passed', atMs: 700 + GAP_MS },
    ]);
    expect(finished).toEqual(['----']);
    const decoded = decodePattern(finished[0] ?? '');
    expect(decoded).toEqual({ kind: 'action', action: 'undo' });
    expect(decoded).toEqual({ kind: 'action', action: lookupAction('----') });
  });

  it('3-switch: four dash presses then next decode as the undo action', () => {
    const finished = finishedPatterns('three-switch', [
      ...press('dash', 0, 100),
      ...press('dash', 200, 300),
      ...press('dash', 400, 500),
      ...press('dash', 600, 700),
      ...press('next', 800, 900),
    ]);
    expect(finished).toEqual(['----']);
    const decoded = decodePattern(finished[0] ?? '');
    expect(decoded).toEqual({ kind: 'action', action: 'undo' });
    expect(decoded).toEqual({ kind: 'action', action: lookupAction('----') });
  });
});

describe('1-switch fuzz', () => {
  // Feature: switch-input, Fuzz: 1-switch random event sequences
  // Validates: Requirements 10.3, 6.2
  it('every finished pattern is non-empty dots and dashes, and every pending pattern is dots and dashes', () => {
    fc.assert(
      fc.property(eventSequenceFor('one-switch'), (events) => {
        let state = createInitialInputState('one-switch');
        for (const event of events) {
          const out = transition(state, event);
          state = out.state;
          if (out.finishedPattern !== null) {
            expect(out.finishedPattern).toMatch(/^[.-]+$/);
          }
          expect(pendingPatternOf(state)).toMatch(/^[.-]*$/);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('2-switch fuzz', () => {
  // Feature: switch-input, Fuzz: 2-switch random event sequences
  // Validates: Requirements 10.3, 6.2
  it('every finished pattern is non-empty dots and dashes, and every pending pattern is dots and dashes', () => {
    fc.assert(
      fc.property(eventSequenceFor('two-switch'), (events) => {
        let state = createInitialInputState('two-switch');
        for (const event of events) {
          const out = transition(state, event);
          state = out.state;
          if (out.finishedPattern !== null) {
            expect(out.finishedPattern).toMatch(/^[.-]+$/);
          }
          expect(pendingPatternOf(state)).toMatch(/^[.-]*$/);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('3-switch fuzz', () => {
  // Feature: switch-input, Fuzz: 3-switch random event sequences
  // Validates: Requirements 10.3, 6.2
  it('every finished pattern is non-empty dots and dashes, and every pending pattern is dots and dashes', () => {
    fc.assert(
      fc.property(eventSequenceFor('three-switch'), (events) => {
        let state = createInitialInputState('three-switch');
        for (const event of events) {
          const out = transition(state, event);
          state = out.state;
          if (out.finishedPattern !== null) {
            expect(out.finishedPattern).toMatch(/^[.-]+$/);
          }
          expect(pendingPatternOf(state)).toMatch(/^[.-]*$/);
        }
      }),
      { numRuns: 200 },
    );
  });
});
