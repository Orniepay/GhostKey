# Implementation Plan: switch-input

## Overview

All new code goes in `src/core/morse/` as pure TypeScript: no React, no browser objects, no clock, no timers, no `any`, named exports only, kebab-case file names, and each test file next to its source file (`x.ts` has `x.test.ts`). Files are built bottom-up: timing settings, hold progress, adaptive timing, calibration, then the switch input state machine, then shared generators, purity rules, barrel exports, integration tests, and fuzz tests.

Rules for every task below:

- Every property-based test task is required. No task or sub-task has a `*` suffix (Requirement 10.6).
- Unit tests and property-based tests for a source file are written in the same parent task as that file (Requirement 10.7). `npm test` must pass with zero failing tests when each parent task is finished.
- Each property test runs at least 100 times (`numRuns: 100` or more) and carries the two tag comments `// Feature: switch-input, Property N: <title>` and `// Validates: Requirements X.Y`. Each test names its requirement and criterion number (Requirement 10.2).
- Where `design.md` and `requirements.md` disagree, `requirements.md` wins (see the Notes section).
- Follow `.kiro/steering/testing-standards.md`: never weaken or delete a test to make it pass. If a property test finds a bug, keep the failing input as a unit test and add a note to `docs/kiro-log.md`.

## Tasks

- [ ] 1. Timing settings (`timing-settings.ts`)
  - [ ] 1.1 Implement `timing-settings.ts` with unit tests in `timing-settings.test.ts`
    - Export `TimingSettings` (all fields `readonly`), `DEFAULT_TIMING_SETTINGS` (`{ dashLimitMs: 400, letterGapMs: 1500, minimumPressMs: 30 }`), `roundHalfUp`, and `clampTimingSettings(input: Partial<TimingSettings>)`
    - Clamp in the order of Requirement 1.2: Dash_Limit (round half up, 150 to 3000), then Letter_Gap (500 to 10000), then Minimum_Press (0 to 200 and at most half of the clamped Dash_Limit, rounded down to a number that keeps this true)
    - Treat `NaN`, `Infinity`, `-Infinity`, non-number values, and missing fields as the default for that field, with no exception
    - Unit tests: defaults are 400, 1500, 30; 399.5 rounds to 400; a Minimum_Press above half the Dash_Limit is lowered; in-range input is returned with the same values; missing and non-finite fields use defaults; boundary values 150, 3000, 500, 10000, 0, 200
    - `npm test` passes
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6_

  - [ ] 1.2 Write property test for timing settings clamping
    - **Property 1: Timing settings clamping is total, idempotent, and in range**
    - Use a local generator that mixes valid numbers, `NaN`, `Infinity`, `-Infinity`, non-number values, and missing fields
    - Check: no throw, every field in range, Dash_Limit is a whole number, Minimum_Press at most half the Dash_Limit, clamping twice equals clamping once, in-range input is returned unchanged
    - **Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6**

- [ ] 2. Hold progress (`hold-progress.ts`)
  - [ ] 2.1 Implement `hold-progress.ts` with unit tests in `hold-progress.test.ts`
    - Export `HoldProgressResult` and `computeHoldProgress(pressStartMs, currentTimeMs, dashLimitMs)`
    - `holdProgress = min(1, elapsed / dashLimitMs)` and `isDash = elapsed >= dashLimitMs`
    - Return `{ holdProgress: 0, isDash: false }` when the current time is earlier than the Press_Start, or the Dash_Limit is 0, negative, or not finite, with no exception
    - Unit tests: elapsed equal to the limit gives 1 and `isDash: true`; one ms under gives `isDash: false`; elapsed above the limit gives exactly 1; earlier current time gives 0 and false; limits of 0, -1, `NaN`, `Infinity` give 0 and false
    - `npm test` passes
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [ ] 2.2 Write property test for hold progress
    - **Property 2: Hold progress is a clamped ratio and is monotonic**
    - Check the formula, the `isDash` rule, monotonic growth for a later current time with the same Press_Start and Dash_Limit, and the safe result for bad input
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8**

- [ ] 3. Adaptive timing (`adaptive-timing.ts`)
  - [ ] 3.1 Implement `adaptive-timing.ts` with unit tests in `adaptive-timing.test.ts`
    - Export `RecentPresses`, `EMPTY_RECENT_PRESSES`, `DriftBand`, `computeDriftBand`, `isOutlierPress`, `median`, `AdaptiveStepResult`, and `applyAdaptiveStep`
    - `computeDriftBand`: lower = max(`roundHalfUp(0.75 * calibrated)`, 150, `2 * minimumPressMs`); upper = min(`roundHalfUp(1.5 * calibrated)`, 3000); if lower is above upper, the band is the single value of the upper bound
    - `isOutlierPress`: duration greater than 3 times the pre-move Dash_Limit
    - `median` sorts a copy and averages the two middle values for an even count
    - `applyAdaptiveStep` follows Requirement 8 in order: outlier (windows and Dash_Limit unchanged, press is still a dash); otherwise push to the Taps or Holds window and keep the last 10; fewer than 3 in either window gives no move; median tap not shorter than median hold gives no move; midpoint equal to the Dash_Limit gives no move; otherwise target is the midpoint rounded down when above the Dash_Limit and rounded up when below it, clamped into the Drift_Band; the move is the smaller of the distance to the target and `floor(dashLimit * 0.05)`
    - Always compute the `recalibrationFlag` at the end from the final Dash_Limit and the Drift_Band, including for outlier presses and no-move cases (Requirement 8.9)
    - Never change the Letter_Gap, the Minimum_Press, or the Calibrated_Dash_Limit (Requirement 8.12)
    - Unit tests: a 401 ms press against a 400 ms limit is not an outlier and a 1201 ms press is; a move from 400 toward a 500 ms target changes the limit by exactly 20 ms; drift band for 400 is 300 to 600; band for a very large Minimum_Press collapses to the single upper value; even-count median; flag is true at both band edges and false inside the band; flag is still computed for an outlier press
    - `npm test` passes
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.12_

  - [ ] 3.2 Write property test for the no-move conditions
    - **Property 11: Adaptive move does not happen below the sample floor or without a clear order**
    - Cover: fewer than 3 Taps or fewer than 3 Holds, median tap not shorter than median hold, and the outlier press (still a dash, not stored in the windows, Dash_Limit unchanged)
    - **Validates: Requirements 8.2, 8.3, 8.4**

  - [ ] 3.3 Write property test for bounded, directional moves
    - **Property 12: Adaptive move is bounded, directional, and never overshoots**
    - Check: change is at most `floor(oldDashLimit * 0.05)`, never moves away from or past the midpoint, never passes the clamped target, result is a whole number, at least 1 ms when the distance to the target is 1 ms or more
    - **Validates: Requirements 8.5, 8.6**

  - [ ] 3.4 Write property test for drift band containment
    - **Property 13: Adaptive moves stay inside the drift band and above the minimum-press floor**
    - Start with the Dash_Limit inside the Drift_Band. Check it stays in the band, at least `2 * minimumPressMs`, and inside 150 to 3000. Add a case where the Dash_Limit starts outside the band and still moves toward the clamped target.
    - **Validates: Requirements 8.7, 8.8**

  - [ ] 3.5 Write property tests for sequences of classified presses
    - **Property 15: Repeated identical presses converge and stay bounded**
    - Run random sequences of classified presses from a calibrated state. At every step check: change at most 5 percent, no move away from or past the midpoint, inside the Drift_Band, at least `2 * minimumPressMs`, whole-millisecond value, and each window at most 10 entries. Check that repeating the same Tap and the same Hold (neither an outlier) reaches the clamped whole-millisecond target in a finite number of presses and stays there.
    - **Validates: Requirements 8.14, 8.15, 8.16, 8.17**

- [ ] 4. Calibration (`calibration.ts`)
  - [ ] 4.1 Implement `calibration.ts` with unit tests in `calibration.test.ts`
    - Export `CalibrationSamples`, `CalibrationResult`, and `calibrate(samples, currentSettings, isAnySwitchHeld)`
    - Fail (`{ kind: 'failed' }`) when any switch is held, fewer than 5 taps, fewer than 5 holds, no pauses, any sample negative or not finite, or median tap not shorter than median hold
    - On success: `dashLimitMs = roundHalfUp((medianTap + medianHold) / 2)` and `letterGapMs = roundHalfUp(3 * medianPause)`; clamp the Dash_Limit into 150 to 3000 and the Letter_Gap into 500 to 10000; then raise the Dash_Limit to `2 * minimumPressMs` if it is lower; keep the current Minimum_Press unchanged (Requirement 7.3 and 7.4)
    - Seed `recentPresses` per window: remove samples greater than `3 * newDashLimit`, then keep the last 10 in supplied order
    - Return `calibratedDashLimitMs` equal to the final Dash_Limit and `recalibrationFlag` from `computeDriftBand` (Requirement 7.13)
    - Unit tests: 5 taps of 100, 5 holds of 500, 1 pause of 1000 gives Dash_Limit 300 and Letter_Gap 3000; a held switch fails; each failure condition fails; even-count medians round half up; a low result is raised to `2 * minimumPressMs`; Minimum_Press is unchanged; seeding drops outliers and keeps the newest 10
    - `npm test` passes
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.13_

  - [ ] 4.2 Write property test for calibration seeding
    - **Property 18: Calibration seeds recent presses from the newest, non-outlier samples**
    - **Validates: Requirements 7.5, 7.14**

  - [ ] 4.3 Write property test for calibration order independence
    - **Property 19: Calibration is order-independent except for seeding**
    - Compare a sample set with a shuffled copy: same result kind, equal Timing_Settings, equal Calibrated_Dash_Limit
    - **Validates: Requirements 7.11**

- [ ] 5. Checkpoint - timing, hold progress, adaptive timing, calibration
  - Run `npm test`, `npm run lint`, and `npm run build`. Ensure all pass, ask the user if questions arise.

- [ ] 6. Switch input state machine (`switch-input.ts`)
  - [ ] 6.1 Create `switch-input.ts` base with unit tests in `switch-input.test.ts`
    - Export `SwitchMode`, `SwitchId`, `InputState`, `InputEvent`, `InputOutput` (every field `readonly`, including nested values), `createInitialInputState(mode)`, `transition(state, event)`, and `pendingPatternOf(state)`
    - `createInitialInputState`: default Timing_Settings, `calibratedFlag: false`, `calibratedDashLimitMs: null`, empty Recent_Presses, empty pattern, no held switches, `lastCountedReleaseMs: null`
    - `transition` guards first: a Switch_Id that does not belong to the mode, or a timestamp that is not finite or is negative, returns the same state, `finishedPattern: null`, `recalibrationFlag: false`, with no exception
    - `mode-change`: keep Timing_Settings, Calibrated_Flag, Calibrated_Dash_Limit, and Recent_Presses; clear the pattern, held switches, and Last_Counted_Release; no Finished_Pattern; flag false
    - Use an `assertNever` helper for the event kind and mode switches, in the style of `message-editor.ts`
    - Unit tests: initial state for each mode; mode change keeps settings and clears the rest; wrong-mode Switch_Id and bad timestamps return an equal state; `pendingPatternOf` returns the pattern and does not change the state
    - `npm test` passes
    - _Requirements: 6.1, 6.2, 9.1, 9.2, 9.3, 9.4, 9.5, 9.8, 9.9, 9.10, 9.11_

  - [ ] 6.2 Implement 1-switch handling in `switch-input.ts` with unit tests
    - `press-start`: ignore Key_Repeat; if the pattern is not empty and the elapsed time since the Last_Counted_Release (never below 0) is at least the Letter_Gap, return the pattern as the Finished_Pattern, clear it and the Last_Counted_Release, then add the switch; otherwise add the switch and continue the same letter
    - `press-end` on `main`: ignore a switch that is not held; raw duration is the end time minus Press_Start with no clamping; below Minimum_Press (including negative) is an Ignored_Press that only removes the switch; otherwise call `computeHoldProgress` to decide `.` or `-`, append it, set the Last_Counted_Release
    - `time-passed`: no change while a switch is held or the pattern is empty; at or after the Letter_Gap, emit the pattern and clear it and the Last_Counted_Release
    - Unit tests: 399 ms is a dot and 400 ms is a dash (default limits); 29 ms is ignored and 30 ms counts; an Ignored_Press does not restart the letter gap; letter ends exactly at the Letter_Gap and not one ms before; a late press ends the previous letter; a time-passed event earlier than the Last_Counted_Release counts as 0 ms elapsed; negative duration is ignored when Minimum_Press is 0
    - `npm test` passes
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 3.9_

  - [ ] 6.3 Implement 2-switch handling in `switch-input.ts` with unit tests
    - `dot` appends `.` and `dash` appends `-` on a Counted_Press, whatever the press length; both switches can be held at once with their own Press_Start; the letter-gap rules are the same as in 1-switch mode; Timing_Settings, Recent_Presses, and Calibrated_Dash_Limit are never changed
    - Unit tests: holding `dot` for 2000 ms appends one `.`; a 1 ms `dash` press with Minimum_Press 0 appends `-`; both switches held at once each add their own symbol; Ignored_Press does not restart the letter gap; letter ends at the Letter_Gap; late press ends the previous letter
    - `npm test` passes
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 4.14, 8.13_

  - [ ] 6.4 Implement 3-switch handling in `switch-input.ts` with unit tests
    - `dot` and `dash` append their symbol on a Counted_Press; `next` ends the letter in the same press-end event (non-empty pattern) or only removes the switch (empty pattern); `time-passed` never changes the state; Last_Counted_Release stays `null`
    - Unit tests: releasing `next` with `.-` pending returns `.-` with no time-passed event; releasing `next` with an empty pattern returns nothing; a short press on any switch does nothing; time-passed changes nothing whether or not a switch is held; negative duration is ignored
    - `npm test` passes
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 8.13_

  - [ ] 6.5 Wire adaptive timing and calibration into `switch-input.ts` with unit tests
    - In 1-switch mode with `calibratedFlag` true, call `applyAdaptiveStep` after classifying a Counted_Press with the pre-move Dash_Limit; store the new Recent_Presses and Dash_Limit; return its `recalibrationFlag`; the Calibrated_Dash_Limit never changes during adaptive moves
    - With `calibratedFlag` false, leave Timing_Settings and Recent_Presses unchanged and return flag false; an Ignored_Press changes neither; `recalibrationFlag` is false for every other event
    - Add and export `applyCalibration(state, samples)`: calls `calibrate` with whether any switch is held; on success returns a new state with the new Timing_Settings, `calibratedFlag: true`, the Calibrated_Dash_Limit, and seeded Recent_Presses, keeping the pattern, held switches, and Last_Counted_Release; on failure returns the same state unchanged
    - Unit tests: classification uses the pre-move limit; an outlier press appends `-` and is not stored; adaptive move of at most 5 percent per press; flag true at a band edge; not calibrated means no change; calibration while a switch is held keeps the whole state; successful calibration keeps the pending pattern
    - `npm test` passes
    - _Requirements: 7.4, 7.9, 7.12, 8.1, 8.2, 8.9, 8.10, 8.11, 8.12, 9.12_

  - [ ] 6.6 Write property test for calibration success and failure
    - **Property 17: Calibration succeeds only with enough valid, well-ordered samples**
    - For `calibrate`: generate valid samples and violations of each condition in turn. Check ranges, whole-number Dash_Limit, Dash_Limit at least `2 * minimumPressMs`, unchanged Minimum_Press, Calibrated_Dash_Limit equal to the final Dash_Limit, and the failed result for every violation (too few samples, a negative or non-finite sample, median tap not shorter than median hold, any switch held).
    - For `applyCalibration`: on success check the new Timing_Settings, `calibratedFlag: true`, the new Calibrated_Dash_Limit, seeded Recent_Presses, empty held switches, the same pending pattern, the same Last_Counted_Release, the same mode, and `finishedPattern: null`. On failure (including while any switch is held) check the same state is returned with `recalibrationFlag: false`.
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12**

  - [ ] 6.7 Write property test for the recalibration flag
    - **Property 14: The recalibration flag matches the drift-band edges**
    - After every Counted_Press in calibrated 1-switch mode (including an outlier press, fewer than 3 samples in a window, median tap not shorter than median hold, midpoint equal to the Dash_Limit, zero distance to the target, and a press that moves the limit), check the flag is true exactly when the resulting Dash_Limit equals the effective lower or upper bound of the Drift_Band, and false otherwise
    - For a successful `calibrate` and `applyCalibration`, check the returned flag follows the same rule for the new Dash_Limit
    - Check the flag is false for every other event: an Ignored_Press, any event in uncalibrated 1-switch mode, any event in 2-switch or 3-switch mode, a `mode-change`, a failed calibration, and every guarded or no-op event
    - Check the resulting state is the same with or without the flag
    - **Validates: Requirements 7.13, 8.9, 9.12**

  - [ ] 6.8 Write property test for hold progress agreeing with release classification
    - **Property 3: Hold progress agrees with 1-switch release classification**
    - **Validates: Requirements 3.9**

  - [ ] 6.9 Write property test for 1-switch classification
    - **Property 4: 1-switch release classifies by duration against the dash limit**
    - Include a Minimum_Press of 0 and press-end times earlier than the Press_Start
    - **Validates: Requirements 2.2, 2.3, 2.4, 2.10**

  - [ ] 6.10 Write property test for 2-switch and 3-switch classification
    - **Property 5: 2-switch and 3-switch releases append their own symbol regardless of length**
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.6, 5.2, 5.3, 5.6, 5.8**

  - [ ] 6.11 Write property test for the letter-gap timeout
    - **Property 6: Letter-gap timeout ends a letter at or after the gap, however it is triggered**
    - Cover `time-passed` and `press-start` events, both 1-switch and 2-switch, exactly at the gap, one ms before it, and with times earlier than the Last_Counted_Release
    - **Validates: Requirements 2.5, 2.6, 2.11, 2.12, 4.7, 4.8, 4.11, 4.12, 4.13**

  - [ ] 6.12 Write property test for no-op events
    - **Property 7: Held switches, stray events, and wrong-mode ids never change state**
    - Cover Key_Repeat, a release for a switch that is not held, wrong-mode Switch_Ids, and time-passed while a switch is held (the pattern is kept for any elapsed time)
    - **Validates: Requirements 2.7, 2.9, 4.5, 4.9, 4.14, 5.1, 5.7, 5.9, 6.7, 9.9**

  - [ ] 6.13 Write property test for key repeat invisibility
    - **Property 8: Held-switch key repeat is invisible to the result**
    - Run for 2-switch and 3-switch mode: the final pattern, every Finished_Pattern, and the final Last_Counted_Release equal those of the same sequence with the repeats removed
    - **Validates: Requirements 4.15, 5.11**

  - [ ] 6.14 Write property test for pending pattern growth
    - **Property 9: Pending pattern grows by at most one valid character per event**
    - Use random sequences in all three modes. Check only `.` and `-` appear, growth only on a Counted_Press end, no earlier character changes, a Finished_Pattern equals the pattern from just before the event, and `matchingCharacters(pendingPatternOf(state))` does not throw and returns a non-empty list for a one-character pattern
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.8, 9.9, 9.10**

  - [ ] 6.15 Write property test for the 3-switch next switch
    - **Property 10: Next-switch release ends a 3-switch letter immediately, with no timer**
    - **Validates: Requirements 5.4, 5.5, 5.10**

  - [ ] 6.16 Write property test for 2-switch and 3-switch timing isolation
    - **Property 16: 2-switch and 3-switch modes never touch timing or calibration state**
    - **Validates: Requirements 8.10, 8.11, 8.12, 8.13, 9.12**

  - [ ] 6.17 Write property test for immutability and determinism
    - **Property 20: Transitions do not mutate input and are deterministic**
    - Compare the state before and after each call (deep copy including the held-switches map) and compare two calls with equal arguments, for every event kind and mode
    - **Validates: Requirements 9.3, 9.7**

- [ ] 7. Checkpoint - switch input state machine
  - Run `npm test`, `npm run lint`, and `npm run build`. Ensure all pass, ask the user if questions arise.

- [ ] 8. Shared test generators (`morse-test-arbitraries.ts`)
  - [ ] 8.1 Extend `morse-test-arbitraries.ts`
    - Add `switchMode`, `switchIdFor(mode)`, `timingSettingsPartial`, `finiteDurationMs`, `calibrationSamples` (valid samples plus a variant for each failure condition), `calibratedInputState`, and `eventSequenceFor(mode)` (non-decreasing timestamps, releases drawn preferably from held switches, repeated press starts for held switches)
    - Replace the local copies of these generators in the earlier test files with the shared ones, without reducing the number of runs or the assertions
    - `npm test` passes
    - _Requirements: 10.2, 10.3, 10.8, 10.9_

  - [ ] 8.2 Write unit tests for the shared generators in `morse-test-arbitraries.test.ts`
    - Check generated event sequences have non-decreasing timestamps and only Switch_Ids valid for the mode, `calibratedInputState` has at least 3 entries in each window and a Dash_Limit inside the Drift_Band, and the failure variants of `calibrationSamples` really violate one condition
    - _Requirements: 10.3, 10.9_

- [ ] 9. Purity test extension (`morse-purity.test.ts`)
  - [ ] 9.1 Add the new purity rules and self-checks
    - Add to `PURITY_RULES`: `no Date` (`/\bDate\b/`), `no performance` (`/\bperformance\b/`), `no Math.random` (`/\bMath\.random\b/`), `no setTimeout` (`/\bsetTimeout\b/`), `no setInterval` (`/\bsetInterval\b/`). Keep every existing rule and the scanning logic.
    - Add self-check tests in the existing style for each new rule: flagged in code, ignored in a line comment, ignored in a block comment, and not triggered by a longer name such as `updateDate` or `performanceScore`
    - Confirm the new source files from tasks 1 to 6 pass the scan
    - `npm test` passes
    - _Requirements: 9.5, 9.6, 10.4_

- [ ] 10. Barrel exports (`index.ts`)
  - [ ] 10.1 Extend `index.ts` with named exports
    - Export from `timing-settings`, `hold-progress`, `adaptive-timing`, `calibration`, and `switch-input`: all public functions, constants, and types (use `export type` for types). No default exports and no name clashes with existing exports.
    - _Requirements: 9.11_

  - [ ] 10.2 Write a test in `index.test.ts` for the barrel
    - Import everything from `./index` and check each new function and constant is defined, and that the module has no `default` export
    - _Requirements: 9.11, 10.1_

- [ ] 11. Decoder integration tests
  - [ ] 11.1 Add `decodePattern` integration tests to `switch-input.test.ts`
    - 1-switch: a short press then a long press, then a Letter_Gap timeout gives `.-`; `decodePattern('.-')` returns the entry that `lookupPattern`/`MORSE_TABLE` holds for that pattern (`A`)
    - 2-switch: `dot` then `dash` presses, then a Letter_Gap timeout, give the same result
    - 3-switch: `dot`, `dash`, then `next` give the same result with no time-passed event
    - Add a special code case for each mode (for example `----` decodes to the undo action) and check the decoded value equals the table entry
    - `npm test` passes
    - _Requirements: 10.5_

- [ ] 12. Random-sequence fuzz tests
  - [ ] 12.1 Add the 1-switch fuzz test to `switch-input.test.ts`
    - Use `eventSequenceFor('one-switch')`, replay from `createInitialInputState('one-switch')`, run at least 100 sequences, and check every Finished_Pattern is non-empty and made only of `.` and `-`
    - **Validates: Requirements 10.3, 6.2**

  - [ ] 12.2 Add the 2-switch fuzz test to `switch-input.test.ts`
    - Same as 12.1 for `'two-switch'`, including repeated press starts for held switches
    - **Validates: Requirements 10.3, 6.2**

  - [ ] 12.3 Add the 3-switch fuzz test to `switch-input.test.ts`
    - Same as 12.1 for `'three-switch'`, including repeated press starts for held switches
    - **Validates: Requirements 10.3, 6.2**

- [ ] 13. Final checkpoint - tests, lint, build
  - Run `npm test`, `npm run lint`, and `npm run build`. Ensure all pass, ask the user if questions arise.

## Notes

- No task in this plan is optional. Property-based test tasks are required (Requirement 10.6), and tests for a source file live in the same parent task as that file (Requirement 10.7).
- Properties 11 to 13 and 15 are tested directly against `applyAdaptiveStep` in task 3, where the adaptive rules live. Task 6.5 and the tests for Properties 14 and 16 (tasks 6.7 and 6.16) cover the same rules through `transition`.
- Property 14 is one task (6.7) and Property 17 is one task (6.6). Both sit after `applyCalibration` exists (task 6.5) because they cover `calibrate` and `applyCalibration` as well as `transition`.
- Conflicts between `design.md` and `requirements.md` (requirements win in this plan):
  1. Calibration keeps the Minimum_Press unchanged (7.4) and raises the Dash_Limit to `2 * minimumPressMs` (7.3). The design routes calibration through `clampTimingSettings`, which would lower the Minimum_Press.
  2. The design's `applyAdaptiveStep` returns early for outlier presses and for the "fewer than 3" and "median tap not shorter" cases without saying the Recalibration_Flag is computed. Requirement 8.9 requires the flag after every Counted_Press in calibrated 1-switch mode, so the flag is computed at the end in every case.
  3. Outlier handling: the outlier press stays a dash, is not stored in the windows, and leaves the Dash_Limit unchanged (8.2). The design says the same in prose but its numbered steps do not tie the outlier check to the flag.
  4. The design has no way to apply a calibration to an `Input_State`. `InputEvent` has no calibration kind, and 7.9 and 7.12 need the held switches, pending pattern, and Last_Counted_Release kept. Task 6.5 adds `applyCalibration` for this.
  5. Seeding: the design says `calibrate` computes the seed from the supplied lists. This matches 7.5 and 7.14, but the plan also tests it in 4.2 against the "supplied order" rule, because 7.11 order independence does not apply to seeds.
  6. The design maps Requirement 8 criteria by its own grouping: it lists 8.10 and 8.11 under 2-switch and 3-switch isolation (Property 16), and 8.14 and 8.15 under Property 13 and 15 in different places. The requirements place 8.10 and 8.11 in 1-switch mode, 8.12 across all adaptive moves, 8.13 in 2-switch and 3-switch mode, and 8.14 to 8.17 as sequence rules. Tasks use the numbering from `requirements.md`.
- Property coverage (each property has exactly one required test task):

| Property | Task |
|---|---|
| 1 | 1.2 |
| 2 | 2.2 |
| 3 | 6.8 |
| 4 | 6.9 |
| 5 | 6.10 |
| 6 | 6.11 |
| 7 | 6.12 |
| 8 | 6.13 |
| 9 | 6.14 |
| 10 | 6.15 |
| 11 | 3.2 |
| 12 | 3.3 |
| 13 | 3.4 |
| 14 | 6.7 |
| 15 | 3.5 |
| 16 | 6.16 |
| 17 | 6.6 |
| 18 | 4.2 |
| 19 | 4.3 |
| 20 | 6.17 |

- Each property test uses the tag format `// Feature: switch-input, Property N: <title>` followed by `// Validates: Requirements X.Y`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "3.1"] },
    { "id": 2, "tasks": ["2.2", "3.2", "4.1"] },
    { "id": 3, "tasks": ["3.3", "4.2"] },
    { "id": 4, "tasks": ["3.4", "4.3"] },
    { "id": 5, "tasks": ["3.5", "6.1"] },
    { "id": 6, "tasks": ["6.2"] },
    { "id": 7, "tasks": ["6.3"] },
    { "id": 8, "tasks": ["6.4"] },
    { "id": 9, "tasks": ["6.5"] },
    { "id": 10, "tasks": ["6.6"] },
    { "id": 11, "tasks": ["6.7"] },
    { "id": 12, "tasks": ["6.8"] },
    { "id": 13, "tasks": ["6.9"] },
    { "id": 14, "tasks": ["6.10"] },
    { "id": 15, "tasks": ["6.11"] },
    { "id": 16, "tasks": ["6.12"] },
    { "id": 17, "tasks": ["6.13"] },
    { "id": 18, "tasks": ["6.14"] },
    { "id": 19, "tasks": ["6.15"] },
    { "id": 20, "tasks": ["6.16"] },
    { "id": 21, "tasks": ["6.17"] },
    { "id": 22, "tasks": ["8.1"] },
    { "id": 23, "tasks": ["8.2", "9.1", "10.1"] },
    { "id": 24, "tasks": ["10.2", "11.1"] },
    { "id": 25, "tasks": ["12.1"] },
    { "id": 26, "tasks": ["12.2"] },
    { "id": 27, "tasks": ["12.3"] }
  ]
}
```
