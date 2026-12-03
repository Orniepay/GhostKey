# Implementation Plan: main-screen

## Overview

This plan builds the first browser UI for Ghost Key in TypeScript with React function components. The only new file in `src/core/` is `src/core/morse/input-pipeline.ts`, and it is built first. After that, the order is: color tokens and contrast helper, test fakes, services (clock, settings, speech, alert audio, match-media), pure hook logic, the one-time test setup for UI tests, hooks, the hold icon, telegraph tape, Morse chart, press buttons, message area, speech, SOS, lantern alert, settings panel, `App.tsx`, Vite starter removal, keyboard-only and one-switch-only flow tests, and static checks.

Rules for every task below:

- Every test task is required. No task or sub-task has a `*` suffix (Requirement 19.1, 19.13). Unit tests and property-based tests for a source file are written in the same parent task as that file, in a `.test.ts` or `.test.tsx` file next to it with the same base name.
- Each property test runs at least 100 times (`numRuns: 100` or more) and carries the two tag comments `// Feature: main-screen, Property N: <title>` and `// Validates: Requirement X.Y` (Requirement 19.3). Each property has exactly one test task.
- Tests use fakes only: a fake Clock, a fake `speechSynthesis`, a fake audio context, a fake `matchMedia`, and a fake `localStorage`. They make no network calls and never wait on real time (Requirement 19.6).
- Follow `.kiro/steering/testing-standards.md`: never weaken, skip, or delete a test to make it pass. If a property test finds a bug, keep the failing input as a unit test and add a note to `docs/kiro-log.md`.
- Follow `structure.md`, `tech.md`, `accessibility.md`, and `design-system.md`: named exports only, no `any`, strict TypeScript, no color value outside `src/styles/tokens.css`, PascalCase for component files and kebab-case for all other files, and import paths that match file names exactly.
- Nothing in `src/assets/` is edited. In particular `src/assets/icons/pumpkin-halo-wings-top.svg` is never edited.
- Add no package except the three approved test dev dependencies (`jsdom`, `@testing-library/react`, `@testing-library/dom`), and only in task 7.1 after asking the user (Requirement 18.11, 19.2).
- When a task is finished, `npm test` must pass with zero failing and zero skipped tests (Requirement 19.14).

## Tasks

- [x] 1. Core input pipeline (`src/core/morse/input-pipeline.ts`)
  - [x] 1.1 Implement `input-pipeline.ts` with unit tests in `input-pipeline.test.ts` and add the barrel export
    - Export `PipelineResult` (all fields `readonly`: `inputState`, `editingState`, `finishedPattern`, `decodedResult`, `event`, `recalibrationFlag`) and `applyInputEvent(inputState, editingState, event)`
    - Call `transition`; only when `finishedPattern` is not `null`, call `decodePattern` once and `applyDecodeResult` once; otherwise return the same `editingState` reference with `decodedResult: null` and `event: null`; pass `recalibrationFlag` through; do not change the text between the calls
    - Import only from sibling core files (`switch-input`, `morse-decoder`, `message-editor`, `morse-types`). No React, no browser globals, no clock, no timers.
    - Add `export { applyInputEvent } from './input-pipeline'` and `export type { PipelineResult } from './input-pipeline'` to `src/core/morse/index.ts` and nothing else
    - Unit tests: a null `finishedPattern` leaves `editingState` reference-equal; a finished letter appends its character; space, undo, confirm, and SOS patterns produce the matching `event`; an invalid pattern leaves the text unchanged and gives an invalid `decodedResult`; `time-passed` and `mode-change` events pass through; `recalibrationFlag` is passed through; the barrel exports `applyInputEvent`
    - Run `morse-purity.test.ts` and confirm it still passes unchanged; if it fails, fix `input-pipeline.ts`, not the test
    - `npm test` passes
    - _Requirements: 2.5, 2.6, 2.12, 11.2, 11.3, 11.4, 11.5, 11.10, 18.1_

  - [x] 1.2 Write property test for exactly-once decode and apply
    - **Property 4: The Core_Pipeline decodes and applies exactly once per non-null finished pattern, and never otherwise**
    - Use the shared generators for `InputState`, `EditingState`, and `InputEvent`; compare with calling `transition`, `decodePattern`, and `applyDecodeResult` directly
    - **Validates: Requirements 2.5, 2.6**

  - [x] 1.3 Write property test for agreement with the direct core calls
    - **Property 6: The Core_Pipeline wrapper agrees with calling the core functions directly**
    - Fold random event sequences with non-decreasing times through `applyInputEvent` and through the direct calls; compare the final `EditingState.text`; add a case where a supported character is added and then undone and the text returns to its earlier value
    - **Validates: Requirements 2.12, 11.7, 11.9, 11.10**

- [x] 2. Color tokens and contrast helper
  - [x] 2.1 Create `src/styles/tokens.css` with every color for both modes
    - Define the custom properties from `design-system.md` for Halloween mode (`--bg`, `--panel`, `--text`, `--text-muted`, `--pumpkin`, `--ghost`, `--glow`) and Calm mode (`--bg`, `--panel`, `--text`, `--accent`), selected by a class or data attribute on the root element, and add any further token a later task needs (focus outline, border, faded text) here and nowhere else
    - Every color value in the project lives in this file
    - _Requirements: 16.8, 16.9, 18.4, 18.7_

  - [x] 2.2 Implement the contrast helper `src/test-support/contrast-ratio.ts` with unit tests in `contrast-ratio.test.ts`
    - Export `parseHexColor`, `relativeLuminance`, and `contrastRatio(foreground, background)` using the WCAG 2.2 formula, plus a `readTokens(css)` function that parses `tokens.css` into a map per mode
    - Unit tests: black on white is 21:1; identical colors are 1:1; the ratio is symmetric; the `design-system.md` examples hold (`--text` on `--bg` in Halloween about 14.7:1, calm `--text` on `--bg` about 13.1:1); bad input is rejected without a crash
    - _Requirements: 16.9, 19.11_

  - [x] 2.3 Token tests (Property 25 removed with the contrast-ratio rules)
    - Contrast-ratio rules were removed by the Visual direction (v2) override. The token test now checks that `tokens.css` defines the v2 palette and that Calm mode defines every Halloween token.
    - Read the real `tokens.css` for both modes
    - **Validates: Requirement 16.9**

- [x] 3. Test support (fakes and generators)
  - [x] 3.1 Create the fakes in `src/test-support/fakes.ts` with tests in `fakes.test.ts`
    - Export `createFakeClock` (`now()` and `advance(ms)`, plus `set(ms)` for non-monotonic readings), `createFakeSpeechSynthesis` (records `speak` and `cancel`, fires `onend` and `onerror` on demand), `createFakeAudioContext` (records scheduled tone starts, driven by the fake clock), `createFakeMatchMedia` (controllable `matches` and change events), and `createFakeStorage` (in-memory map, with a variant that throws on read or write)
    - Unit tests: each fake records and replays as described; none uses a real timer or network
    - _Requirements: 19.6_

  - [x] 3.2 Create generators in `src/test-support/main-screen-arbitraries.ts` with tests in `main-screen-arbitraries.test.ts`
    - Export generators for `SwitchMode`, key strings (mapped keys, unmapped keys, upper and lower case J/K/L), modifier flags, held-switch sets, `pendingPattern` strings (including empty and unmatched), lists of `DecodeResult`, `SavedSettings` and corrupted settings text, and press and release timestamp lists; reuse the generators in `src/core/morse/morse-test-arbitraries.ts` and do not copy them
    - Unit tests: generated values have the expected shapes, and corrupted settings text includes empty, non-JSON, wrong-type, and very long strings
    - _Requirements: 19.1, 19.3_

- [x] 4. Services (`src/services/`)
  - [x] 4.1 Implement `clock.ts` with unit tests in `clock.test.ts`
    - Export `now()` (reads `performance.now()`) and `createMonotonicClock(readRaw)`, which returns a clock whose values never decrease: it keeps the highest value it has returned and returns the larger of the new reading and that value
    - Unit tests: `now()` returns a finite number; a lower raw reading returns the previous higher value; equal and increasing readings pass through
    - _Requirements: 2.1, 2.2, 2.11_

  - [x] 4.2 Write property test for non-decreasing clock values
    - **Property 5: Clock readings sent to the core never decrease**
    - **Validates: Requirements 2.11**

  - [x] 4.3 Implement `settings-store.ts` with unit tests in `settings-store.test.ts`
    - Export `SavedSettings`, `DEFAULT_SETTINGS` (`calmMode: false`, `switchMode: 'one-switch'`), `StorageLike`, `readSettings(storage)`, and `writeSettings(storage, settings)` (returns `false` when saving fails)
    - `readSettings` never throws: missing storage, a throwing `getItem`, invalid JSON, wrong types, and unknown values all give defaults for the broken fields only and keep each valid field; the storage key holds only the settings JSON
    - Unit tests: defaults with no stored value; saved values are read back; invalid JSON gives defaults; one invalid field keeps the other valid field; missing and throwing storage give defaults without an exception; a throwing `setItem` returns `false`; nothing but the settings is written
    - _Requirements: 15.4, 15.6, 15.7, 15.8, 15.11, 15.12, 15.14_

  - [x] 4.4 Write property test for the settings round trip and corrupted input
    - **Property 23: The settings round trip through storage, and corrupted or arbitrary stored values always yield a valid, defaulted result**
    - Check the round trip for valid settings, per-field defaulting for partly valid objects, and no exception with a valid result for arbitrary strings, including the empty string and strings longer than 10,000 characters
    - **Validates: Requirements 15.7, 15.8, 15.9, 15.10**

  - [x] 4.5 Implement `speech-service.ts` with unit tests in `speech-service.test.ts`
    - Export `SpeechService` (`speak(text, onError)`, `cancel()`, `isAvailable()`) and `createSpeechService(synth)`; `speak` always calls `cancel()` first; `isAvailable()` is `false` when `synth` is `undefined`; an utterance error of `canceled` or `interrupted` is reported as `'cancelled'` and any other error as `'error'`; no network call
    - Unit tests with the fake `speechSynthesis`: cancel before speak; the utterance holds the exact text; unavailable synth; error mapping; a second `speak` supersedes the first without an `'error'`
    - _Requirements: 12.1, 12.3, 12.4, 12.7, 12.8, 12.9, 12.10, 12.11_

  - [x] 4.6 Implement `alert-audio-service.ts` with unit tests in `alert-audio-service.test.ts`
    - Export `AudioContextLike`, `AlertAudioService` (`start()`, `stop()`, `isAvailable()`), and `createAlertAudioService(context)`; the tone starts within 500 ms of `start()`, repeats with no end, at most 2 starts per second (one every 600 ms), and stops within 200 ms of `stop()`; `isAvailable()` is `false` without a context
    - Unit tests with the fake audio context and fake clock: first tone within 500 ms; repeat spacing is 600 ms; `stop()` stops further tones; unavailable context reports `false` and does not throw
    - _Requirements: 14.6, 14.7, 14.12, 14.13_

  - [x] 4.7 Write property test for the tone repeat limit
    - **Property 20: The alert tone never repeats more than twice per second, for any duration the alert is shown**
    - Run the service for random durations, including the longest the fake clock allows, and check tone starts in every sliding 1000 ms window
    - **Validates: Requirements 14.7**

  - [x] 4.8 Implement `match-media-service.ts` with unit tests in `match-media-service.test.ts`
    - Export `MediaQueryListLike` and `subscribeReducedMotion(matchMedia, onChange)` that reports the current value, reports later changes, and returns an unsubscribe function; with no `matchMedia` it reports `false` and never throws
    - Unit tests with the fake `matchMedia`: initial value, a change event, unsubscribe stops reports, missing `matchMedia`
    - _Requirements: 6.9, 16.16_

- [x] 5. Checkpoint - core pipeline, tokens, fakes, services
  - Run `npm test`, `npm run lint`, and `npm run build`. Ensure all pass, ask the user if questions arise.

- [x] 6. Pure hook logic (`src/hooks/`)
  - [x] 6.1 Implement `switch-key-mapping.ts` with unit tests in `switch-key-mapping.test.ts`
    - Export `KeyMappingResult`, `mapKeyToSwitch(mode, key, isDown, isRepeat, alreadyHeld, hasBlockingModifier)`, and `flushHeldSwitches(held)`
    - Space maps to `main` in one-switch mode; J, K, L (any letter case) map to `dot`, `dash`, `next` in the modes that have them; Control, Alt, or Meta gives `none`; a key the mode does not map gives `none`; a repeat for an already-held switch gives `none`; a release for a switch that is not held gives `none`; `flushHeldSwitches` returns each held switch once in the order `main`, `dot`, `dash`, `next`
    - Unit tests: every row of the mapping table for all three modes; Shift and Caps Lock case; modifier combinations; repeat; release without press; flush order and empty set
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.15, 1.16, 1.17, 1.18_

  - [x] 6.2 Write property test for key mapping
    - **Property 1: Key mapping is a pure, total function of mode and key state**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.16, 1.17**

  - [x] 6.3 Write property test for flushing held switches
    - **Property 2: Flushing held switches releases each one exactly once, in a fixed order**
    - **Validates: Requirements 1.15, 1.18**

  - [x] 6.4 Implement `live-announcements.ts` with unit tests in `live-announcements.test.ts`
    - Export `AnnouncementEvent` and `announcementText(event)` with plain, short sentences: `"dot"`, `"dash"`, `"press too short, ignored"`, "Letter A" style text for letters, a name for each action (space, undo, confirm spoken or nothing to speak, SOS prompt shown), a text that the pattern is not a letter, the SOS prompt instruction text, "alert on", "alert dismissed", sound-not-available, speech error, and nothing-to-say-again
    - Unit tests: each event kind gives the expected fixed text; every sentence has at most 12 words; no text contains a raw `.` or `-` pattern
    - _Requirements: 5.8, 11.5, 12.5, 12.8, 13.9, 14.13, 16.4, 16.5, 16.6, 16.11_

  - [x] 6.5 Write property test for announced press results
    - **Property 10: The announced press result matches the core's own classification**
    - Drive random 1-switch press sequences through `transition`; for each counted press, check the announcement is `"dot"` or `"dash"` matching the appended character and is produced once; an ignored press gives "press too short, ignored"
    - **Validates: Requirements 5.8, 16.4, 16.5**

- [x] 7. UI test setup
  - [x] 7.1 Ask the user, then install the three approved dev dependencies and configure Vitest for jsdom
    - Before running any install command, ask the user with the `user_input` tool to confirm installing exactly these dev dependencies with npm: `jsdom`, `@testing-library/react`, `@testing-library/dom`. Wait for the answer. If the user declines or changes the list, stop and report. Add no other package; ask again for any other.
    - After approval, run `npm install --save-dev jsdom @testing-library/react @testing-library/dom`
    - Configure Vitest so `.test.tsx` files run in the `jsdom` environment and `.test.ts` files keep running in Node (for example with Vitest `projects` in `vite.config.ts`, importing `defineConfig` from `vitest/config`), with `npm test` (`vitest --run`) still running both; add a small setup file that cleans up React Testing Library after each test; keep `tsconfig.test.json` valid for the new test files and `.tsx` tests
    - Add a smoke test `src/test-support/jsdom-setup.test.tsx` that renders a trivial element with React Testing Library and checks `document` exists, and a `.test.ts` check that the Node environment still has no `document`
    - `npm test`, `npm run lint`, and `npm run build` pass
    - _Requirements: 18.11, 19.1, 19.2_

- [x] 8. Hooks (`src/hooks/`)
  - [x] 8.1 Implement `use-reduced-motion.ts` with tests in `use-reduced-motion.test.tsx`
    - A hook over `subscribeReducedMotion` that returns the current boolean, updates within 1 second of a device setting change without a reload, and unsubscribes on unmount
    - Unit tests with the fake `matchMedia`: initial value, change to on and off, unsubscribe on unmount, no `matchMedia`
    - _Requirements: 6.9, 16.16_

  - [x] 8.2 Implement `use-live-announcer.ts` and `src/components/LiveRegion.tsx` with tests
    - `useLiveAnnouncer()` returns `{ message, announce }` with a first-in first-out queue that drops nothing and still reads two identical messages in a row; `LiveRegion` renders one visually hidden `div` with `role="status"` and `aria-live="polite"`
    - Unit tests (`use-live-announcer.test.tsx`, `LiveRegion.test.tsx`): attributes; order is kept; no queued item is dropped; identical consecutive messages are both announced; the region is hidden visually but not from screen readers
    - _Requirements: 16.4, 16.6, 16.7_

  - [x] 8.3 Implement `use-frame-loop.ts` with unit tests in `use-frame-loop.test.tsx`
    - Export `shouldRequestFrame(pendingPattern, heldCount)` (`true` only when the pattern is not empty or the count is above 0) and `useFrameLoop(active, onFrame, clock)`; the hook requests an animation frame only while `active`, sends the clock value read in that frame, cancels the pending frame when `active` becomes false and on unmount, and has no frame request pending while idle
    - Unit tests with a fake `requestAnimationFrame` and fake clock: one `onFrame` per frame while active; no request while idle; cancel on `active: false`; cancel on unmount
    - _Requirements: 2.3, 2.4, 2.7_

  - [x] 8.4 Write property test for frame requests
    - **Property 3: Frame requests track pending-or-held state exactly**
    - **Validates: Requirements 2.3, 2.4**

  - [x] 8.5 Implement `use-switch-controller.ts` with unit tests in `use-switch-controller.test.tsx`
    - Export `useSwitchController(mode, clock)` that owns the core `InputState`, registers one `keydown`, `keyup`, `blur`, and `visibilitychange` listener set on `window`, uses `mapKeyToSwitch` and `flushHeldSwitches`, calls `preventDefault` exactly when a key maps to a switch (including repeats) and never for Control, Alt, Meta combinations or unmapped keys, reads the clock inside the same handler, and never sends decreasing `atMs` (use `createMonotonicClock`)
    - Send every event to `applyInputEvent` synchronously with no timer or debounce, and pass each `PipelineResult` to a caller-supplied callback; drive `time-passed` from `useFrameLoop`; send one `mode-change` when the mode changes (and none when it is unchanged) after releasing every held switch; return `pressButtonHandlers(switchId)` that use pointer capture and treat `pointerup`, `pointercancel`, and `lostpointercapture` as a release; remove every listener and cancel the frame request on unmount
    - Unit tests: Space down and up gives one press-start and one press-end; J, K, L in two- and three-switch modes; repeats ignored; Control+Space passes through; blur and visibility flush send one release per held switch; pointer leaving the button keeps the press; `pointercancel` releases; release before the next frame is still sent with its own time; mode change order; unmount cleanup; a lower clock reading is sent as the previous higher value
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.15, 1.16, 1.17, 1.18, 2.1, 2.2, 2.7, 2.8, 2.9, 2.10, 2.11, 8.3, 8.6_

  - [x] 8.6 Write property test for unmapped keys
    - **Property 24: Unmapped keys never change application state**
    - Dispatch random unmapped keys (and keys with a blocking modifier) in every mode; check `InputState`, `EditingState`, and the live region text are unchanged and `preventDefault` was not called
    - **Validates: Requirements 16.15**

  - [x] 8.7 Write property test that the visual layer never changes classification
    - **Property 12: Visual layer and motion preference never change input classification**
    - Replay random event sequences through the controller with the `HoldIcon` mounted, unmounted, failed (throwing), and loading, with and without reduced motion; the sequences of `finishedPattern` values are identical
    - **Validates: Requirements 8.4, 8.5, 8.6**

  - [x] 8.8 Implement `use-settings.ts` with unit tests in `use-settings.test.tsx`
    - Read `readSettings` once before the first render (`useState` initializer), expose `calmMode`, `switchMode`, `setCalmMode`, `setSwitchMode`, and `saveFailed`; every change calls `writeSettings` with the complete settings in the same update; when saving fails the new value stays active for the session and `saveFailed` is `true` until dismissed or a later save succeeds
    - Unit tests with the fake storage: saved values apply on the first render; defaults with no stored value; every change writes the complete settings; failed save keeps the new value and sets `saveFailed`; a later successful save clears it; dismiss clears it
    - _Requirements: 15.2, 15.3, 15.4, 15.5, 15.12, 15.14_

- [x] 9. Checkpoint - hooks
  - Run `npm test`, `npm run lint`, and `npm run build`. Ensure all pass, ask the user if questions arise.

- [x] 10. Hold icon (`src/components/`)
  - [x] 10.1 Implement `hold-icon-math.ts` with unit tests in `hold-icon-math.test.ts`
    - Export `ringFraction(holdProgress)` and `angelPieceOffset(holdProgress)` (both `clamp(p, 0, 1)`, with non-finite input giving 0) and `angelPieceOpacity(holdProgress, { held, halloween, reducedMotion })` (1 only while held, Halloween, motion allowed, and progress below 1; otherwise 0)
    - Unit tests: offset is 0 at 0, 0.5 at 0.5, 1 at 1; values below 0 and above 1 clamp; `NaN` gives 0; opacity is 0 at progress 1, under reduced motion, in Calm mode, and when not held
    - _Requirements: 4.1, 4.4, 4.5, 4.11, 4.12_

  - [x] 10.2 Write property test for ring, Angel_Piece position, and opacity
    - **Property 8: Ring fraction and Angel_Piece position are clamped and monotonic in Hold_Progress, and the Angel_Piece opacity follows its rule**
    - **Validates: Requirements 4.1, 4.4, 4.5, 4.6, 4.11, 4.12**

  - [x] 10.3 Implement `hold-icon-cycle-limiter.ts` with unit tests in `hold-icon-cycle-limiter.test.ts`
    - A pure reducer that records press and release timestamps and answers whether lighting now would exceed 3 dark-to-lit changes in the trailing 1000 ms; when it would, it merges the change instead of adding a fourth visible cycle; it also tracks the 500 ms Ghost_Glow window counted from release
    - Unit tests: three cycles in a second are allowed and the fourth is merged; the window slides; the Ghost_Glow ends 500 ms after release and a new press ends it at once
    - _Requirements: 3.4, 5.4, 5.5, 5.6, 7.3_

  - [x] 10.4 Write property test for the cycle limit
    - **Property 9: Lit-state visual cycles never exceed 3 per 1000 ms window**
    - **Validates: Requirements 3.4, 7.3**

  - [x] 10.5 Implement `ProgressRing.tsx` with unit tests in `ProgressRing.test.tsx`
    - An SVG ring on an always-drawn track (opacity above 0 and at most half of the ring's), filled clockwise from the top by setting `stroke-dashoffset` from `ringFraction` on every render with no CSS transition on that property, colored with `var(--glow)` in Halloween mode and `var(--accent)` in Calm mode, `aria-hidden="true"`
    - Unit tests: fraction 0, 0.5, and 1 give the matching offset; track is present at 0; color token per mode; no transition on `stroke-dashoffset`; `aria-hidden`
    - _Requirements: 4.1, 4.2, 4.3, 4.8, 6.1, 6.5, 6.7, 7.1_

  - [x] 10.6 Implement `HoldIcon.tsx` (with the Angel_Piece) and `HoldIcon.css` with unit tests in `HoldIcon.test.tsx`
    - Render read-only props (`holdProgress`, `isDash`, `heldCount`, `mode`, `calmMode`, `reducedMotion`) with the pumpkin (`pumpkin-body.png` and `pumpkin-face-lit.svg` as two `<image>` layers of equal size), the ghost (`ghost-body.png` and `ghost-face.svg`), the Lit_Face glow layer and Ghost_Glow as separate layers whose `opacity` changes (a CSS `drop-shadow` on the layer, never an animated `filter`), and calm marks (`calm-dot.svg`, `calm-dash.svg` colored through CSS tokens)
    - Show the ghost if and only if `isDash` is true; fade durations are 250 ms (pumpkin to ghost, Angel_Piece fade-out, Angel_Piece return) and 100 to 300 ms for the lit face, and 0 ms with reduced motion; keep the Ghost_Glow 500 ms after a dash release; a new press stops any release animation and starts at progress 0; pumpkin stays after an early release; use the cycle limiter; draw each PNG at most half its pixel width; one offset constant for layer alignment
    - Angel_Piece: define one `ANGEL_PIECE_PATH` constant naming `src/assets/icons/pumpkin-halo-wings-top.svg`; draw it on a canvas the same width and height as `pumpkin-body.png`, moved with one `transform: translateY(offset * travelPx)` and faded with `opacity`; `aria-hidden="true"`; none in Calm mode, with reduced motion, or in two- and three-switch modes; until the file exists or when it fails to load, draw one simple placeholder shape directly under the comment `// PLACEHOLDER(design): replace with pumpkin-halo-wings-top.svg`, so swapping in the file changes only the `ANGEL_PIECE_PATH` line. Never edit any file in `src/assets/`.
    - Expose `data-testid="hold-icon"` with `data-progress`, `data-angel-offset`, and `data-angel-opacity`; `onError` for any image shows a placeholder in place of that image only, with a text label for a body or face layer; an error boundary shows a plain fallback for the whole icon within 100 ms of a thrown error while input keeps working; two- and three-switch modes show no ring, and a held `dot` shows the lit pumpkin and a held `dash` shows the ghost with Ghost_Glow
    - Unit tests: layers have equal size; PNG width limit; lit face opacity 1 while held and 0 otherwise; 0 ms fades with reduced motion and in Calm mode; pumpkin-to-ghost swap at progress 1; early release keeps the pumpkin and never shows the ghost; Ghost_Glow lasts 500 ms; new press interrupts; Angel_Piece offset 0, 0.5, 1 at progress 0, 0.5, 1 and opacity 1 below 1; no Angel_Piece in Calm mode, with reduced motion, and in two- and three-switch modes; `PLACEHOLDER(design):` text appears in the Angel_Piece source file; one `ANGEL_PIECE_PATH` constant; image failure placeholders; error boundary fallback; `aria-hidden` on ring and Angel_Piece; the asset files are untouched
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 4.4, 4.5, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.9, 5.10, 6.2, 6.3, 6.4, 6.6, 6.7, 7.1, 7.2, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 8.1, 8.2, 19.9_

  - [x] 10.7 Write property test that the icon draws what `computeHoldProgress` returns
    - **Property 7: The Hold_Icon's drawn progress always equals `computeHoldProgress`'s result**
    - For at least 100 generated press-start times, current times, and dash limits, render `HoldIcon` with the result and check `data-progress` and the ghost-or-pumpkin choice equal `computeHoldProgress` for the same inputs
    - **Validates: Requirements 3.1, 3.2, 5.7, 5.10, 19.7**

- [x] 11. Telegraph tape (`src/components/`)
  - [x] 11.1 Implement `telegraph-tape-model.ts` with unit tests in `telegraph-tape-model.test.ts`
    - Export `TapeGroup`, `TapeModel`, `buildTapeModel(finishedResults, pendingPattern)`, and `accessibleTapeText(finishedResults)`; the symbols of each group come from the result's own pattern (characters through `encodeCharacter`, actions through the special code table, invalid results through their pattern); `accessibleTapeText` lists letters and action names in order and uses the fixed phrase "unknown pattern entered" for each invalid pattern and never contains a raw `.` or `-`
    - Unit tests: empty input; one group; several groups keep order; pending symbols after the last group; invalid group is flagged; an undo-reduced list builds the same model as a fresh list; accessible text for letters, actions, and invalid results
    - _Requirements: 9.1, 9.2, 9.5, 9.9, 9.10, 9.11_

  - [x] 11.2 Write property test for the tape model
    - **Property 13: The telegraph tape model has exactly one divider between groups and never loses a finished group except through undo**
    - **Validates: Requirements 9.1, 9.2, 9.5, 9.6, 9.11**

  - [x] 11.3 Write property test for the tape's accessible text
    - **Property 14: The tape's accessible text names every decoded letter and action, and flags every invalid pattern, without exposing symbol glyphs**
    - **Validates: Requirements 9.9**

  - [x] 11.4 Implement `TelegraphTape.tsx` with unit tests in `TelegraphTape.test.tsx`
    - Render the model on a solid `--panel` area: small pumpkins and ghosts at least 24 by 24 CSS pixels in Halloween mode and `·` and `−` in Calm mode, exactly one divider between groups and none before the first or after the last, pending symbols after the last divider, invalid groups marked with a visible text label and a distinct shape (not color alone), symbols `aria-hidden="true"` with a visually hidden element holding `accessibleTapeText`, an empty strip with a visible hint that doubles as the screen reader text, keyboard-scrollable overflow, no pattern removed by time or length, the newest symbol scrolled into view within 100 ms (jump, not animated, with reduced motion), and an update within 100 ms after undo with no leftover divider
    - Unit tests: all of the above, with the fake `matchMedia` for reduced motion
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11_

- [x] 12. Morse chart (`src/components/`)
  - [x] 12.1 Implement `morse-chart-labels.ts` with unit tests in `morse-chart-labels.test.ts`
    - Export `codeInWords(pattern)` (`. -` becomes "dot dash", one word per symbol, separated by single spaces) and `entryAccessibleLabel(entry)` (entry name, a comma, then the code in words, for example "A, dot dash"; actions named exactly "Space", "Confirm", "Undo", "SOS")
    - Unit tests: the example labels, all four action names, an empty pattern, every one of the 43 entries gives a non-empty unique label
    - _Requirements: 10.3, 10.9_

  - [x] 12.2 Write property test for chart labels
    - **Property 16: Every chart entry's accessible label names the entry and spells its code in words**
    - **Validates: Requirements 10.9**

  - [x] 12.3 Implement `MorseChart.tsx` with unit tests in `MorseChart.test.tsx`
    - Render all 43 entries from `matchingCharacters('')` as list items, each with its name, its pattern drawn as pumpkins and ghosts (plain dot and dash marks in Calm mode, or where the icon face renders narrower than 16 px), a small dot or dash mark under each symbol, and the accessible label from `entryAccessibleLabel`; mark highlighted entries with `data-highlighted` and a border that does not depend on color or opacity; highlight exactly `matchingCharacters(pendingPattern)` within 100 ms; all entries highlighted while the pending pattern is empty; none highlighted (and the pending pattern untouched) when nothing matches; no animation with reduced motion and never more than 3 flashes per second; scrolls inside its own panel only when the screen is under 1280 by 720
    - Unit tests: 43 entries; names and marks; border cue present on highlighted entries and absent on faded ones; Calm mode marks only; all four action names; grayscale-safe cue; contrast tokens used; reduced motion has no transition
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 10.13, 10.14_

  - [x] 12.4 Write property test for the highlighted set
    - **Property 15: The Morse chart's highlighted set always equals `matchingCharacters(pendingPattern)`**
    - Include the empty pattern and patterns that match nothing; also check the highlighted set never grows when one symbol is added to the pattern
    - **Validates: Requirements 10.5, 10.6, 10.12, 10.13**

- [x] 13. Press buttons and input area
  - [x] 13.1 Implement `src/components/PressButton.tsx` and `src/features/input/InputArea.tsx` with unit tests
    - `PressButton` is a real `button` of at least 96 by 96 CSS pixels with the accessible names "Switch, or Space key", "Dot switch, or J key", "Dash switch, or K key", and "Next switch, or L key", wired to `pressButtonHandlers`; Space never activates it (Enter and click do)
    - `InputArea` shows one `main` button in one-switch mode, `dot` and `dash` in two-switch mode, and `dot`, `dash`, `next` in three-switch mode, together with `HoldIcon` inside its error boundary, `TelegraphTape`, and `MorseChart`, in the tab order of the visual layout
    - Unit tests (`PressButton.test.tsx`, `InputArea.test.tsx`): button count and names per mode; minimum size class; pointer down and up call the handlers; Space does not click the button; Enter does
    - _Requirements: 1.9, 1.11, 1.12, 1.13, 1.14, 15.13, 16.1, 16.3, 16.10_

- [x] 14. Message area
  - [x] 14.1 Implement `src/features/compose/MessageArea.tsx` with unit tests in `MessageArea.test.tsx`
    - A region named "Message" showing `EditingState.text` at 32 CSS pixels or larger on a solid `--panel` area; a hint of at most 8 words while the message is empty that disappears when it has a character; long text wraps and keeps the last character visible with nothing truncated; it changes no word and shows no error for undo on an empty message
    - Unit tests: region name; font size token; hint shown and hidden; wrapping and no truncation (no `text-overflow`, no `overflow: hidden` on the text); undo on empty message leaves it empty without an error
    - _Requirements: 11.1, 11.6, 11.7, 11.8, 11.10, 11.11_

- [x] 15. Speech and say it again
  - [x] 15.1 Implement `src/features/compose/speech-actions.ts` and `SayItAgainButton.tsx` with unit tests
    - `speech-actions.ts` (pure): `resolveSpeakRequest(message, lastSpokenMessage, trigger)` returns what to speak and the next `{ message, lastSpokenMessage }`: confirm with a non-empty message speaks it, sets it as the last spoken message and clears the message; confirm with an empty message, or the Say_It_Again button, speaks the last spoken message and changes neither value; with nothing to say again it speaks nothing and reports it
    - `SayItAgainButton` is a button that stays in the tab order and stays enabled at all times; handle unavailable speech (show "Speech is not available on this device" until the next successful speech, leave message and last spoken message unchanged), an error after speech started (announce it, keep the last spoken message, restore the spoken text only if the message is empty), and a cancelled utterance (no error), using the speech service and the live announcer
    - Unit tests (`speech-actions.test.ts`, `SayItAgainButton.test.tsx`): each branch above with the fake `speechSynthesis`; speech starts within 200 ms of the trigger on the fake clock; nothing is spoken that the user did not confirm; no network call
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.11_

  - [x] 15.2 Write property test for speaking and repeating
    - **Property 17: Confirming a non-empty message clears it and records it as last spoken; confirming an empty message replays the last spoken message unchanged**
    - **Validates: Requirements 12.2, 12.3, 12.4**

- [x] 16. SOS prompt and lantern alert (`src/features/sos/`)
  - [x] 16.1 Implement `sos-state.ts` and `SosPrompt.tsx` with unit tests
    - `sos-state.ts` (pure reducer over `uiMode: 'normal' | 'sos-prompt' | 'lantern-alert'`): the SOS code opens the prompt; while open, a counted dot press that ends confirms and opens the alert; a counted dash press starts the undo code and keeps the prompt open; the undo code closes it with nothing added to the message; any other decode result leaves the message unchanged and the prompt open; no time limit; while the alert is shown, only the "Dismiss SOS alert" button or the undo code dismisses it, other input never changes the message, and no second alert starts
    - `SosPrompt.tsx`: role `alertdialog` named "Send SOS alert?", text "Send SOS alert?" at 32 CSS pixels or larger, the line "Short press: send. Undo code: cancel.", a "Send alert" button and a "Cancel" button reachable with Tab and activated with Enter or a pointer, focus moved to "Cancel" on open, visible in both modes with token-based contrast, and a live announcement on open; on confirm or cancel a `mode-change` for the current mode clears pattern and held switches and focus returns to the Press_Button within 100 ms
    - Unit tests (`sos-state.test.ts`, `SosPrompt.test.tsx`): every transition above; role, name, text, buttons, focus, Enter and click activation; Space does not activate; the prompt never closes on its own
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 13.11, 13.12, 14.14, 14.17, 16.17_

  - [x] 16.2 Write property test for the SOS prompt
    - **Property 18: While the SOS prompt is open, only a confirming dot or the undo action changes prompt or message state**
    - **Validates: Requirements 13.2, 13.3, 13.4, 13.5**

  - [x] 16.3 Implement `LanternAlert.tsx` and `LanternAlert.css` with unit tests in `LanternAlert.test.tsx`
    - Role `alert`, full viewport within 100 ms, "SOS alert is on" at 48 CSS pixels or larger, "Show this screen to a caregiver. This alert is only on this device." at 24 CSS pixels or larger, no text saying or implying anyone was notified, `--glow` as the main color in Halloween mode and calm tokens only with no glow in Calm mode, glow `opacity` fading smoothly with a period of at least 2 seconds (steady with reduced motion or Calm mode), a "Dismiss SOS alert" button that takes focus on open with a visible outline, the Alert_Tone started within 500 ms and stopped within 200 ms of dismissal, a sound-not-available announcement when audio is missing, no network call, and no time limit
    - On dismissal remove the alert, keep the message from before it opened, accept new presses, and return focus to the Press_Button
    - Unit tests with the fake audio context and fake clock: texts and sizes; role; focus; dismiss by button; tone start and stop times; audio unavailable still shows everything and announces it; run for the longest time the fake clock allows and check tone starts per second (Requirement 19.12); no `fetch` call
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.9, 14.10, 14.11, 14.12, 14.13, 14.15, 14.16, 14.18, 19.12_

  - [x] 16.4 Write property test for the alert's input rules
    - **Property 19: While the Lantern_Alert is shown, only the dismiss action (button or undo) changes its state, and the message never changes**
    - **Validates: Requirements 14.14, 14.17**

  - [x] 16.5 Write property test for the alert glow
    - **Property 21: The lantern glow cycles smoothly with a period of at least 2 seconds and never flashes more than 3 times per second, and is perfectly steady under reduced motion or calm mode**
    - **Validates: Requirements 14.8, 14.9**

- [x] 17. Settings panel
  - [x] 17.1 Implement `src/features/settings/SettingsPanel.tsx` with unit tests in `SettingsPanel.test.tsx`
    - A Calm mode toggle button with `aria-pressed` and the accessible name "Calm mode", and a group of three radio options (1-switch, 2-switch, 3-switch) with exactly one selected; controls activate with Enter or a pointer click and not with Space; show a dismissable message, readable by a screen reader, while `saveFailed` is true
    - Unit tests: names and `aria-pressed` values; exactly one mode selected; Space does not activate; Enter and click do; the save-failed message appears, is announced, and can be dismissed
    - _Requirements: 15.1, 15.13, 15.14, 16.3_

- [x] 18. Checkpoint - components and features
  - Run `npm test`, `npm run lint`, and `npm run build`. Ensure all pass, ask the user if questions arise.

- [x] 19. Main screen composition (`src/App.tsx`)
  - [x] 19.1 Compose `App.tsx` with `src/styles/global.css` and unit tests in `App.test.tsx`
    - Replace the starter `App.tsx` with the Main_Screen: own `editingState`, `lastSpokenMessage`, and `uiMode`; use `useSettings`, `useReducedMotion`, `useLiveAnnouncer`, and `useSwitchController`; pass each `PipelineResult` through `applyInputEvent` and update state; keep the previous `editingState` while the SOS prompt or alert is open; route confirm and speech through `speech-actions`; route SOS through `sos-state`; start and stop the Alert_Tone; send exactly one `mode-change` when a different Switch_Mode is chosen and none when the same mode is chosen; announce letters, press results, and actions through `announcementText`
    - Apply Halloween or Calm mode on the root element from the saved settings on the first render; show `halloween-background.png` with empty `alt` text covering the viewport in Halloween mode and no scene in Calm mode; put all text and controls on solid `--panel` areas; set `lang="en"`; use real headings and landmarks; tab order matches the visual order; focus outlines of at least 2 px and 3:1 contrast; body text at least 20 px; every clickable item at least 24 by 24 CSS pixels; import `tokens.css` and `global.css` from `main.tsx`
    - Unit tests (`App.test.tsx`): first render uses the saved settings; defaults are Halloween and one-switch; typing a letter appends it; invalid pattern leaves the text unchanged and announces it; space and undo; confirm speaks and clears; confirm on an empty message repeats; SOS prompt and alert flow; settings change applies within 100 ms without losing message or tape; every control has a unique non-empty accessible name; no network call
    - _Requirements: 1.11, 1.12, 1.13, 2.5, 2.6, 2.8, 6.8, 6.9, 6.10, 6.11, 7.5, 11.2, 11.3, 11.4, 11.5, 12.1, 12.2, 12.3, 13.1, 13.11, 14.1, 14.14, 14.18, 15.2, 15.3, 15.5, 15.12, 16.1, 16.2, 16.3, 16.10, 16.11, 16.12, 16.13, 16.14, 16.15, 16.17_

  - [x] 19.2 Write property test for appearance toggles
    - **Property 11: Changing reduced-motion or calm-mode preference never changes non-visual state**
    - Render `App` with generated message and pending states, toggle reduced motion and Calm mode, and check the `InputState`, `EditingState.text`, and the tape's finished and pending symbols are unchanged
    - **Validates: Requirements 6.9, 6.11, 15.2**

  - [x] 19.3 Write property test for mode changes
    - **Property 22: Toggling Calm_Mode or choosing a Switch_Mode sends at most the minimum required core events and preserves unrelated state**
    - For every pair of current and chosen modes, count the core `mode-change` events (one if different, none if the same) and check the message and finished tape groups are unchanged
    - **Validates: Requirements 15.2, 15.3**

- [x] 20. Remove the Vite starter content
  - [x] 20.1 Delete the starter files and write the starter-removal tests in `src/starter-content.test.ts`
    - Delete `src/assets/hero.png`, `src/assets/react.svg`, and `src/assets/vite.svg`; delete `src/App.css` and `src/index.css` or replace them with Ghost Key styles only (and import whichever remain); set the `index.html` title to exactly "Ghost Key" and remove any reference to `vite.svg` or `react.svg`; keep every file in `src/assets/icons/` and `src/assets/scenes/` with the same names and contents; remove any file used only by the starter content
    - Tests: the three asset files do not exist; no file in `src/` or `index.html` references them; the files in `src/assets/icons/` and `src/assets/scenes/` still exist; `App.tsx`, `App.css`, and `index.css` contain none of "Get started", "Edit src/App.tsx and save to test HMR", "count is", or "Click on the Vite and React logos to learn more"; the rendered `App` shows none of them and has no click counter; `index.html` has the exact title "Ghost Key"
    - `npm run build`, `npm run lint`, and `npm test` pass
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 19.10_

- [x] 21. Keyboard-only and one-switch-only flows
  - [x] 21.1 Write the keyboard-only flow tests in `src/App.keyboard-only.test.tsx`
    - Dispatch only `keydown` and `keyup` events (no pointer events) and prove each action completes: type a letter, undo, space, confirm and speak, SOS confirm, SOS cancel, Lantern_Alert dismiss, Say_It_Again button, and a settings change; use the fake clock, fake `speechSynthesis`, fake audio context, fake `matchMedia`, and fake storage
    - _Requirements: 19.4, 16.1, 13.7, 14.10, 12.4, 15.13_

  - [x] 21.2 Write the one-switch-only flow tests in `src/App.one-switch.test.tsx`
    - Dispatch only the key events of the single `main` switch (Space) and prove each action completes: type a letter, undo, space, confirm, and SOS confirm; note in the test file the known limit that settings and the Say_It_Again button need a keyboard or pointer, as set in the requirements Introduction
    - _Requirements: 19.5, 13.2, 14.17_

- [x] 22. Static checks
  - [x] 22.1 Write the hold animation CSS check in `src/components/hold-animation-css.test.ts`
    - Read the hold animation CSS and component style strings; check every `transition` and `animation` lists only `transform` and `opacity`; the Progress_Ring has no transition on `stroke-dashoffset`; no animated `filter`; no animation duration above 0 ms under `prefers-reduced-motion` and in Calm mode
    - _Requirements: 6.5, 6.8, 7.1, 7.2, 16.16, 19.8_

  - [x] 22.2 Write the color-source check in `src/styles/token-usage.test.ts`
    - Scan every `.css` and `.tsx` file except `tokens.css` for hex values, `rgb()`, `rgba()`, `hsl()`, `hsla()`, and named color keywords outside comments and strings that are not colors; include self-checks that the scanner flags a bad sample and ignores comments
    - _Requirements: 16.8, 18.4, 18.7_

  - [x] 22.3 Write the code-organization check in `src/code-organization.test.ts`
    - Scan `src/` for the `any` type (outside comments); check every module uses named exports except files a tool requires to default-export (such as `vite.config.ts` and `eslint.config.js`, listed explicitly); component files are PascalCase and all other TypeScript files are kebab-case; no `src/core/` file imports React or uses `window`, `document`, `navigator`, `localStorage`, or `matchMedia`; no committed file under `src/` contains an API key pattern; include self-checks for the scanners
    - _Requirements: 18.1, 18.2, 18.3, 18.5, 18.6, 18.8, 18.12_

- [x] 23. Final checkpoint - tests, lint, build
  - Run `npm test`, `npm run lint`, and `npm run build`. Ensure all pass with zero failing and zero skipped tests, ask the user if questions arise.

- [x] 24. Master branch: hybrid of main and dev
  - [x] 24.1 Live 1-switch hold
    - Add `useHoldFrames` to `InputArea`: one redraw per animation frame while the `main` switch is held, reading the Clock only, stopped with a flag
    - Tests: progress grows between frames while held; the icon turns into the ghost at the dash limit while still held; no frame is requested after release
    - _Requirements: 3.1_
  - [x] 24.2 Hold icon size and ghost glow
    - `ICON_RENDER_PX` 192; art centered in the 260 px stage at `--hold-icon-size`; ghost glow from `--ghost-glow` and `--ghost-glow-soft`; the ring hides its fill while empty and draws a full ring solid, so no sliver or seam shows at the top
    - _Requirements: 3.8, 7.2_
  - [x] 24.3 Keys F, J, Space and the End letter switch
    - `SWITCH_KEYS` and `SWITCH_KEY_LABELS` in `switch-key-mapping.ts`; Press_Button names and pills; pointer presses only work their own switch; tests and key arbitraries updated (K and L are now unmapped)
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.13, 1.14, 1.20_
  - [x] 24.4 Hints without middle dots
    - "Tap for a dot. Hold for a dash." in 1-switch; "F for dot, J for dash, Space ends the letter" in 2- and 3-switch, emoji in Halloween_Mode only
    - _Requirements: 1.19_
  - [x] 24.5 Morse chart legend
    - _Requirements: 10.15_
  - [x] 24.6 Mode button that flips between "Calm mode" and "Kiroween mode"
    - The Kiroween mode button shows Person 3's painted pumpkin; the Calm mode button shows the moon
    - _Requirements: 15.1, 15.2_
  - [x] 24.7 Ghost tab icon
    - _Requirements: 17.7_
  - [x] 24.8 Painted ghost brand mark
    - `Brand` shows `ghost-body.png` with `ghost-face.svg` on top in a 40 px badge, as on the dev branch; tests in `Brand.test.tsx`
    - _Requirements: 17.8_

- [x] 25. Halo and wings frames
  - [x] 25.1 Frame math
    - Replace `angelPieceOffset` with `angelFrame(holdProgress, frameCount)` in `hold-icon-math.ts`: the hold split into equal parts, one per frame, clamped, non-finite progress gives frame 0, and a frame count that is not a whole number of at least 1 counts as 1
    - Unit tests at the frame edges (0, 0.24, 0.25, 0.5, 0.75, 0.99, 1); Property 8 now checks that the frame is a whole number in range, equals `min(n - 1, floor(clamp(p) * n))`, and never goes down as progress grows
    - _Requirements: 4.4, 4.6, 4.7_
  - [x] 25.2 Draw the halo and wings files as frames
    - `HoldIcon.tsx`: import the seven files; one `ANGEL_FRAMES` table with `HALO_ART` and `WING_ART`; every file stays in the page on the 256 px canvas, halo first and wings on top, and only the current frame's two files are at opacity 1; `data-angel-frame` replaces `data-angel-offset`; frame 3 while the ghost shows; one placeholder ellipse if any of the files fails to load; replaces the sliding piece from tasks 10.1 and 10.6
    - `HoldIcon.css`: the Angel_Piece appears at once (`hold-icon__angel--shown`, no transition), fades out over `--hold-fade-ms`, and frames swap with no transition
    - Tests: the right halo and wings files at each frame; frame 3 and a fade-out at the dash limit and while the ghost shows after a release; frame 0 and a fade-out after an early release; a new press shows frame 0 at once; seven files on the canvas with no transform; placeholder when a halo or wings file fails; the CSS rules; the seven files are kept in `src/assets/icons/`
    - _Requirements: 3.1, 4.4, 4.5, 4.10, 5.2, 5.3, 5.6, 7.1, 7.6, 7.7, 7.8, 7.9, 7.10, 7.12_
  - [x] 25.3 Slower, smoother hold
    - Default Dash_Limit 800 ms (was 400 ms) in `timing-settings.ts`, so the hold animation and the ring take 0.8 s and a slow tap still counts as a dot; tests that used the old default now use `DEFAULT_TIMING_SETTINGS` or a user calibrated at 400 ms
    - `angelFrameBlend` in `hold-icon-math.ts`, and `HoldIcon` fades each frame into the next around each change (`ANGEL_FADE_WIDTH` 0.5), with the halo and wings opacities each adding up to 1
    - Tests: the blend at fixed points and as a property (next frame only, forward only); half-way opacities at each change; opacities add up to 1 at every progress
    - _Requirements: 4.4, 4.6; switch-input 1.1, 1.3_

## Notes

- No task in this plan is optional. Property tests and unit tests are required, and each source file's tests live in the same parent task as the file (Requirements 19.1, 19.13).
- The first task that needs UI tests is 7.1. It asks the user before installing `jsdom`, `@testing-library/react`, and `@testing-library/dom`. No other package is added without asking.
- Tasks 1 to 6 contain only `.test.ts` files that run in Node. Tasks 8 onward use `.test.tsx` files that run in jsdom.
- Tests of the pure helpers added by this plan (`speech-actions.ts`, `sos-state.ts`, `createMonotonicClock`) keep the logic out of React components, as `structure.md` requires, and make Properties 5, 17, 18, and 19 testable without a screen.
- The flow tests use the file names `App.keyboard-only.test.tsx` and `App.one-switch.test.tsx`. They sit next to `App.tsx` and extend its name, because both exercise the whole screen.
- Property coverage (each property has exactly one required test task):

| Property | Task | Property | Task |
|---|---|---|---|
| 1 | 6.2 | 14 | 11.3 |
| 2 | 6.3 | 15 | 12.4 |
| 3 | 8.4 | 16 | 12.2 |
| 4 | 1.2 | 17 | 15.2 |
| 5 | 4.2 | 18 | 16.2 |
| 6 | 1.3 | 19 | 16.4 |
| 7 | 10.7 | 20 | 4.7 |
| 8 | 10.2 | 21 | 16.5 |
| 9 | 10.4 | 22 | 19.3 |
| 10 | 6.5 | 23 | 4.4 |
| 11 | 19.2 | 24 | 8.6 |
| 12 | 8.7 | 25 | 2.3 |
| 13 | 11.2 | | |

- Each property test uses the tag format `// Feature: main-screen, Property N: <title>` followed by `// Validates: Requirement X.Y`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "3.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "3.2", "4.1", "4.3", "4.5", "4.6", "4.8", "6.1", "6.4"] },
    { "id": 2, "tasks": ["1.3", "2.3", "4.2", "4.4", "4.7", "6.2", "6.5", "7.1"] },
    { "id": 3, "tasks": ["6.3", "8.1", "8.2", "8.3", "8.8", "10.1", "10.3", "11.1", "12.1"] },
    { "id": 4, "tasks": ["8.4", "8.5", "10.2", "10.4", "10.5", "11.2", "12.2"] },
    { "id": 5, "tasks": ["8.6", "10.6", "11.3", "12.3"] },
    { "id": 6, "tasks": ["8.7", "10.7", "11.4", "12.4"] },
    { "id": 7, "tasks": ["13.1", "14.1", "15.1", "16.1", "16.3", "17.1"] },
    { "id": 8, "tasks": ["15.2", "16.2", "16.4"] },
    { "id": 9, "tasks": ["16.5", "19.1"] },
    { "id": 10, "tasks": ["19.2", "20.1"] },
    { "id": 11, "tasks": ["19.3", "21.1", "21.2", "22.1", "22.2", "22.3"] }
  ]
}
```
