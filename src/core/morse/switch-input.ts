// Switch input state machine: turns switch events into finished Morse patterns.
// Pure functions only. No UI, no browser code, no clock: every time is a parameter in ms.

import { applyAdaptiveStep, EMPTY_RECENT_PRESSES, type RecentPresses } from './adaptive-timing';
import { calibrate, type CalibrationSamples } from './calibration';
import { computeHoldProgress } from './hold-progress';
import { DEFAULT_TIMING_SETTINGS, type TimingSettings } from './timing-settings';

export type SwitchMode = 'one-switch' | 'two-switch' | 'three-switch';
export type SwitchId = 'main' | 'dot' | 'dash' | 'next';

export interface InputState {
  readonly mode: SwitchMode;
  readonly timingSettings: TimingSettings;
  /** Only `.` and `-`. */
  readonly pendingPattern: string;
  /** Switch id to Press_Start in ms. */
  readonly heldSwitches: ReadonlyMap<SwitchId, number>;
  readonly lastCountedReleaseMs: number | null;
  readonly recentPresses: RecentPresses;
  readonly calibratedFlag: boolean;
  readonly calibratedDashLimitMs: number | null;
}

export type InputEvent =
  | { readonly kind: 'press-start'; readonly switchId: SwitchId; readonly atMs: number }
  | { readonly kind: 'press-end'; readonly switchId: SwitchId; readonly atMs: number }
  | { readonly kind: 'time-passed'; readonly atMs: number }
  | { readonly kind: 'mode-change'; readonly mode: SwitchMode };

export interface InputOutput {
  readonly state: InputState;
  readonly finishedPattern: string | null;
  readonly recalibrationFlag: boolean;
}

function assertNever(value: never): never {
  throw new Error(`Unhandled value: ${JSON.stringify(value)}`);
}

export function createInitialInputState(mode: SwitchMode): InputState {
  return {
    mode,
    timingSettings: DEFAULT_TIMING_SETTINGS,
    pendingPattern: '',
    heldSwitches: new Map<SwitchId, number>(),
    lastCountedReleaseMs: null,
    recentPresses: EMPTY_RECENT_PRESSES,
    calibratedFlag: false,
    calibratedDashLimitMs: null,
  };
}

export function pendingPatternOf(state: InputState): string {
  return state.pendingPattern;
}

function unchanged(state: InputState): InputOutput {
  return { state, finishedPattern: null, recalibrationFlag: false };
}

function isValidSwitchForMode(mode: SwitchMode, switchId: SwitchId): boolean {
  switch (mode) {
    case 'one-switch':
      return switchId === 'main';
    case 'two-switch':
      return switchId === 'dot' || switchId === 'dash';
    case 'three-switch':
      return switchId === 'dot' || switchId === 'dash' || switchId === 'next';
    default:
      return assertNever(mode);
  }
}

function isValidTimestamp(atMs: number): boolean {
  return Number.isFinite(atMs) && atMs >= 0;
}

function applyModeChange(state: InputState, mode: SwitchMode): InputOutput {
  return {
    state: {
      mode,
      timingSettings: state.timingSettings,
      pendingPattern: '',
      heldSwitches: new Map<SwitchId, number>(),
      lastCountedReleaseMs: null,
      recentPresses: state.recentPresses,
      calibratedFlag: state.calibratedFlag,
      calibratedDashLimitMs: state.calibratedDashLimitMs,
    },
    finishedPattern: null,
    recalibrationFlag: false,
  };
}

type PressStartEvent = Extract<InputEvent, { kind: 'press-start' }>;
type PressEndEvent = Extract<InputEvent, { kind: 'press-end' }>;
type TimePassedEvent = Extract<InputEvent, { kind: 'time-passed' }>;

function withHeld(state: InputState, heldSwitches: ReadonlyMap<SwitchId, number>): InputState {
  return { ...state, heldSwitches };
}

function addHeld(state: InputState, switchId: SwitchId, atMs: number): ReadonlyMap<SwitchId, number> {
  const next = new Map<SwitchId, number>(state.heldSwitches);
  next.set(switchId, atMs);
  return next;
}

function removeHeld(state: InputState, switchId: SwitchId): ReadonlyMap<SwitchId, number> {
  const next = new Map<SwitchId, number>(state.heldSwitches);
  next.delete(switchId);
  return next;
}

function elapsedSinceRelease(state: InputState, atMs: number): number {
  return state.lastCountedReleaseMs === null ? 0 : Math.max(0, atMs - state.lastCountedReleaseMs);
}

function pressStartOneSwitch(state: InputState, event: PressStartEvent): InputOutput {
  if (state.heldSwitches.has(event.switchId)) {
    return unchanged(state);
  }
  const letterEnded =
    state.pendingPattern !== '' &&
    state.lastCountedReleaseMs !== null &&
    elapsedSinceRelease(state, event.atMs) >= state.timingSettings.letterGapMs;
  if (letterEnded) {
    return {
      state: {
        ...state,
        pendingPattern: '',
        lastCountedReleaseMs: null,
        heldSwitches: addHeld(state, event.switchId, event.atMs),
      },
      finishedPattern: state.pendingPattern,
      recalibrationFlag: false,
    };
  }
  return {
    state: withHeld(state, addHeld(state, event.switchId, event.atMs)),
    finishedPattern: null,
    recalibrationFlag: false,
  };
}

function pressEndOneSwitch(state: InputState, event: PressEndEvent): InputOutput {
  const pressStartMs = state.heldSwitches.get(event.switchId);
  if (pressStartMs === undefined) {
    return unchanged(state);
  }
  const heldSwitches = removeHeld(state, event.switchId);
  const rawDurationMs = event.atMs - pressStartMs;
  if (rawDurationMs < state.timingSettings.minimumPressMs) {
    return { state: withHeld(state, heldSwitches), finishedPattern: null, recalibrationFlag: false };
  }
  const { isDash } = computeHoldProgress(pressStartMs, event.atMs, state.timingSettings.dashLimitMs);
  const countedState: InputState = {
    ...state,
    pendingPattern: state.pendingPattern + (isDash ? '-' : '.'),
    lastCountedReleaseMs: event.atMs,
    heldSwitches,
  };
  if (!state.calibratedFlag || state.calibratedDashLimitMs === null) {
    return { state: countedState, finishedPattern: null, recalibrationFlag: false };
  }
  const step = applyAdaptiveStep(
    state.recentPresses,
    rawDurationMs,
    isDash,
    state.timingSettings,
    state.calibratedDashLimitMs,
  );
  return {
    state: {
      ...countedState,
      recentPresses: step.recentPresses,
      timingSettings: { ...state.timingSettings, dashLimitMs: step.dashLimitMs },
    },
    finishedPattern: null,
    recalibrationFlag: step.recalibrationFlag,
  };
}

/**
 * Applies calibration samples to the state. On success the timing settings, calibrated
 * flag, calibrated Dash_Limit and recent presses are replaced; everything else is kept.
 * On failure the same state reference is returned.
 */
export function applyCalibration(state: InputState, samples: CalibrationSamples): InputOutput {
  const result = calibrate(samples, state.timingSettings, state.heldSwitches.size > 0);
  if (result.kind === 'failed') {
    return unchanged(state);
  }
  return {
    state: {
      ...state,
      timingSettings: result.timingSettings,
      calibratedFlag: true,
      calibratedDashLimitMs: result.calibratedDashLimitMs,
      recentPresses: result.recentPresses,
    },
    finishedPattern: null,
    recalibrationFlag: result.recalibrationFlag,
  };
}

function timePassedOneSwitch(state: InputState, event: TimePassedEvent): InputOutput {
  if (state.heldSwitches.size > 0 || state.pendingPattern === '') {
    return unchanged(state);
  }
  if (elapsedSinceRelease(state, event.atMs) >= state.timingSettings.letterGapMs) {
    return {
      state: { ...state, pendingPattern: '', lastCountedReleaseMs: null },
      finishedPattern: state.pendingPattern,
      recalibrationFlag: false,
    };
  }
  return unchanged(state);
}
// 2-switch mode: `dot` adds '.', `dash` adds '-', whatever the press length.
function pressStartTwoSwitch(state: InputState, event: PressStartEvent): InputOutput {
  // Same late-press and Key_Repeat rules as 1-switch mode.
  return pressStartOneSwitch(state, event);
}

function pressEndTwoSwitch(state: InputState, event: PressEndEvent): InputOutput {
  const pressStartMs = state.heldSwitches.get(event.switchId);
  if (pressStartMs === undefined) {
    return unchanged(state);
  }
  const heldSwitches = removeHeld(state, event.switchId);
  if (event.atMs - pressStartMs < state.timingSettings.minimumPressMs) {
    return { state: withHeld(state, heldSwitches), finishedPattern: null, recalibrationFlag: false };
  }
  return {
    state: {
      ...state,
      pendingPattern: state.pendingPattern + (event.switchId === 'dash' ? '-' : '.'),
      lastCountedReleaseMs: event.atMs,
      heldSwitches,
    },
    finishedPattern: null,
    recalibrationFlag: false,
  };
}

function timePassedTwoSwitch(state: InputState, event: TimePassedEvent): InputOutput {
  return timePassedOneSwitch(state, event);
}

// 3-switch mode: `dot` adds '.', `dash` adds '-', `next` ends the letter. No letter timing.
function pressStartThreeSwitch(state: InputState, event: PressStartEvent): InputOutput {
  if (state.heldSwitches.has(event.switchId)) {
    return unchanged(state);
  }
  return {
    state: withHeld(state, addHeld(state, event.switchId, event.atMs)),
    finishedPattern: null,
    recalibrationFlag: false,
  };
}

function pressEndThreeSwitch(state: InputState, event: PressEndEvent): InputOutput {
  const pressStartMs = state.heldSwitches.get(event.switchId);
  if (pressStartMs === undefined) {
    return unchanged(state);
  }
  const heldSwitches = removeHeld(state, event.switchId);
  if (
    event.atMs - pressStartMs < state.timingSettings.minimumPressMs ||
    (event.switchId === 'next' && state.pendingPattern === '')
  ) {
    return { state: withHeld(state, heldSwitches), finishedPattern: null, recalibrationFlag: false };
  }
  if (event.switchId === 'next') {
    return {
      state: { ...state, pendingPattern: '', heldSwitches },
      finishedPattern: state.pendingPattern,
      recalibrationFlag: false,
    };
  }
  return {
    state: {
      ...state,
      pendingPattern: state.pendingPattern + (event.switchId === 'dash' ? '-' : '.'),
      heldSwitches,
    },
    finishedPattern: null,
    recalibrationFlag: false,
  };
}

function timePassedThreeSwitch(state: InputState): InputOutput {
  return unchanged(state);
}

function applyPressStart(state: InputState, event: PressStartEvent): InputOutput {
  switch (state.mode) {
    case 'one-switch':
      return pressStartOneSwitch(state, event);
    case 'two-switch':
      return pressStartTwoSwitch(state, event);
    case 'three-switch':
      return pressStartThreeSwitch(state, event);
    default:
      return assertNever(state.mode);
  }
}

function applyPressEnd(state: InputState, event: PressEndEvent): InputOutput {
  switch (state.mode) {
    case 'one-switch':
      return pressEndOneSwitch(state, event);
    case 'two-switch':
      return pressEndTwoSwitch(state, event);
    case 'three-switch':
      return pressEndThreeSwitch(state, event);
    default:
      return assertNever(state.mode);
  }
}

function applyTimePassed(state: InputState, event: TimePassedEvent): InputOutput {
  switch (state.mode) {
    case 'one-switch':
      return timePassedOneSwitch(state, event);
    case 'two-switch':
      return timePassedTwoSwitch(state, event);
    case 'three-switch':
      return timePassedThreeSwitch(state);
    default:
      return assertNever(state.mode);
  }
}

export function transition(state: InputState, event: InputEvent): InputOutput {
  switch (event.kind) {
    case 'mode-change':
      return applyModeChange(state, event.mode);
    case 'press-start':
      if (!isValidSwitchForMode(state.mode, event.switchId) || !isValidTimestamp(event.atMs)) {
        return unchanged(state);
      }
      return applyPressStart(state, event);
    case 'press-end':
      if (!isValidSwitchForMode(state.mode, event.switchId) || !isValidTimestamp(event.atMs)) {
        return unchanged(state);
      }
      return applyPressEnd(state, event);
    case 'time-passed':
      if (!isValidTimestamp(event.atMs)) {
        return unchanged(state);
      }
      return applyTimePassed(state, event);
    default:
      return assertNever(event);
  }
}
