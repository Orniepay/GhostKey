# Design Document: switch-input

## Overview

Switch input is the pure TypeScript logic in `src/core/morse/` that turns raw switch events (press start, press end, time passing, mode change) into finished Morse patterns of `.` and `-`. It sits beside the existing morse-core files and hands each finished pattern to the existing `decodePattern` from `morse-decoder.ts`. It has no React, no browser objects, no clock, and no timers: every timestamp is a parameter in milliseconds, supplied by the caller.

It provides:

1. **Timing settings and clamping** (`timing-settings.ts`) — defaults, ranges, and idempotent clamping for `Dash_Limit`, `Letter_Gap`, `Minimum_Press` (Requirement 1).
2. **Hold progress** (`hold-progress.ts`) — a pure function from `Press_Start`, current time, and `Dash_Limit` to a 0–1 ring value and an is-dash flag, shared by the UI halo and the 1-switch transition (Requirement 3).
3. **Switch input state machine** (`switch-input.ts`) — the `Input_State` type, the three initial states, the single `transition` function that handles all four `Input_Event` kinds across 1-switch, 2-switch, and 3-switch modes, and `applyCalibration`, which applies a calibration result to an `Input_State` (Requirements 2, 4, 5, 6, 7.4, 7.9, 7.12, 9).
4. **Calibration** (`calibration.ts`) — turns `Calibration_Samples` into new `Timing_Settings` (keeping the current `Minimum_Press` unchanged), seeds `Recent_Presses`, and reports success or failure (Requirement 7).
5. **Adaptive timing** (`adaptive-timing.ts`) — the Taps/Holds windows, the drift band, and the small step that moves `Dash_Limit` toward the midpoint of recent presses (Requirement 8).

Out of scope: React components, `speechSynthesis`, `localStorage`, AI calls, autocorrect, and word prediction. Those are separate specs and layers; this spec only produces `Finished_Pattern` values for `decodePattern` and a `Pending_Pattern` string for the chart highlight and the telegraph tape.

### Key design decisions

| Decision | Reason |
|---|---|
| One `transition(state, event)` function per Requirement 9.1, not one function per mode | Callers (a React hook in a later spec) need a single entry point that behaves correctly regardless of the current mode, and the mode is already inside `Input_State`. Internally the function dispatches to small mode-specific helpers. |
| `Held_Switches` is a `ReadonlyMap<SwitchId, number>` (`Switch_Id` → `Press_Start`), not an array | A switch appears at most once (2-switch/3-switch criteria), and a `Map` makes "already held" (Key_Repeat) and "not held" (stray release) O(1) checks with no duplicate risk. |
| `Recent_Presses` is `{ taps: readonly number[]; holds: readonly number[] }`, oldest first, capped at 10 | Matches the Glossary definition exactly and lets the "10 most recent, discard oldest" rule be one `slice(-10)` call. |
| Calibration and adaptive timing are separate files from the state machine | Calibration runs rarely and takes a different input shape (`Calibration_Samples`, not an `Input_Event`); separating it keeps `switch-input.ts` focused on the four event kinds. `adaptive-timing.ts` exports pure helpers (`applyAdaptiveStep`, `computeDriftBand`) that `switch-input.ts` (per-press adaptive move) and `calibration.ts` (`computeDriftBand` for the initial recalibration flag) call. `switch-input.ts` exposes `applyCalibration` as the one place where a calibration result is written into an `Input_State`. |
| Drift band, outlier, and rounding rules live in one module (`adaptive-timing.ts`) | Requirement 8's rounding and clamping order is easy to get subtly wrong if duplicated; one module is the single source of truth, tested directly and reused by the `Recalibration_Flag` computation in both calibration and per-press adaptation. |
| No exceptions, ever | Every malformed input (bad timestamp, wrong `Switch_Id` for the mode, non-finite `Timing_Settings`) returns the unchanged state, per Requirement 9.9–9.10. Matches `morse-decoder.ts`'s "total function" style. |
| `transition` never mutates; it builds new plain objects | Matches `message-editor.ts`'s `applyDecodeResult` style: read old state, return a new object, never assign into the input. |
| Barrel file `index.ts` gains new named exports only | Keeps the "import from `core/morse`, not from internal file names" rule from the morse-core design. |

### Research notes

No external research was needed. The requirements document is fully self-contained (it defines every term in its Glossary, including rounding rules and the drift band formula), and the implementation follows the existing patterns in `message-editor.ts` (state in, output out) and `morse-decoder.ts` (total function, tagged results). One check was made by hand against Requirement 8.5–8.6: with `Dash_Limit = 400`, a 5% step is `floor(400 * 0.05) = 20` ms, so a single adaptive move can shift the limit by at most 20 ms per classified press, confirming the step is gentle enough not to need a separate smoothing window.

## Architecture

All new files are added to `src/core/morse/`, alongside the existing morse-core files. Arrows mean "imports".

```mermaid
graph TD
    types[morse-types.ts]
    decoder[morse-decoder.ts]
    prefix[prefix-matcher.ts]

    timing[timing-settings.ts]
    hold[hold-progress.ts]
    adaptive[adaptive-timing.ts]
    calib[calibration.ts]
    switchInput[switch-input.ts]
    index[index.ts]

    hold --> timing
    adaptive --> timing
    calib --> timing
    calib --> adaptive
    switchInput --> timing
    switchInput --> hold
    switchInput -->|applyAdaptiveStep, EMPTY_RECENT_PRESSES| adaptive
    switchInput -->|calibrate, CalibrationSamples, used by applyCalibration| calib
    index --> timing
    index --> hold
    index --> adaptive
    index --> calib
    index --> switchInput
    index --> decoder
    index --> prefix
```

`switch-input.ts` does not import `morse-decoder.ts` or `prefix-matcher.ts` directly: it only produces `Finished_Pattern` and `Pending_Pattern` strings. The caller (a later input-layer or UI spec) is the one that pipes `Finished_Pattern` into `decodePattern` and `Pending_Pattern` into `matchingCharacters`, exactly as the morse-core design's sequence diagram shows for the decoder. This keeps `switch-input.ts` ignorant of what a pattern means, matching "All logic lives in `src/core/morse/` as pure TypeScript... Nothing is changed in place" and the existing separation where the editor "never sees timing or raw presses."

```mermaid
sequenceDiagram
    participant Input as Input layer (later spec)
    participant SW as switch-input.ts
    participant Core as morse-decoder.ts / prefix-matcher.ts

    Input->>SW: transition(state, {kind:'press-start', switchId:'main', at: t0})
    SW-->>Input: {state: s1, finishedPattern: null, recalibrationFlag: false}
    Input->>SW: transition(s1, {kind:'press-end', switchId:'main', at: t1})
    SW-->>Input: {state: s2, finishedPattern: null, recalibrationFlag: false}
    Input->>Core: matchingCharacters(patternOf(s2))
    Core-->>Input: entries to highlight on the chart
    Input->>SW: transition(s2, {kind:'time-passed', at: t2})
    SW-->>Input: {state: s3, finishedPattern: ".-", recalibrationFlag: false}
    Input->>Core: decodePattern(".-")
    Core-->>Input: {kind:'character', character:'A'}
```

Calibration flows through the same single entry point style. The caller collects `Calibration_Samples` (the calibration screen is a later spec) and passes them with the current `Input_State` to `applyCalibration`. `applyCalibration` asks `calibrate` for a result, using whether any switch is held, and either writes the result into a new `Input_State` or returns the old one untouched.

```mermaid
sequenceDiagram
    participant Input as Input layer (later spec)
    participant SW as switch-input.ts (applyCalibration)
    participant Cal as calibration.ts (calibrate)

    Input->>SW: applyCalibration(state, samples)
    SW->>Cal: calibrate(samples, state.timingSettings, state.heldSwitches.size > 0)
    alt success
        Cal-->>SW: {kind:'success', timingSettings, calibratedDashLimitMs, recentPresses, recalibrationFlag}
        SW-->>Input: {state: new state, finishedPattern: null, recalibrationFlag}
    else failed (bad samples or a switch is held)
        Cal-->>SW: {kind:'failed'}
        SW-->>Input: {state: same state, finishedPattern: null, recalibrationFlag: false}
    end
```

### File layout and tests

| Source file | Test file |
|---|---|
| `timing-settings.ts` | `timing-settings.test.ts` |
| `hold-progress.ts` | `hold-progress.test.ts` |
| `adaptive-timing.ts` | `adaptive-timing.test.ts` |
| `calibration.ts` | `calibration.test.ts` |
| `switch-input.ts` | `switch-input.test.ts` |
| `morse-purity.test.ts` (existing, extended) | — |
| `morse-test-arbitraries.ts` (existing, extended) | — |
| `index.ts` (existing, extended) | none (re-exports only) |

`morse-purity.test.ts` already scans every non-test `.ts` file in `src/core/morse/` except `morse-test-arbitraries.ts` (`listSourceFiles`), so the five new source files are covered with no change to the scanning logic, only to `PURITY_RULES` (see Error Handling / purity extension below).

## Components and Interfaces

### `timing-settings.ts`

```ts
export interface TimingSettings {
  readonly dashLimitMs: number;   // whole number, 150 to 3000, >= 2 * minimumPressMs
  readonly letterGapMs: number;   // 500 to 10000
  readonly minimumPressMs: number; // 0 to 200, <= dashLimitMs / 2
}

export const DEFAULT_TIMING_SETTINGS: TimingSettings; // { dashLimitMs: 800, letterGapMs: 1500, minimumPressMs: 30 }

export function clampTimingSettings(input: Partial<TimingSettings>): TimingSettings;
export function roundHalfUp(value: number): number; // .5 rounds up, used everywhere this spec rounds
```

`clampTimingSettings` applies Requirement 1.2 in order: round and clamp `dashLimitMs` into [150, 3000] first (falling back to 800 if not a finite number, per 1.3), then clamp `letterGapMs` into [500, 10000] (falling back to 1500), then clamp `minimumPressMs` into [0, 200] and then to at most `floor(dashLimitMs / 2)` (falling back to 30). Because every step is "clamp into a fixed range, using the already-clamped `dashLimitMs`," running it twice on its own output changes nothing (1.5, idempotence): the second call clamps already-in-range values, and criterion 1.4 says an in-range, correctly-rounded value is returned unchanged. Missing fields (1.6) are read as `undefined` and treated the same as non-finite (1.3), so they become the default before clamping.

### `hold-progress.ts`

```ts
export interface HoldProgressResult {
  readonly holdProgress: number; // 0 to 1
  readonly isDash: boolean;
}

export function computeHoldProgress(
  pressStartMs: number,
  currentTimeMs: number,
  dashLimitMs: number,
): HoldProgressResult;
```

Algorithm: if `dashLimitMs` is not a finite number greater than 0, or `currentTimeMs < pressStartMs`, return `{ holdProgress: 0, isDash: false }` (3.6, 3.7) without throwing. Otherwise compute `elapsed = currentTimeMs - pressStartMs`, `holdProgress = Math.min(1, elapsed / dashLimitMs)`, and `isDash = elapsed >= dashLimitMs`. This is monotonic in `currentTimeMs` for fixed `pressStartMs`/`dashLimitMs` (3.8) because `elapsed` only grows and `Math.min(1, ·)` is non-decreasing. Criterion 3.9 ties this function to the 1-switch classification in `switch-input.ts`: both use the identical comparison `elapsed >= dashLimitMs`, so `switch-input.ts` calls `computeHoldProgress` internally for its own dot/dash decision rather than re-implementing the comparison, guaranteeing the two never disagree.

### `adaptive-timing.ts`

```ts
export interface RecentPresses {
  readonly taps: readonly number[];  // durations in ms, oldest first, at most 10
  readonly holds: readonly number[]; // durations in ms, oldest first, at most 10
}

export const EMPTY_RECENT_PRESSES: RecentPresses; // { taps: [], holds: [] }

export interface DriftBand {
  readonly lowerMs: number;
  readonly upperMs: number; // single-value band has lowerMs === upperMs
}

/** Exists only once calibrated; caller passes calibratedDashLimitMs. */
export function computeDriftBand(
  calibratedDashLimitMs: number,
  minimumPressMs: number,
): DriftBand;

export function isOutlierPress(durationMs: number, dashLimitMsBeforeMove: number): boolean;

export function median(sortedAscendingValues: readonly number[]): number; // caller sorts first, or pass unsorted and it sorts internally

export interface AdaptiveStepResult {
  readonly recentPresses: RecentPresses;
  readonly dashLimitMs: number;
  readonly recalibrationFlag: boolean;
}

/**
 * Applies Requirement 8 to one classified press in 1-switch mode while calibrated.
 * `isDash` is the classification already made with the pre-move dashLimitMs.
 */
export function applyAdaptiveStep(
  recentPresses: RecentPresses,
  durationMs: number,
  isDash: boolean,
  settings: TimingSettings,
  calibratedDashLimitMs: number,
): AdaptiveStepResult;
```

`computeDriftBand` implements the Glossary's `Drift_Band`: lower bound is `max(roundHalfUp(0.75 * calibratedDashLimitMs), 150, 2 * minimumPressMs)`, upper bound is `min(roundHalfUp(1.5 * calibratedDashLimitMs), 3000)`. If `lowerMs > upperMs`, both are set to `upperMs` (the upper bound wins, per the Glossary), giving the single-value band.

`applyAdaptiveStep` implements Requirement 8 in the mandated order:

1. The caller already classified the press as dot/dash using the pre-move `dashLimitMs` (8.1 — classification happens before this function runs).
2. Let `newRecent` and `newDashLimit` start as the input `recentPresses` and `settings.dashLimitMs`. If `isOutlierPress(durationMs, settings.dashLimitMs)` (duration `> 3 × dashLimitMs` before the move), leave both unchanged and go to step 8 (8.2's outlier clause).
3. Otherwise push `durationMs` onto `taps` or `holds` (by `isDash`) and keep only the last 10 entries (`slice(-10)`) into `newRecent` (8.2's non-outlier clause).
4. If either window in `newRecent` has fewer than 3 entries, leave `newDashLimit` unchanged and go to step 8 (8.3).
5. Compute `medianTap = median(newRecent.taps)`, `medianHold = median(newRecent.holds)`. If `medianTap >= medianHold`, leave `newDashLimit` unchanged and go to step 8 (8.4).
6. Compute `midpoint = (medianTap + medianHold) / 2`. If `midpoint === dashLimitMs`, there is no move: go to step 8. Otherwise `target = midpoint > dashLimitMs ? Math.floor(midpoint) : Math.ceil(midpoint)`, then clamp `target` into `computeDriftBand(calibratedDashLimitMs, settings.minimumPressMs)` (8.5).
7. Move by `step = Math.min(Math.abs(target - dashLimitMs), Math.floor(dashLimitMs * 0.05))` in the direction of `target`; if the distance to the target is 0, `newDashLimit` is unchanged. The result is still a whole number of milliseconds and never overshoots `target` or `midpoint` (8.6 to 8.8).
8. Always, on every path above (outlier, fewer than 3 taps or holds, median tap not shorter than median hold, midpoint equal to the limit, zero distance, or a real move), compute `recalibrationFlag` from the final `newDashLimit`: it is `true` iff `newDashLimit` equals `driftBand.lowerMs` or `driftBand.upperMs`, where `driftBand = computeDriftBand(calibratedDashLimitMs, settings.minimumPressMs)` (8.9, Requirement 9.12, Glossary `Recalibration_Flag`). Return `{ recentPresses: newRecent, dashLimitMs: newDashLimit, recalibrationFlag }`. The flag is only a returned value and changes no state.

Because the flag is computed last, a press that causes no move still reports `true` when the unchanged `dashLimitMs` already sits on a band edge, and `false` when it is inside the band or outside it (for example after a settings change).

`median` sorts a copy before taking the middle value(s), so callers can pass samples in any order; `computeDriftBand`'s rounding, and every other rounding in this module, calls `roundHalfUp` from `timing-settings.ts` so the ".5 rounds up" rule is defined in exactly one place.

### `calibration.ts`

```ts
export interface CalibrationSamples {
  readonly tapDurationsMs: readonly number[]; // oldest first
  readonly holdDurationsMs: readonly number[]; // oldest first
  readonly pauseDurationsMs: readonly number[]; // oldest first
}

export type CalibrationResult =
  | {
      readonly kind: 'success';
      readonly timingSettings: TimingSettings;
      readonly calibratedDashLimitMs: number;
      readonly recentPresses: RecentPresses;
      readonly recalibrationFlag: boolean;
    }
  | { readonly kind: 'failed' };

export function calibrate(
  samples: CalibrationSamples,
  currentSettings: TimingSettings,
  isAnySwitchHeld: boolean,
): CalibrationResult;
```

Algorithm, matching Requirement 7 exactly:

1. If `isAnySwitchHeld`, or any sample list is too short (`< 5` taps, `< 5` holds, `0` pauses), or any sample is negative, `NaN`, or non-finite, return `{ kind: 'failed' }` (7.6–7.9) — `switch-input.ts` is responsible for keeping `Held_Switches` unchanged on failure, since this function has no state to preserve.
2. Compute `medianTap = median(tapDurationsMs)`, `medianHold = median(holdDurationsMs)`, `medianPause = median(pauseDurationsMs)`. If `medianTap >= medianHold`, return `{ kind: 'failed' }` (7.6).
3. `rawDashLimit = roundHalfUp((medianTap + medianHold) / 2)`, `rawLetterGap = roundHalfUp(3 * medianPause)` (7.1–7.2).
4. Do not call `clampTimingSettings` here, because it would lower the `Minimum_Press` whenever the new `Dash_Limit` is small. Instead, in this order: clamp `rawDashLimit` into `[150, 3000]`; clamp `rawLetterGap` into `[500, 10000]`; read `minimumPressMs` from `currentSettings` and keep it as-is; then if the clamped `Dash_Limit` is lower than `2 * minimumPressMs`, raise it to `2 * minimumPressMs` (7.3, 7.4, 7.10). The result is `{ dashLimitMs, letterGapMs, minimumPressMs: currentSettings.minimumPressMs }`. Since `currentSettings` is a valid `Timing_Settings` (`minimumPressMs` is at most 200), the raised value is at most 400, so it stays inside `[150, 3000]` and the `Minimum_Press` still satisfies "at most half of the `Dash_Limit`."
5. Seed `recentPresses`: for `tapDurationsMs` and `holdDurationsMs` independently, drop every sample `> 3 * dashLimitMs` (the final value from step 4) (outlier rule), then keep the last 10 of what remains, in supplied order (7.5, 7.14).
6. `calibratedDashLimitMs` is the final `dashLimitMs` after the raise in step 4 (7.4); compute `recalibrationFlag` against `computeDriftBand(calibratedDashLimitMs, currentSettings.minimumPressMs)` the same way as `applyAdaptiveStep` (7.13).
7. Return `{ kind: 'success', timingSettings, calibratedDashLimitMs, recentPresses, recalibrationFlag }`.

Because every step is a pure arithmetic function of the (order-independent) medians and the (order-independent, after sorting) outlier-filtered counts, two sample sets that are reorderings of each other produce identical `timingSettings` and `calibratedDashLimitMs` (7.11) even though the *seeded* `recentPresses` can differ, since step 5 keeps the last 10 in *supplied* order, as the requirement explicitly allows.

### `switch-input.ts`

```ts
export type SwitchMode = 'one-switch' | 'two-switch' | 'three-switch';
export type SwitchId = 'main' | 'dot' | 'dash' | 'next';

export interface InputState {
  readonly mode: SwitchMode;
  readonly timingSettings: TimingSettings;
  readonly pendingPattern: string;
  readonly heldSwitches: ReadonlyMap<SwitchId, number>; // switchId -> pressStartMs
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

export function createInitialInputState(mode: SwitchMode): InputState;
export function transition(state: InputState, event: InputEvent): InputOutput;
export function pendingPatternOf(state: InputState): string; // Requirement 6.1, read-only accessor
export function applyCalibration(state: InputState, samples: CalibrationSamples): InputOutput; // Requirement 7
```

`applyCalibration` is not an `Input_Event`: calibration takes `Calibration_Samples`, not a press or a time stamp, so it is a separate exported function in `switch-input.ts` that returns the same `InputOutput` shape as `transition`. It calls `calibrate(samples, state.timingSettings, state.heldSwitches.size > 0)`, so a held switch makes it fail (7.9).

* **Success** (`{ kind: 'success', ... }`): return a new `InputState` that replaces `timingSettings` with the calibration's `timingSettings`, sets `calibratedFlag: true`, sets `calibratedDashLimitMs` to the calibration's value, and replaces `recentPresses` with the seeded windows (7.4, 7.5). It keeps `mode`, `pendingPattern`, and `lastCountedReleaseMs` unchanged (7.12), and sets `heldSwitches` to an empty map (it was already empty, because any held switch makes calibration fail). The output has `finishedPattern: null` and the `recalibrationFlag` from the calibration result (7.13).
* **Failure** (`{ kind: 'failed' }`, including any held switch under 7.9, too few or invalid samples, or a median tap not shorter than the median hold): return `{ state, finishedPattern: null, recalibrationFlag: false }` with the same `state` reference, so `timingSettings`, `calibratedFlag`, `calibratedDashLimitMs`, `recentPresses`, `heldSwitches`, `pendingPattern`, and `lastCountedReleaseMs` are all unchanged (7.6 to 7.9).

It never throws and never mutates `state` or `samples`.

`createInitialInputState` returns, per mode, the state fixed by 9.4: `DEFAULT_TIMING_SETTINGS`, `calibratedFlag: false`, `calibratedDashLimitMs: null`, `recentPresses: EMPTY_RECENT_PRESSES`, `pendingPattern: ''`, `heldSwitches: new Map()`, `lastCountedReleaseMs: null`.

`transition` is one `switch` on `event.kind`, each case further dispatching on `state.mode`:

* **Guard rails applied before any mode logic** (9.9, 9.10): if the event's `switchId` does not belong to `state.mode` (`main` outside 1-switch; `dot`/`dash` in 1-switch; `next` outside 3-switch), or any `atMs` on the event is not a finite, non-negative number, return `{ state, finishedPattern: null, recalibrationFlag: false }` with the exact same `state` reference (no new object allocated), satisfying 9.3's "no change" guarantee cheaply.
* **`mode-change`**: build a new state with the new `mode`, the *same* `timingSettings`, `calibratedFlag`, `calibratedDashLimitMs`, `recentPresses`, but `pendingPattern: ''`, `heldSwitches: new Map()`, `lastCountedReleaseMs: null`; return `finishedPattern: null`, `recalibrationFlag: false` (9.8).
* **`press-start`**: if `heldSwitches.has(switchId)` (Key_Repeat), return unchanged (2.9 / 4.5 / 5.7). Otherwise, in 1-switch and 2-switch modes only, first check the "late press ends the previous letter" rule (2.6/2.11, 4.11/4.12): if `pendingPattern !== ''` and `lastCountedReleaseMs !== null` and `atMs - lastCountedReleaseMs >= letterGapMs` (clamped to `>= 0` per 2.12/4.13), emit the current `pendingPattern` as `finishedPattern`, clear it and `lastCountedReleaseMs`, *then* add the switch to `heldSwitches` with `Press_Start = atMs`. If the gap has not elapsed, just add the switch to `heldSwitches` and continue the same letter, matching the modes' respective criteria (2.1, 4.1, 5.1 add the switch unconditionally in 3-switch mode, since 3-switch has no letter-gap timing per 5.10).
* **`press-end`**: if `!heldSwitches.has(switchId)` (stray release), return unchanged (2.9/4.5/5.7). Otherwise compute `rawDurationMs = atMs - heldSwitches.get(switchId)` (no clamping, so it is negative when `atMs` precedes `Press_Start`, per the Glossary's `Counted_Press` definition) and remove the switch from `heldSwitches` in every branch below. Mode-specific handling:
  * *1-switch, `main`*: if `rawDurationMs < minimumPressMs`, it's an `Ignored_Press` (2.2/2.10): leave `pendingPattern` and `lastCountedReleaseMs` unchanged, `finishedPattern: null`, `recalibrationFlag: false`, and skip adaptive timing (8.11, 9.12). Otherwise call `computeHoldProgress(pressStart, atMs, dashLimitMs)` for `isDash` (guaranteeing agreement with Requirement 3, 3.9), append `.` or `-` to `pendingPattern`, set `lastCountedReleaseMs = atMs`; if `calibratedFlag`, call `applyAdaptiveStep` with the pre-move `Dash_Limit`, store its returned `recentPresses` and `dashLimitMs` (only `timingSettings.dashLimitMs` changes; `letterGapMs`, `minimumPressMs`, and `calibratedDashLimitMs` stay as they are, 8.12), and use its `recalibrationFlag` for every Counted_Press, including outlier presses and every no-move path of `applyAdaptiveStep` (8.9, 9.12); if not calibrated, leave `recentPresses`/`timingSettings` unchanged and `recalibrationFlag: false` (8.10). The flag changes no state.
  * *2-switch, `dot`/`dash`*: if `rawDurationMs < minimumPressMs`, `Ignored_Press` as above (4.4/4.6). Otherwise append `.` (for `dot`) or `-` (for `dash`) unconditionally — press length never matters here (4.2/4.3) — set `lastCountedReleaseMs = atMs`. `timingSettings`, `recentPresses`, `calibratedDashLimitMs` are never touched in 2-switch mode (8.13). `recalibrationFlag: false` always.
  * *3-switch, `dot`/`dash`*: if `rawDurationMs < minimumPressMs`, `Ignored_Press`, nothing changes (5.6/5.8). Otherwise append `.` or `-` unconditionally (5.2/5.3), `finishedPattern: null`; `lastCountedReleaseMs` stays `null` always in 3-switch mode (5.10).
  * *3-switch, `next`*: if `rawDurationMs < minimumPressMs`, `Ignored_Press` (5.6/5.8). Otherwise, if `pendingPattern !== ''`, emit it as `finishedPattern` and clear `pendingPattern` immediately in this same event, with no wait for time to pass (5.4); if `pendingPattern === ''`, just remove the switch with no `finishedPattern` (5.5).
* **`time-passed`**: in 3-switch mode, always return unchanged (5.9). In 1-switch and 2-switch modes: if `heldSwitches.size > 0`, return unchanged regardless of elapsed time (2.7/4.9); if `pendingPattern === ''`, return unchanged (2.8/4.10); otherwise compute `elapsed = atMs - lastCountedReleaseMs` clamped to `>= 0` (2.12/4.13) and, if `elapsed >= letterGapMs`, emit `pendingPattern` as `finishedPattern`, clear it and `lastCountedReleaseMs` (2.5/4.7); otherwise return unchanged with `finishedPattern: null` (4.8 — 1-switch has no separate "below gap" criterion but behaves identically by the same comparison).

In summary, `transition` returns `recalibrationFlag: true` only for a Counted_Press end in 1-switch mode with `calibratedFlag` true, and only when the final `Dash_Limit` sits on a Drift_Band edge. It returns `false` for an Ignored_Press, for uncalibrated 1-switch mode, for every 2-switch and 3-switch event, for a mode change, and for every guarded or no-op event (9.12).

`pendingPatternOf` is a one-line `(state) => state.pendingPattern` accessor that takes `InputState` and returns a string, satisfying 6.1's requirement for a dedicated read-only function distinct from reaching into the record directly (mirrors how later layers are expected to read it, and gives a single call site to change if the field is ever renamed).

Every branch above builds a brand-new `InputState` object (new `Map` for `heldSwitches` when it changes, otherwise the same `Map` reference is reused since `ReadonlyMap` is never mutated) and a brand-new `InputOutput`, never assigning into `state`, matching 9.2's `readonly` fields and 9.3's "input is left deeply equal" guarantee.

## Data Models

### `Input_State` field summary (Requirement 9.4, Glossary)

| Field | Type | Initial value |
|---|---|---|
| `mode` | `SwitchMode` | as requested |
| `timingSettings` | `TimingSettings` | `DEFAULT_TIMING_SETTINGS` |
| `pendingPattern` | `string` | `''` |
| `heldSwitches` | `ReadonlyMap<SwitchId, number>` | empty |
| `lastCountedReleaseMs` | `number \| null` | `null` |
| `recentPresses` | `RecentPresses` | `EMPTY_RECENT_PRESSES` |
| `calibratedFlag` | `boolean` | `false` |
| `calibratedDashLimitMs` | `number \| null` | `null` |

### Press classification by mode (Glossary `Counted_Press` / `Ignored_Press`)

| Mode | Switch | Symbol added on release | Condition |
|---|---|---|---|
| 1-switch | `main` | `.` if `rawDurationMs < dashLimitMs`, else `-` | `rawDurationMs >= minimumPressMs` |
| 2-switch | `dot` | `.` always | `rawDurationMs >= minimumPressMs` |
| 2-switch | `dash` | `-` always | `rawDurationMs >= minimumPressMs` |
| 3-switch | `dot` | `.` always | `rawDurationMs >= minimumPressMs` |
| 3-switch | `dash` | `-` always | `rawDurationMs >= minimumPressMs` |
| 3-switch | `next` | none (ends letter instead) | `rawDurationMs >= minimumPressMs` |

### Drift band values (Glossary `Drift_Band`, Requirement 8)

| Bound | Formula |
|---|---|
| Lower candidate 1 | `roundHalfUp(0.75 * calibratedDashLimitMs)` |
| Lower candidate 2 | `150` |
| Lower candidate 3 | `2 * minimumPressMs` |
| Effective lower | `max` of the three lower candidates |
| Upper candidate 1 | `roundHalfUp(1.5 * calibratedDashLimitMs)` |
| Upper candidate 2 | `3000` |
| Effective upper | `min` of the two upper candidates |
| Band | `[effectiveLower, effectiveUpper]`, or the single value `effectiveUpper` if `effectiveLower > effectiveUpper` |

### Invariants of the data

- `timingSettings.dashLimitMs` is always a whole number, in `[150, 3000]`, and `>= 2 * minimumPressMs`.
- `heldSwitches` holds at most one entry per `SwitchId`, and only the ids valid for the current `mode`.
- `pendingPattern` contains only `.` and `-`, with no spaces.
- `recentPresses.taps` and `recentPresses.holds` each hold at most 10 entries.
- `lastCountedReleaseMs` is `null` whenever `mode === 'three-switch'` or whenever `pendingPattern === ''` immediately after a letter ends or a mode change.
- `calibratedDashLimitMs` is `null` iff `calibratedFlag` is `false`.
- A successful calibration never changes `timingSettings.minimumPressMs`; it only sets `dashLimitMs` (raised to `2 * minimumPressMs` when needed) and `letterGapMs` (7.3, 7.4).
- `applyCalibration` leaves `pendingPattern`, `lastCountedReleaseMs`, and `mode` unchanged on success and returns the same state object on failure (7.9, 7.12).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Redundancy review.**

The prework below groups many "FOR ALL" criteria that test the same mechanism from different angles:

- 1.2–1.6 (clamping into range, defaults for invalid input, idempotence, pass-through for in-range values, and defaults for missing fields) are one clamping property: clamp is idempotent, always produces an in-range, correctly-rounded, half-of-dash-limit-respecting result, and treats `NaN`/non-finite/missing the same as "use the default."
- 3.1–3.9 (hold progress formula, boundary at the limit, monotonicity, bad-input safety, and agreement with press-end classification) are two properties: one for the formula/monotonicity/safety, one for agreement with the 1-switch dot/dash decision (3.9), since that one ties two different functions together and deserves its own check.
- 2.2–2.4, 4.2–4.4, 5.2–5.3, 5.6 (classification: ignored vs. counted, dot vs. dash, by mode) collapse into one property per mode family: "1-switch classifies by duration vs. dash limit," "2-switch and 3-switch append their switch's own symbol regardless of duration, once minimum press is met." 2.10, 4.6, 5.8 (negative-duration-is-always-ignored) are the same mechanism and fold into the ignored-press half of those properties.
- 2.5, 2.6, 2.11, 4.7, 4.8, 4.11, 4.12 (letter-gap timing: ends on timeout, late press ends the letter, continues otherwise) collapse into one property per mode ("1-switch and 2-switch end a letter at or after the gap, whether triggered by time-passed or by a new press-start, and never end it before the gap").
- 2.7, 2.9, 4.5, 4.9, 4.10, 5.7, 5.9 (held switch blocks timeout; stray release/key-repeat/wrong-switch/wrong-mode events are no-ops) collapse into one property: "an event that is a Key_Repeat, a stray release, a wrong-mode switch id, or occurs while any switch is held and would otherwise time out, never changes the state and never emits a pattern."
- 4.15 and 5.11 (key-repeat invariance) are the same property applied to two modes; written once, parameterized by mode.
- 6.4, 6.5, 6.8, 9.9, 9.10 (pending pattern only grows by exactly one valid character, and is unaffected by non-counted events) collapse into one property about `pendingPattern` evolution, already implied by the classification properties but restated as its own invariant because it is the one the chart and tape directly depend on.
- 8.1–8.9 (adaptive step ordering, window caps, outlier exclusion, no-move conditions, step bound, drift-band containment, minimum-press floor, recalibration flag) collapse into four properties: no-move conditions (8.3, 8.4, 8.2's outlier half), the step itself (8.5, 8.6: direction, magnitude, no overshoot), containment (8.7, 8.8: stays in band and above the floor), and the recalibration flag (8.9, which applies to every Counted_Press in calibrated 1-switch mode, including the no-move paths). Window-size capping (8.2's non-outlier half) is folded into the step property's postcondition.
- 8.10–8.13 (uncalibrated and ignored presses change nothing, the Letter_Gap, Minimum_Press, and Calibrated_Dash_Limit stay fixed during adaptive moves, and 2-switch and 3-switch modes never touch timing state) are one "timing state is left alone" property (Property 16), together with 9.12 (the flag is false whenever it does not apply).
- 8.14–8.17 (sequence-level: bounded step, no overshoot of midpoint, stays in band, converges to target, windows stay capped) are restatements of the single-step properties applied by induction over a sequence; they become one dedicated "sequence of presses" property per convergence (8.16) plus one that re-checks the single-step invariants hold at every step of an arbitrary sequence (8.14, 8.15, 8.17), since a per-step property alone does not prove a multi-step sequence behaves (floating-point or off-by-one errors could in principle appear only after several steps).
- 7.1–7.4, 7.10 (success path: formulas, clamping, the raise to `2 * Minimum_Press`, the unchanged `Minimum_Press`, flag/field updates, range guarantee) collapse into one property; 7.6–7.9 (failure conditions, including a held switch) collapse into the same property's failure half, and the `applyCalibration` side of 7.9 and 7.12 (state kept on failure, pattern and last release kept on success) is checked in that property too; 7.5, 7.14 (seeding) are one property; 7.11 (order independence) is its own property since it is a relationship between two calls, not a property of one call; 7.13 (recalibration flag on success) folds into the recalibration flag property (Property 14).
- 9.2, 9.3, 9.6, 9.7, 9.11 (readonly types, non-mutation, purity, determinism, named exports) — 9.2, 9.6, 9.11 are compile-time/static checks (readonly fields checked by `tsc`, purity checked by the extended `morse-purity.test.ts`, named exports checked by `index.ts` having no default export), not runtime properties. 9.3 and 9.7 (non-mutation and determinism) collapse into one property run against every event kind.

### Property 1: Timing settings clamping is total, idempotent, and in range

*For any* partial or full `TimingSettings`-shaped input (including `NaN`, `Infinity`, `-Infinity`, non-number values, and missing fields), `clampTimingSettings` does not throw, and the result has `dashLimitMs` a whole number in `[150, 3000]`, `letterGapMs` in `[500, 10000]`, and `minimumPressMs` in `[0, 200]` and at most half of the result's `dashLimitMs`. *For any* such input, clamping the result again returns a deeply equal `TimingSettings` (idempotence), and *for any* input already satisfying all of the above, `clampTimingSettings` returns it unchanged.

**Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6**

### Property 2: Hold progress is a clamped ratio and is monotonic

*For any* finite `pressStartMs`, finite `currentTimeMs >= pressStartMs`, and finite `dashLimitMs > 0`, `computeHoldProgress` returns `holdProgress` equal to `min(1, (currentTimeMs - pressStartMs) / dashLimitMs)` and `isDash` equal to `(currentTimeMs - pressStartMs) >= dashLimitMs`. *For any* fixed `pressStartMs` and `dashLimitMs`, `holdProgress` for a later `currentTimeMs` is never less than `holdProgress` for an earlier one. *For any* `currentTimeMs < pressStartMs`, or any `dashLimitMs` that is not a finite number greater than 0, the result is `{ holdProgress: 0, isDash: false }` with no exception thrown.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8**

### Property 3: Hold progress agrees with 1-switch release classification

*For any* `Press_Start`, `Dash_Limit`, and elapsed time at least the `Minimum_Press`, the `isDash` value returned by `computeHoldProgress` at that elapsed time equals the dot/dash classification that `transition` makes for a `press-end` event on the `main` switch in 1-switch mode with the same `Press_Start`, `Dash_Limit`, and press-end time.

**Validates: Requirements 3.9**

### Property 4: 1-switch release classifies by duration against the dash limit

*For any* `InputState` in 1-switch mode with the `main` switch held, and any press-end time, the resulting `pendingPattern` equals the old `pendingPattern` with `.` appended when the raw duration is in `[minimumPressMs, dashLimitMs)`, with `-` appended when the raw duration is `>= dashLimitMs`, and unchanged when the raw duration is `< minimumPressMs` or negative (including when `minimumPressMs` is 0).

**Validates: Requirements 2.2, 2.3, 2.4, 2.10**

### Property 5: 2-switch and 3-switch releases append their own symbol regardless of length

*For any* `InputState` in 2-switch or 3-switch mode with the `dot` or `dash` switch held, and any press-end time, the resulting `pendingPattern` equals the old `pendingPattern` with `.` (for `dot`) or `-` (for `dash`) appended when the raw duration is `>= minimumPressMs`, whatever the duration's size relative to `dashLimitMs`, and unchanged when the raw duration is `< minimumPressMs` or negative.

**Validates: Requirements 4.2, 4.3, 4.4, 4.6, 5.2, 5.3, 5.6, 5.8**

### Property 6: Letter-gap timeout ends a letter at or after the gap, however it is triggered

*For any* `InputState` in 1-switch or 2-switch mode with a non-empty `pendingPattern`, no held switches, and a `lastCountedReleaseMs`, a `time-passed` event or a `press-start` event whose time is at least `lastCountedReleaseMs + letterGapMs` emits the current `pendingPattern` as `finishedPattern`, clears `pendingPattern` and `lastCountedReleaseMs` (and, for `press-start`, also adds the new switch as held), while the same event at a time strictly less than `lastCountedReleaseMs + letterGapMs` emits no `finishedPattern` and leaves `pendingPattern` unchanged.

**Validates: Requirements 2.5, 2.6, 2.11, 2.12, 4.7, 4.8, 4.11, 4.12, 4.13**

### Property 7: Held switches, stray events, and wrong-mode ids never change state

*For any* `InputState` and any `InputEvent` that is a `press-start` for an already-held switch (Key_Repeat), a `press-end` for a switch that is not held, an event naming a `SwitchId` that does not belong to the current `mode`, or a `time-passed` event while any switch is held, `transition` returns an `InputState` deeply equal to the input and `finishedPattern: null`. *For any* letter that has not ended, the pending pattern stays unchanged for any amount of elapsed time in which no switch event occurs.

**Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9**

### Property 8: Held-switch key repeat is invisible to the result

*For any* sequence of events in 2-switch or 3-switch mode in which a held switch receives one or more extra `press-start` events (Key_Repeat) before its `press-end`, the final `pendingPattern`, every `finishedPattern` emitted, and the final `lastCountedReleaseMs` are identical to the same sequence with the repeats removed.

**Validates: Requirements 4.15, 5.11**

### Property 9: Pending pattern grows by at most one valid character per event

*For any* sequence of `InputEvent`s applied in order from an initial `InputState`, after every event the new `pendingPattern` either equals the previous one or equals the previous one with exactly one `.` or `-` appended, no earlier character ever changes, and whenever a `finishedPattern` is returned it equals the `pendingPattern` from immediately before that event, character for character. The pending pattern passed unchanged to `matchingCharacters` (the prefix matcher) never throws and is never rejected because of an invalid character.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.8, 9.9, 9.10**

### Property 10: Next-switch release ends a 3-switch letter immediately, with no timer

*For any* `InputState` in 3-switch mode with the `next` switch held and a non-empty `pendingPattern`, releasing `next` with a raw duration `>= minimumPressMs` emits the `pendingPattern` as `finishedPattern` in that same event and clears it, with no `time-passed` event required; with an empty `pendingPattern` it removes the switch and emits no `finishedPattern`; `lastCountedReleaseMs` stays `null` throughout 3-switch mode regardless of events.

**Validates: Requirements 5.4, 5.5, 5.10**

### Property 11: Adaptive move does not happen below the sample floor or without a clear order

*For any* calibrated `InputState` in 1-switch mode, a classified `Counted_Press` leaves `dashLimitMs` unchanged whenever, after updating the windows, either window has fewer than 3 entries, or the median recent tap is not shorter than the median recent hold, or the press is an `Outlier_Press` (duration `> 3 * dashLimitMs` before the move) — and in the outlier case the duration is still excluded from `recentPresses` even though the press is still classified as a dash. On each of these no-move paths, `applyAdaptiveStep` still returns a `recalibrationFlag` computed from the unchanged `dashLimitMs` (see Property 14).

**Validates: Requirements 8.2, 8.3, 8.4**

### Property 12: Adaptive move is bounded, directional, and never overshoots

*For any* calibrated `InputState` in 1-switch mode where an adaptive move applies (both windows have at least 3 entries, median tap is shorter than median hold, and the press is not an outlier), the resulting `dashLimitMs` moves toward the clamped target by at most `floor(oldDashLimitMs * 0.05)` milliseconds, never moves to the opposite side of the pre-move midpoint from where it started, never passes the clamped target, and is a whole number of milliseconds.

**Validates: Requirements 8.5, 8.6**

### Property 13: Adaptive moves stay inside the drift band and above the minimum-press floor

*For any* calibrated `InputState` whose `dashLimitMs` starts inside its `Drift_Band`, every adaptive move (Property 12) leaves `dashLimitMs` inside the same `Drift_Band`, at least `2 * minimumPressMs`, and inside `[150, 3000]`.

**Validates: Requirements 8.7, 8.8**

### Property 14: The recalibration flag matches the drift-band edges

*For any* calibrated `InputState` in 1-switch mode after any `Counted_Press` (including an outlier press, a press with fewer than 3 taps or holds in a window, a press where the median tap is not shorter than the median hold, a press where the midpoint equals the `Dash_Limit`, a press where the distance to the target is 0, and a press that moves the limit), `recalibrationFlag` is `true` exactly when the resulting `dashLimitMs` equals the effective lower bound or the effective upper bound of the `Drift_Band`, and `false` otherwise. *For any* successful calibration, whether through `calibrate` or `applyCalibration`, the returned `recalibrationFlag` follows the same rule for the new `Dash_Limit`. *For any* event that is not a `Counted_Press` in calibrated 1-switch mode (an `Ignored_Press`, any event in uncalibrated 1-switch mode, any event in 2-switch or 3-switch mode, a `mode-change`, a failed calibration, and every guarded or no-op event), `recalibrationFlag` is `false`. *For any* event, the `InputState` is the same with or without the flag, because the flag changes no state.

**Validates: Requirements 7.13, 8.9, 9.12**

### Property 15: Repeated identical presses converge and stay bounded

*For any* calibrated `InputState` with `dashLimitMs` inside its `Drift_Band`, and any fixed tap duration shorter than a fixed hold duration (neither an outlier), repeatedly classifying that tap then that hold moves `dashLimitMs` to the clamped whole-millisecond target of Property 12 within a finite number of presses and keeps it there, while at every step along the way the Taps window and the Holds window each hold at most 10 entries.

**Validates: Requirements 8.14, 8.15, 8.16, 8.17**

### Property 16: 2-switch and 3-switch modes never touch timing or calibration state

*For any* `InputState` in 2-switch or 3-switch mode, every `press-start`, `press-end`, and `time-passed` event leaves `timingSettings`, `recentPresses`, and `calibratedDashLimitMs` unchanged, and leaves `recalibrationFlag` as `false` (8.13, 9.12). *For any* `InputState` in 1-switch mode with `calibratedFlag` false, a classified press leaves `timingSettings` and `recentPresses` unchanged (8.10), and *for any* `Ignored_Press` it also leaves them unchanged (8.11). *For any* calibrated 1-switch press, the adaptive move changes only `timingSettings.dashLimitMs` and `recentPresses`: `letterGapMs`, `minimumPressMs`, and `calibratedDashLimitMs` are unchanged (8.12).

**Validates: Requirements 8.10, 8.11, 8.12, 8.13, 9.12**

### Property 17: Calibration succeeds only with enough valid, well-ordered samples

*For any* `CalibrationSamples` with at least 5 tap durations, at least 5 hold durations, at least 1 pause, all finite and non-negative, a shorter median tap than median hold, and no switch held, `calibrate` succeeds and returns `TimingSettings` where `dashLimitMs` is a whole number equal to the median midpoint clamped into `[150, 3000]` and then raised to `2 * minimumPressMs` if lower, `letterGapMs` is clamped into `[500, 10000]`, and `minimumPressMs` equals the `minimumPressMs` of the current settings (unchanged, even when the new `dashLimitMs` is small), with `calibratedDashLimitMs` equal to the final `dashLimitMs`. *For any* `CalibrationSamples` that violates any one of these conditions (too few samples, a non-finite or negative sample, median tap not shorter than median hold, or any switch held), `calibrate` returns `{ kind: 'failed' }` regardless of what the other samples look like. *For any* `InputState` and `CalibrationSamples`, `applyCalibration` on success returns a state with the new `timingSettings`, `calibratedFlag: true`, the new `calibratedDashLimitMs`, the seeded `recentPresses`, empty `heldSwitches`, and the same `pendingPattern`, `lastCountedReleaseMs`, and `mode`, with `finishedPattern: null`; on failure (including while any switch is held) it returns the same state unchanged with `recalibrationFlag: false`.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12**

### Property 18: Calibration seeds recent presses from the newest, non-outlier samples

*For any* successful calibration, the seeded `recentPresses.taps` and `recentPresses.holds` each contain at most 10 entries, contain no entry greater than `3 * newDashLimitMs`, and equal the last entries (in supplied order) of the corresponding supplied list after removing every sample greater than `3 * newDashLimitMs`.

**Validates: Requirements 7.5, 7.14**

### Property 19: Calibration is order-independent except for seeding

*For any* two `CalibrationSamples` that are permutations of each other (same multiset of values in each of the three lists), `calibrate` produces the same success-or-failure result and, on success, deeply equal `TimingSettings` and `calibratedDashLimitMs` for both.

**Validates: Requirements 7.11**

### Property 20: Transitions do not mutate input and are deterministic

*For any* `InputState` and `InputEvent`, the `InputState` passed to `transition` is deeply equal after the call to a copy taken before the call, and calling `transition` twice with deeply equal arguments returns deeply equal `InputOutput` values.

**Validates: Requirements 9.3, 9.7**

## Error Handling

Switch input never throws. Every failure is a value, matching the morse-core convention.

| Situation | Behavior | Requirement |
|---|---|---|
| `TimingSettings` field is `NaN`, `Infinity`, `-Infinity`, or not a number | Field falls back to its default before clamping | 1.3 |
| `TimingSettings` field missing from a partial input | Field falls back to its default before clamping | 1.6 |
| `Dash_Limit` is 0, negative, or not finite (hold progress) | `{ holdProgress: 0, isDash: false }` | 3.7 |
| Current time earlier than `Press_Start` (hold progress) | `{ holdProgress: 0, isDash: false }` | 3.6 |
| Press shorter than `Minimum_Press`, or press-end time earlier than `Press_Start` | `Ignored_Press`: held switch removed, no other state change, no `finishedPattern` | 2.2, 2.10, 4.4, 4.6, 5.6, 5.8 |
| `press-end` for a switch not held, or `press-start` for an already-held switch | Input state returned unchanged (by reference) | 2.9, 4.5, 5.7 |
| Event names a `SwitchId` outside the current mode | Input state returned unchanged (by reference) | 9.9 |
| Event timestamp is not finite or negative | Input state returned unchanged (by reference), no exception | 9.10 |
| `time-passed` or `press-start` timestamp earlier than `lastCountedReleaseMs` | Elapsed time since `lastCountedReleaseMs` treated as 0 ms | 2.12, 4.13 |
| Calibration requested while any switch is held | `calibrate` returns `{ kind: 'failed' }`; `applyCalibration` returns the same state (including `Held_Switches`) with `recalibrationFlag: false` | 7.9 |
| Calibration samples too few, negative, `NaN`, or non-finite, or median tap not shorter than median hold | `calibrate` returns `{ kind: 'failed' }`; `applyCalibration` returns the same state with `recalibrationFlag: false` | 7.6, 7.7, 7.8 |
| Calibrated `Dash_Limit` below `2 * Minimum_Press` after clamping | `Dash_Limit` raised to `2 * Minimum_Press`; `Minimum_Press` stays as it was | 7.3, 7.4, 7.10 |
| Adaptive windows below 3 entries, or median tap not shorter than median hold | `Dash_Limit` unchanged for that press; `recalibrationFlag` still computed from the unchanged limit | 8.3, 8.4, 8.9 |
| Outlier press (duration `> 3 * dashLimitMs`) | Still classified as a dash; excluded from `Recent_Presses`; `Dash_Limit` unchanged; `recalibrationFlag` still computed from the unchanged limit | 8.2, 8.9 |

Safety rules from the workspace rules that this design supports:

- No timing limit can ever leave its safe range. `clampTimingSettings` produces user-supplied settings, `calibrate` clamps its new `Dash_Limit` into 150 to 3000 and `Letter_Gap` into 500 to 10000 and raises the `Dash_Limit` to `2 * Minimum_Press` without touching the `Minimum_Press`, and `applyAdaptiveStep` clamps every target into `computeDriftBand` (accessibility rule 2).
- Nothing is lost because the user was slow: `time-passed` only ever ends a letter, never discards one, and a held switch suppresses timeout entirely (2.7, 4.9), so a user who is mid-press is never cut off (accessibility rule 3).
- The `Recalibration_Flag` only ever suggests recalibration; it changes no state and never stops or delays input (9.12), keeping the user in control (accessibility rule 1: everything still works with one switch, uninterrupted).

Programming errors, such as a missing case in the `event.kind` or `mode` switches, are caught at compile time by strict mode together with an `assertNever` helper in the same style as `message-editor.ts`.

## Testing Strategy

### Approach

Property-based testing applies directly: every function here is a pure function over numbers, strings, small enums, and immutable records, with large input spaces (arbitrary timestamps, durations, and event sequences) and universal rules to check (clamping ranges, classification rules, drift-band containment, convergence). The dual approach from `testing-standards.md` is used:

- **Unit tests** cover the fixed numeric defaults, boundary values (exactly at `Dash_Limit`, exactly at `Letter_Gap`, exactly at `Minimum_Press`), and the worked examples from the requirements (e.g., a 400 ms calibrated `Dash_Limit` moves by at most 20 ms per step).
- **Property tests** cover the 20 properties above using `fast-check`, already in `package.json`. No property-based testing is written from scratch.

Tools: Vitest and fast-check, as in `tech.md`. No jsdom, network, or AI calls are needed; this module has no browser or I/O dependency.

### Property test rules (from `testing-standards.md` and Requirement 10)

- Each of the 20 correctness properties is implemented by exactly one property test, run at least 100 times: `fc.assert(prop, { numRuns: 100 })` or higher.
- Each test has a tag comment in this format:

```ts
// Feature: switch-input, Property 12: Adaptive move is bounded, directional, and never overshoots
// Validates: Requirements 8.5, 8.6
```

- Every property-based test task for this feature is required, with no optional marker, per Requirement 10.6.
- If a property test finds a bug, the failing input is kept as a unit test and a note is added to `docs/kiro-log.md`; a test is never weakened or deleted to make it pass (workspace testing standards).
- Each source file's tests (unit and property) are written in the same task as the file, per Requirement 10.7, and `npm test` passes with zero failures after that task.

### Mode-sequence fuzz tests (Requirement 10.3)

In addition to the 20 properties, each mode gets one dedicated fuzz test that:

1. Generates a random sequence of `press-start`, `press-end`, and `time-passed` events with random non-decreasing timestamps, including repeated `press-start` events for a switch that is already held (to exercise Key_Repeat under realistic conditions), filtered to only the `SwitchId`s valid for that mode.
2. Replays the sequence through `transition` starting from `createInitialInputState(mode)`.
3. Runs at least 100 generated sequences.
4. Asserts every `finishedPattern` collected along the way is non-empty and contains only `.` and `-`.

### Decoder integration test (Requirement 10.5)

One test per mode feeds a `Finished_Pattern` produced by a short, hand-built sequence of `Counted_Press`es (for example, `.-` in 1-switch mode via a short press then a letter-gap timeout) into the existing `decodePattern` from `morse-decoder.ts`, and asserts the decoded result matches the Morse table entry for that pattern (e.g., `A`). This is an integration-style unit test, not a property test, since it exists to prove the two modules agree on one worked example per mode, not to re-test `decodePattern` itself (already covered by the morse-core spec).

### Generators (extending `morse-test-arbitraries.ts`)

| Generator | Definition |
|---|---|
| `switchMode` | `fc.constantFrom('one-switch', 'two-switch', 'three-switch')` |
| `switchIdFor(mode)` | `fc.constantFrom(...)` restricted to the ids valid for `mode` (`main`; `dot`/`dash`; `dot`/`dash`/`next`) |
| `timingSettingsPartial` | `fc.record` with optional fields, each drawn from a mix of valid ranges, `NaN`, `Infinity`, `-Infinity`, and non-number values (via `fc.oneof`), for Property 1 |
| `finiteDurationMs` | `fc.integer({ min: 0, max: 20000 })`, used for presses and pauses |
| `calibrationSamples` | `fc.record` of three arrays of `finiteDurationMs` with the minimum counts required for success, plus a variant that violates each failure condition in turn, for Property 17 |
| `calibratedInputState` | builds an `InputState` with `calibratedFlag: true`, a `calibratedDashLimitMs` and `recentPresses` satisfying the "at least 3 of each" precondition, for Properties 11–15 |
| `eventSequenceFor(mode)` | `fc.array` of `InputEvent`s with non-decreasing `atMs`, respecting held-switch bookkeeping so `press-end` ids are drawn preferentially from currently-held switches, for the mode fuzz tests and Property 9 |

### Unit and example tests

| Test file | Examples |
|---|---|
| `timing-settings.test.ts` | defaults are `{800, 1500, 30}`; `dashLimitMs = 399.5` rounds to 400; `minimumPressMs` above half of `dashLimitMs` is lowered; a fully in-range input is returned with the same values |
| `hold-progress.test.ts` | elapsed exactly equal to `dashLimitMs` gives `holdProgress: 1`, `isDash: true`; elapsed one ms under gives `isDash: false`; `currentTimeMs < pressStartMs` gives `{0, false}` |
| `adaptive-timing.test.ts` | a 401 ms hold against a 400 ms pre-move `dashLimitMs` is not an outlier (only `> 1200` ms is); a worked example moving `dashLimitMs` from 400 toward a 500 ms target moves by exactly 20 ms (5% of 400); the flag is `true` at both band edges and `false` inside the band, and is still computed for an outlier press and for each no-move path |
| `calibration.test.ts` | 5 taps of 100 ms, 5 holds of 500 ms, 1 pause of 1000 ms yields `dashLimitMs: 300`, `letterGapMs: 3000`; a low result is raised to `2 * minimumPressMs` and the `minimumPressMs` stays unchanged; calibration while a switch is held fails and returns no partial state |
| `switch-input.test.ts` | 1-switch: a 799 ms press is a dot, an 800 ms press is a dash; 2-switch: holding `dot` for 2000 ms still appends `.`; 3-switch: releasing `next` with a non-empty pattern ends the letter with no `time-passed` event; a mode change clears `pendingPattern` and `heldSwitches` but keeps `timingSettings`; `applyCalibration` keeps `pendingPattern` and `lastCountedReleaseMs` on success and returns the same state on failure or while a switch is held |

### Purity extension (`morse-purity.test.ts`)

`PURITY_RULES` gains five entries, each matching the forbidden identifier as a whole word, same style as the existing rules:

```ts
{ name: 'no Date', pattern: /\bDate\b/ },
{ name: 'no performance', pattern: /\bperformance\b/ },
{ name: 'no Math.random', pattern: /\bMath\.random\b/ },
{ name: 'no setTimeout', pattern: /\bsetTimeout\b/ },
{ name: 'no setInterval', pattern: /\bsetInterval\b/ },
```

Because `listSourceFiles` already scans every non-test `.ts` file in `src/core/morse/` except `morse-test-arbitraries.ts`, the five new switch-input source files are covered automatically, with no change to the scanning or comment-stripping logic. Five new self-check tests are added in the same style as the existing ones (e.g., `Date` inside a comment passes, `const d = Date.now()` fails, `updateDate` does not trigger), covering Requirement 10.4's "self-check tests for the new rules in the same style as the existing self-checks."

### Coverage map

| Requirement | Tested by |
|---|---|
| 1.1 | Unit test in `timing-settings.test.ts` |
| 1.2 to 1.6 | Property 1 |
| 2.1 | Unit test in `switch-input.test.ts` |
| 2.2 to 2.4, 2.10 | Property 4 |
| 2.5, 2.6, 2.11, 2.12 | Property 6 |
| 2.7, 2.9 | Property 7 |
| 2.8 | Unit test in `switch-input.test.ts` |
| 3.1 to 3.8 | Property 2 |
| 3.9 | Property 3 |
| 4.1 | Unit test in `switch-input.test.ts` |
| 4.2 to 4.4, 4.6 | Property 5 |
| 4.5 | Property 7 |
| 4.7, 4.8, 4.11 to 4.13 | Property 6 |
| 4.9, 4.10 | Property 7 |
| 4.14 | Property 7 |
| 4.15 | Property 8 |
| 5.1 | Property 7 |
| 5.2, 5.3, 5.6, 5.8 | Property 5 |
| 5.4, 5.5, 5.10 | Property 10 |
| 5.7 | Property 7 |
| 5.9 | Property 7 |
| 5.11 | Property 8 |
| 6.1 to 6.5, 6.8 | Property 9 |
| 6.6 | Mode fuzz tests + Property 9 |
| 6.7 | Property 7 (held switch keeps `pendingPattern`) |
| 7.1 to 7.4, 7.6 to 7.10, 7.12 | Property 17 |
| 7.5, 7.14 | Property 18 |
| 7.11 | Property 19 |
| 7.13 | Property 14 |
| 8.1 | Design of `applyAdaptiveStep` (ordering is structural, not a separate runtime property); covered indirectly by Properties 11 to 14 |
| 8.2 to 8.4 | Property 11 |
| 8.5, 8.6 | Property 12 |
| 8.7, 8.8 | Property 13 |
| 8.9 | Property 14 |
| 8.10 to 8.13 | Property 16 |
| 8.14 to 8.17 | Property 15 |
| 9.1 | Structural (one `transition` function); exercised by every other test |
| 9.2 | Compile-time (`readonly` fields, `tsc -b`) |
| 9.3, 9.7 | Property 20 |
| 9.4 | Unit tests in `switch-input.test.ts` |
| 9.5 | Code review / purity test (no `Date`, `performance`, timers) |
| 9.6, 9.11 | `morse-purity.test.ts` extension; `index.ts` named-export review |
| 9.8 | Unit test in `switch-input.test.ts` (mode-change) |
| 9.9, 9.10 | Property 7, Property 9 |
| 9.12 | Property 14, Property 16 |
| 10.1 to 10.9 | This Testing Strategy section and the task list that follows it |

### Done checklist for the tasks that will follow

- `npm test` passes with every property at 100 or more runs.
- `npm run lint` and `npm run build` (`tsc -b`) pass in strict mode with no `any`.
- Imports match file names exactly, including case.
- Only named exports are used; `index.ts` is extended with the new modules' exports.
- `morse-purity.test.ts` passes with the five new rules and their self-checks.
- No file in `src/core/morse/` imports `Date`, `performance`, `Math.random`, `setTimeout`, `setInterval`, or anything from Requirement 9.6's existing list.
