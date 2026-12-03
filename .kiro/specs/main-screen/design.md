# Design Document: main-screen

## Overview

The main screen is the first browser UI for Ghost Key. It wires the pure, already-tested Morse core (`src/core/morse/`) to the browser: keyboard and pointer switches, a clock-driven animation frame loop, a hold icon (pumpkin, progress ring, angel piece, ghost), a telegraph tape, the always-visible Morse chart, a message area, speech, an SOS prompt with a lantern alert, and persisted settings. It also deletes the Vite starter demo.

The one core addition is the new pure file `src/core/morse/input-pipeline.ts` (with `input-pipeline.test.ts` next to it). Adding it also adds one export line to the existing barrel `src/core/morse/index.ts`. Nothing else in `src/core/morse/` changes. Every other new file either:

- turns a browser event into a core `InputEvent` and calls `transition`, `decodePattern`, `applyDecodeResult` (the **Core_Pipeline**), or
- reads a core value (`InputState`, `EditingState`, `HoldProgressResult`, `MatchEntry[]`) and renders it, or
- talks to a browser API (`speechSynthesis`, `AudioContext`, `localStorage`, `matchMedia`, the clock) behind a small service module.

This keeps `src/core/` free of browser code (`structure.md`, `tech.md`, Requirement 18) and keeps every acceptance criterion in `requirements.md` traceable to one file.

### Decisions already made (from requirements.md)

The eight decisions in the requirements' Introduction (SOS confirm vs. undo, one-switch access to speak-again/settings, Space reserved for the switch, glow via `drop-shadow` not filter, per-frame `stroke-dashoffset`, fixed durations, spoken-message clearing, and the approved test-only dev dependencies `jsdom`, `@testing-library/react`, `@testing-library/dom`) are treated as fixed design constraints below and are not re-litigated.

### Research notes

The design reuses the existing core API (`src/core/morse/index.ts`) exactly as exported, the color tokens and icon layering rules already specified in `design-system.md`, and the behavior rules in `accessibility.md`. The look follows "Visual direction (v2)" in `design-system.md`: dark glass surfaces over the painted scene, pill controls, a pointer-following spotlight, a custom cursor, and Space Grotesk and Inter fonts. The contrast-ratio, minimum-size, large-text, and solid-panel rules no longer apply (see the visual design override in `accessibility.md`). One API fact was confirmed by reading the source: `transition`, `computeHoldProgress`, `decodePattern`, `applyDecodeResult`, and `matchingCharacters` are all pure, synchronous, and already exported from the barrel file. The real types were also read: `InputEvent` is `press-start | press-end | time-passed | mode-change`; `InputOutput` is `{ state, finishedPattern: string | null, recalibrationFlag }`; `applyDecodeResult(state, result)` returns `EditorOutput { state, event }`. No web research was done. The only core addition is `input-pipeline.ts`, which composes those functions.

## Architecture

### Layering

```mermaid
graph TD
    core["src/core/morse/ (pure; adds input-pipeline.ts)"]
    services["src/services/ (Clock, Speech_Service, Alert_Audio_Service, Settings_Store, MatchMedia_Service)"]
    hooks["src/hooks/ (useSwitchController, useFrameLoop, useReducedMotion, useLiveAnnouncer)"]
    features["src/features/ (input, compose, sos, settings)"]
    components["src/components/ (HoldIcon, TelegraphTape, MorseChart, LiveRegion, shared controls)"]
    app["src/App.tsx (Main_Screen)"]

    core -.->|types and pure functions only| services
    core -.->|types and pure functions only| hooks
    services --> hooks
    hooks --> features
    hooks --> app
    components --> features
    components --> app
    features --> app
```

`core` never imports from any other layer. `services` and `hooks` may import types and pure functions from `core`, but never React or the DOM inside `core`. `components` render read-only props and call callbacks; they never call `services` or the core directly (Requirement 8.1).

### Runtime data flow (one press, one-switch mode)

```mermaid
sequenceDiagram
    participant DOM as Keyboard/Pointer
    participant SC as useSwitchController
    participant Clock as Clock service
    participant Core as core/morse (transition)
    participant Pipeline as core/morse/input-pipeline (applyInputEvent)
    participant UI as Main_Screen state

    DOM->>SC: keydown Space
    SC->>Clock: now()
    Clock-->>SC: atMs
    SC->>Pipeline: applyInputEvent(inputState, editingState, {kind:'press-start', switchId:'main', atMs})
    Pipeline->>Core: transition(inputState, event)
    Core-->>Pipeline: {state, finishedPattern:null}
    Pipeline-->>SC: PipelineResult (editingState unchanged)
    SC->>UI: setInputState(state)
    Note over UI: Hold_Icon reads computeHoldProgress(pressStart, now, dashLimit) every frame
    DOM->>SC: keyup Space
    SC->>Clock: now()
    SC->>Pipeline: applyInputEvent(inputState, editingState, {kind:'press-end', ...})
    Pipeline->>Core: transition(inputState, event)
    Core-->>Pipeline: {state, finishedPattern}
    alt finishedPattern is not null
        Pipeline->>Core: decodePattern(finishedPattern)
        Pipeline->>Core: applyDecodeResult(editingState, result)
    end
    Pipeline-->>UI: PipelineResult (new InputState, EditingState, EditorEvent, DecodeResult)
```

### Folder plan

```
src/
  core/morse/
    input-pipeline.ts         # NEW core file: applyInputEvent (transition -> decodePattern -> applyDecodeResult). Pure.
    input-pipeline.test.ts    # NEW: unit + property tests, next to the file
    index.ts                  # existing barrel: add `export { applyInputEvent } from './input-pipeline'` and the PipelineResult type
  services/
    clock.ts                 # now(): number via performance.now()
    speech-service.ts         # speak/cancel/onerror wrapper over speechSynthesis
    alert-audio-service.ts    # start/stop Alert_Tone via WebAudio oscillator, repeat-limited
    settings-store.ts         # read/write Saved_Settings in localStorage, safe parse
    match-media-service.ts    # subscribe to prefers-reduced-motion
  hooks/
    use-switch-controller.ts  # keyboard + pointer -> core InputEvent, owns InputState
    use-frame-loop.ts         # requestAnimationFrame -> time-passed events
    use-reduced-motion.ts     # thin hook over match-media-service
    use-live-announcer.ts     # queued aria-live announcer
    use-settings.ts           # reads/writes Settings_Store, exposes Saved_Settings + setters
  components/
    HoldIcon.tsx
    ProgressRing.tsx
    TelegraphTape.tsx
    MorseChart.tsx
    LiveRegion.tsx
    PressButton.tsx
  features/
    input/
      InputArea.tsx           # Press_Button(s) + Hold_Icon + Telegraph_Tape + Morse_Chart
    compose/
      MessageArea.tsx
      SayItAgainButton.tsx
    sos/
      SosPrompt.tsx
      LanternAlert.tsx
    settings/
      SettingsPanel.tsx
  styles/
    tokens.css
    global.css
  App.tsx                     # replaces starter content; composes the features above
  App.css                     # replaces starter content
  index.css                   # replaces starter content (kept, Ghost Key styles only)
```

In `src/core/morse/`, this spec adds `input-pipeline.ts` and `input-pipeline.test.ts`, plus one export line in the existing barrel `index.ts`, and changes nothing else there.

## Components and Interfaces

### Services (`src/services/`)

**`clock.ts`**
```ts
export function now(): number; // performance.now()
```
Every other module reads time only through this function (or a fake passed in tests), satisfying Requirement 2.1–2.2. `now()` itself is never required to be monotonic by the browser contract on every platform, so `use-switch-controller.ts` clamps: it keeps the highest `atMs` it has ever sent and uses `Math.max(rawNow, lastSentAtMs)` for the next event (Requirement 2.11).

**`speech-service.ts`**
```ts
export interface SpeechService {
  speak(text: string, onError: (reason: 'cancelled' | 'error') => void): void;
  cancel(): void;
  isAvailable(): boolean;
}
export function createSpeechService(synth: SpeechSynthesis | undefined): SpeechService;
```
Wraps `speechSynthesis`. `isAvailable()` is false when `synth` is `undefined` (Requirement 12.7). `speak` always calls `cancel()` first (12.1, 12.3, 12.4). The real `SpeechSynthesisUtterance.onerror` event carries an `error` property; `'canceled'`/`'interrupted'` map to `'cancelled'`, everything else to `'error'` (12.11). Tests inject a fake `SpeechSynthesis`.

**`alert-audio-service.ts`**
```ts
export interface AlertAudioService {
  start(): void; // begins repeating the Alert_Tone, <=2 repeats/second
  stop(): void;
  isAvailable(): boolean;
}
export function createAlertAudioService(context: AudioContextLike | undefined): AlertAudioService;
```
`AudioContextLike` is a minimal structural type so tests can supply a fake with no real audio hardware. `start()` schedules a short tone every 600 ms (≤ 2/second, Requirement 14.7) using the service's own clock (never `setInterval`'s drift-prone timing is avoided by re-scheduling from `now()`); tests use a fake clock and advance it rather than waiting on real time (Requirement 19.6).

**`settings-store.ts`**
```ts
export interface SavedSettings {
  readonly calmMode: boolean;
  readonly switchMode: SwitchMode; // re-exported from core
}
export const DEFAULT_SETTINGS: SavedSettings;
export function readSettings(storage: StorageLike | undefined): SavedSettings;
export function writeSettings(storage: StorageLike | undefined, settings: SavedSettings): boolean; // false = save failed
```
`StorageLike` is `{ getItem, setItem }` so tests can inject a throwing or missing fake without touching real `localStorage`. `readSettings` never throws (15.6, 15.10): it catches read errors, catches JSON parse errors, and validates field-by-field, defaulting only the invalid or missing fields (15.7). `writeSettings` catches write errors and returns `false` instead of throwing (15.14).

**`match-media-service.ts`**
```ts
export function subscribeReducedMotion(
  matchMedia: ((query: string) => MediaQueryListLike) | undefined,
  onChange: (reduced: boolean) => void,
): () => void; // unsubscribe
```
Returns `false` for "reduced motion" when `matchMedia` is unavailable, never throws.

### Hooks (`src/hooks/`)

**`use-switch-controller.ts`**
```ts
export function useSwitchController(
  mode: SwitchMode,
  clock: { now: () => number },
): {
  inputState: InputState;
  heldSwitches: ReadonlySet<SwitchId>;
  onPipelineResult: (result: PipelineResult) => void; // caller-supplied callback, set by Main_Screen; the hook calls applyInputEvent
  pressButtonHandlers: (switchId: SwitchId) => PointerHandlers;
};
```
Internally: one `keydown`/`keyup` listener on `window`, registered once; one `blur` and `visibilitychange`-driven flush; pointer handlers per `Press_Button`. All logic that decides *which* core event (if any) a browser event produces is extracted into a pure, exported helper so it can be property-tested without mounting React:

```ts
// src/hooks/switch-key-mapping.ts
export type KeyMappingResult =
  | { readonly kind: 'press-start' | 'press-end'; readonly switchId: SwitchId }
  | { readonly kind: 'none' };

export function mapKeyToSwitch(
  mode: SwitchMode,
  key: string,
  isDown: boolean,
  isRepeat: boolean,
  alreadyHeld: boolean,
  hasBlockingModifier: boolean,
): KeyMappingResult;

export function flushHeldSwitches(held: ReadonlySet<SwitchId>): readonly SwitchId[]; // order: main, dot, dash, next
```
`mapKeyToSwitch` is the single source of truth for Requirement 1.1–1.8, 1.16, 1.17: it normalizes `key` case-insensitively for F and J (1.6), maps Space to `main` in one-switch mode and to `next` in three-switch mode (1.5), returns `none` for Ctrl/Alt/Meta combinations (1.8) and for keys the current mode does not map (1.16), returns `none` for a repeat on an already-held switch (1.17), and returns `none` for `press-end` when the switch is not currently held. The hook calls `event.preventDefault()` itself whenever the result is not `none`, or when the key matches a mode's switch but the press is a no-op repeat (1.7), and otherwise leaves the browser default alone (1.8, 16.15). `flushHeldSwitches` returns a fixed, deterministic order so that "exactly one `press-end` per held switch" (1.15, 1.18) is also deterministic for tests.

The hook keeps `heldSwitches` as a `Set<SwitchId>` purely to drive `mapKeyToSwitch`'s `alreadyHeld`/`flushHeldSwitches` inputs; the authoritative held-switch state for timing is the core's own `InputState.heldSwitches`.

Pointer handling (`pressButtonHandlers`) uses `pointerdown`/`pointerup`/`pointercancel`/`lostpointercapture` and calls `element.setPointerCapture(event.pointerId)` on `pointerdown`, so the press stays active when the pointer moves outside the button (1.10) and is still released on `pointercancel` (1.15).

**`use-frame-loop.ts`**
```ts
export function shouldRequestFrame(pendingPattern: string, heldCount: number): boolean;
export function useFrameLoop(
  active: boolean,
  onFrame: (atMs: number) => void,
  clock: { now: () => number },
): void;
```
`shouldRequestFrame` is the pure predicate for Requirement 2.3–2.4 (`pendingPattern !== '' || heldCount > 0`). The hook calls `requestAnimationFrame` only while `active` is true and cancels the pending frame on unmount and whenever `active` becomes false, satisfying 2.7.

**`use-reduced-motion.ts`** — thin wrapper over `match-media-service.ts` returning a boolean plus re-subscribing on mount/unmount.

**`use-live-announcer.ts`**
```ts
export function useLiveAnnouncer(): {
  message: string; // current aria-live text, consumed by LiveRegion
  announce: (text: string) => void; // appends to an internal FIFO queue
};
```
Internally keeps a queue and flips between two alternating live-region nodes (a common trick so that two identical consecutive announcements are both read) and never drops a queued item (16.7).

**`use-settings.ts`** — reads `settings-store.ts` once on mount (before first paint, via `useState(() => readSettings(...))`, satisfying 15.5), and exposes `setCalmMode`/`setSwitchMode` that update state and call `writeSettings`, surfacing a `saveFailed` flag for 15.14.

### Core pipeline (`src/core/morse/input-pipeline.ts`)

This is the **Core_Pipeline** of the requirements. It is a new pure file inside `src/core/morse/`: no React, no browser globals, no clock (every time is in the event). It imports only from sibling core files (`switch-input`, `morse-decoder`, `message-editor`, `morse-types`). Being in `src/core/morse/`, it is covered by the existing `morse-purity.test.ts` and by the core-tests hook. It is exported from the barrel `src/core/morse/index.ts`:

```ts
// src/core/morse/index.ts (added)
export { applyInputEvent } from './input-pipeline';
export type { PipelineResult } from './input-pipeline';
```

```ts
// src/core/morse/input-pipeline.ts
import type { DecodeResult, EditingState, EditorEvent } from './morse-types';
import type { InputEvent, InputState } from './switch-input';

export interface PipelineResult {
  readonly inputState: InputState;          // transition(...).state
  readonly editingState: EditingState;      // same reference as the input when finishedPattern is null
  readonly finishedPattern: string | null;  // transition(...).finishedPattern
  readonly decodedResult: DecodeResult | null; // decodePattern(finishedPattern), or null
  readonly event: EditorEvent | null;       // applyDecodeResult(...).event, or null
  readonly recalibrationFlag: boolean;      // transition(...).recalibrationFlag, passed through
}

export function applyInputEvent(
  inputState: InputState,
  editingState: EditingState,
  event: InputEvent,
): PipelineResult;
```
The names match the real core: `InputEvent` and `InputState` come from `switch-input.ts`; `DecodeResult`, `EditingState`, `EditorEvent` from `morse-types.ts`; `transition` returns `InputOutput { state, finishedPattern, recalibrationFlag }`; `applyDecodeResult` returns `EditorOutput { state, event }`.

It is the only place that sequences `transition` → `decodePattern` → `applyDecodeResult`. It calls `decodePattern` and `applyDecodeResult` once each, if and only if `transition` returns a non-null `finishedPattern` (Requirement 2.5). Otherwise it calls neither and returns the same `editingState` reference (Requirement 2.6). The text is not transformed in between, so the output equals calling the three core functions directly (Requirement 2.12, 11.7). This one file satisfies the Core_Pipeline requirements 2.5, 2.6, and 2.12.

`Main_Screen` calls this one function for every event. While the SOS prompt or Lantern_Alert is open, `App.tsx` uses `decodedResult` and `finishedPattern` from the result but keeps its previous `editingState` instead of the returned one, so the message cannot change (13.5, 14.14).

**New core file needs tests.** Because this adds a file to `src/core/`, `testing-standards.md` applies: `input-pipeline.test.ts`, next to the file and written in the same task as the code, must contain unit tests and property-based tests (Properties 4 and 6). The unit tests cover: a null `finishedPattern` leaves `editingState` reference-equal; a finished letter appends its character; undo, confirm, SOS, and invalid patterns produce the right `event`; `mode-change` and `time-passed` events pass through. Existing `morse-purity.test.ts` must still pass unchanged.

### Components (`src/components/`)

**`HoldIcon.tsx`** — pure rendering of `{ holdProgress, isDash, heldCount, mode, calmMode, reducedMotion }`. Never imports `use-switch-controller`. Exposes the drawn values via `data-*` attributes / a test id so Requirement 4.7's "expose as testable values" is literal and checkable without parsing CSS:
```tsx
<div data-testid="hold-icon" data-progress={ringFraction(p)} data-angel-frame={frameIndex} data-angel-opacity={angelPieceOpacity(p, ctx)}>
```
Pure helpers extracted for testability and reuse by `ProgressRing.tsx`:
```ts
// src/components/hold-icon-math.ts
export function ringFraction(holdProgress: number): number;              // clamp(p, 0, 1)
export function angelFrame(holdProgress: number, frameCount: number): number; // min(frameCount - 1, floor(clamp(p, 0, 1) * frameCount))
export function angelFrameBlend(holdProgress: number, frameCount: number, fadeWidth: number): { from: number; to: number; mix: number }; // two neighbouring frames and how far the fade between them has gone
export function angelPieceOpacity(
  holdProgress: number,
  ctx: { readonly held: boolean; readonly halloween: boolean; readonly reducedMotion: boolean },
): 0 | 1;  // 1 only while held, Halloween, motion allowed, and holdProgress < 1; otherwise 0
```
`angelFrame` picks the Angel_Frame: the hold is split into equal parts, one per frame, so with the four frames of `ANGEL_FRAMES` it is 0 below 0.25, 1 from 0.25, 2 from 0.5, and 3 from 0.75 up to and including 1 (4.4). While the ghost shows (`isDash`, or the Ghost_Glow after a dash release), `HoldIcon` uses the last frame instead, so the halo stays around the bottom as it fades out (5.2, 4.10). Every halo and wings file is an `<image>` on the 256 px canvas at x 0 and y 0, so no file needs extra positioning (7.9), and all seven files stay in the page while the Angel_Piece is shown, so each one has loaded before its frame comes up. `angelFrameBlend` with `ANGEL_FADE_WIDTH` 0.5 fades each frame into the next around the change: from a quarter part before the change to a quarter part after it, one file's opacity is `1 - mix` and the next one's is `mix`, so the halo files and the wings files each add up to 1 and the halo never jumps. The opacities are set from the Hold_Progress on every animation frame, with no CSS transition on the frame images, and nothing moves, so only `opacity` changes (7.1). The halo files are drawn first and the wings after them, so raised wings show over the wide `halo-top.svg`. `angelPieceOpacity` is the exposed target opacity (4.5, 4.11, 4.12, 6.2). The Angel_Piece group appears at full opacity at once (the `hold-icon__angel--shown` class sets no transition) and fades out over 250 ms when the target becomes 0: at progress 1 (5.2) and after an early release, when it shows frame 0 as it fades (5.3). The fade is 0 ms with reduced motion. In Calm_Mode and with reduced motion the exposed opacity is 0 and no Angel_Piece is rendered. In two-switch and three-switch modes no Angel_Piece is rendered (4.9). `ringFraction` and `angelFrame` are both monotonic non-decreasing, which is what Requirement 4.6 requires and what Property 8 checks. `isDash` from `computeHoldProgress` (not a local timer) decides pumpkin vs. ghost (5.7); the component never computes its own elapsed time.

Fade/cycle timing (3.4, 5.1–5.6, 7.3) is implemented with CSS `transition: opacity 250ms, transform 250ms` (and `0ms` when `reducedMotion` is true, applied via a CSS class toggle, never a different *property*), plus a `setTimeout`-free state machine driven by `requestAnimationFrame` timestamps already available from `use-frame-loop`, so no extra timer primitive is introduced beyond what Requirement 2's Frame_Loop already provides. The 500 ms Ghost_Glow hold-after-release and the 3-cycles-per-second limit are implemented as a small reducer (`hold-icon-cycle-limiter.ts`) that records press/release timestamps and asks "would lighting now exceed 3 transitions in the trailing 1000 ms"; if so it coalesces instead of adding a 4th visible cycle. The Angel_Piece is drawn from seven files on a viewBox with the same width and height as `pumpkin-body.png` (7.9): the halo files `halo-default.svg`, `halo-top.svg`, `halo-middle.svg`, and `halo-bottom.svg`, and the wing files `wing-top.svg`, `wing-middle.svg`, and `wing-bottom.svg`. One Angel_Frame_Table, `ANGEL_FRAMES` with `HALO_ART` and `WING_ART`, names the files and the frame order: (`halo-default`, `wing-middle`), (`halo-top`, `wing-top`), (`halo-middle`, `wing-middle`), (`halo-bottom`, `wing-bottom`). Changing the art or the order changes only that table (7.8). If any of the files fails to load (7.6, 7.12), the Angel_Piece is one simple placeholder shape (one ellipse above the head), with a `// PLACEHOLDER(design):` comment directly above the code that draws it (7.7). The older one-piece file `pumpkin-halo-wings-top.svg` stays in `src/assets/icons/` but is no longer drawn. The files in `src/assets/` are never edited (7.10). The Angel_Piece group has `aria-hidden="true"` (4.8).

**`ProgressRing.tsx`** — SVG ring; sets `stroke-dashoffset` directly from `ringFraction(holdProgress)` on every frame (no CSS transition on that property, 4.1, 7.1), `aria-hidden="true"` (4.8), colored via `var(--glow)`/`var(--accent)` depending on mode (4.3).

**`TelegraphTape.tsx`** — pure rendering from a model built by an exported, pure function:
```ts
// src/components/telegraph-tape-model.ts
export interface TapeGroup {
  readonly symbols: readonly ('.' | '-')[];
  readonly invalid: boolean;
}
export interface TapeModel {
  readonly finished: readonly TapeGroup[];
  readonly pending: readonly ('.' | '-')[];
}
export function buildTapeModel(
  finishedResults: readonly DecodeResult[], // one per completed pattern, oldest first
  pendingPattern: string,
): TapeModel;
export function accessibleTapeText(finishedResults: readonly DecodeResult[]): string;
```
`buildTapeModel` derives `symbols`/`invalid` from each `DecodeResult`'s own pattern text (every `DecodeResult` carries or implies its original pattern: `character`/`action` entries are re-derived via `encodeCharacter`/`SPECIAL_CODE_TABLE`, `invalid` entries carry `pattern` directly), so there is exactly one divider between groups and never a leading/trailing one (9.1, 9.2). `accessibleTapeText` renders the screen-reader string: decoded letters/action names in order, and the fixed phrase "unknown pattern entered" for each invalid group (9.9). The rendered pumpkin/ghost `<span>`s get `aria-hidden="true"`; the component additionally renders a visually-hidden element with `accessibleTapeText(...)` for screen readers.

**`MorseChart.tsx`** — renders the fixed 43 entries from `matchingCharacters('')` once; on every `pendingPattern` change computes `highlighted = new Set(matchingCharacters(pendingPattern).map(entryKey))` and applies a `data-highlighted` attribute (never color-only, 10.7) to each of the 43 rows, so the highlighted set is always exactly `matchingCharacters(pendingPattern)` by construction (10.5, 10.6, 10.12, 10.13). The chart uses dot and dash marks, not pumpkins and ghosts (10.2): a dot is a small filled circle and a dash is a rounded bar, drawn by CSS from the `--pumpkin` and `--ghost-lilac` tokens (both become `--text` in Calm_Mode), so the component loads no images. The table order (A to Z, 1 to 9 and 0, `.` `,` `?`, then the four special codes) is cut into three columns (A to M, N to Z, numbers and punctuation) and a row of four special-code chips (10.11), with the SOS chip in `--sos`. While `pendingPattern` is not empty the section gets `data-filtering="true"`: matching rows glow with a soft `--pumpkin` background and an outline ring, and the other rows dim to 30% opacity (10.8). Accessible label per entry is built by a pure helper:
```ts
// src/components/morse-chart-labels.ts
export function entryAccessibleLabel(entry: MatchEntry): string; // "A, dot dash" / "Space, dot dash"
export function codeInWords(pattern: string): string; // ". -" -> "dot dash"
```

**`LiveRegion.tsx`** — one visually-hidden `<div role="status" aria-live="polite">` rendering `useLiveAnnouncer().message`. The event → announcement text mapping is a pure function so it is testable without a screen reader:
```ts
// src/hooks/live-announcements.ts
export type AnnouncementEvent =
  | { readonly kind: 'press-result'; readonly result: 'dot' | 'dash' | 'ignored' }
  | { readonly kind: 'letter'; readonly character: SupportedCharacter }
  | { readonly kind: 'action'; readonly action: SpecialAction | 'speak-nothing' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'sos-opened' | 'alert-on' | 'alert-dismissed' };
export function announcementText(event: AnnouncementEvent): string;
```

**`PressButton.tsx`** — a real `<button>` per `SwitchId`, accessible name built from a fixed table (`"Switch, or Space key"`, etc.), `onPointerDown`/`onPointerUp` wired to `pressButtonHandlers(switchId)`, drawn as a large pill with a verb and a keyboard-key chip ("Hold" and "Space", "Dot" and "F", "Dash" and "J", or "End letter" and "Space"; the names and keys come from `SWITCH_KEYS` and `SWITCH_KEY_LABELS` in `switch-key-mapping.ts`) and a magnetic pull (`data-magnetic`), Space key explicitly **not** bound to `onKeyDown` activation (the browser's native `Enter`/click activation for `<button>` is kept; Space is prevented globally by `use-switch-controller`'s `keydown` listener before it would reach the button, so native Space-activates-button behavior never fires — 1 Space reservation, 15.13).

### Features (`src/features/`)

- **`input/InputArea.tsx`** — composes `PressButton`(s) for the active mode, `HoldIcon`, `TelegraphTape`, `MorseChart`; reads `inputState` from `useSwitchController` and renders.
- **`compose/MessageArea.tsx`** — renders `editingState.text`, the empty-state hint, `aria-label="Message"` via a heading/region pairing (11.8).
- **`compose/SayItAgainButton.tsx`** — always-enabled button calling `speechService.speak(lastSpokenMessage, onError)`.
- **`sos/SosPrompt.tsx`** — `role="alertdialog"`, focus management (13.8), "Send alert"/"Cancel" buttons (13.7), fixed instruction text (13.10).
- **`sos/LanternAlert.tsx`** — `role="alert"`, full-viewport overlay, "Dismiss SOS alert" button, glow animation driven by the same `reducedMotion`/`calmMode` flags as `HoldIcon`.
- **`settings/SettingsPanel.tsx`** — Calm_Mode toggle (`aria-pressed`) and a 3-way Switch_Mode radio group, both calling `useSettings()` setters.

### `App.tsx` (Main_Screen)

Owns the four pieces of top-level state: `inputState` (from `useSwitchController`), `editingState` (from `applyInputEvent` in `src/core/morse/input-pipeline.ts`), `lastSpokenMessage: string | null`, and `uiMode: 'normal' | 'sos-prompt' | 'lantern-alert'`. It supplies the `editingState` that `useSwitchController` passes to `applyInputEvent` and receives each `PipelineResult` through a callback. It wires the SOS/undo special rules (Requirement 13) as a small explicit state machine on top of `uiMode`, and passes read-only props down. `App.css`/`index.css` are rewritten to contain only Ghost Key layout (no starter content, Requirement 17); `src/assets/hero.png`, `react.svg`, `vite.svg` are deleted.

## Data Models

### New types (only `PipelineResult` is in `src/core/morse/`; the rest are outside the core)

```ts
// src/services/settings-store.ts
interface SavedSettings { readonly calmMode: boolean; readonly switchMode: SwitchMode }

// src/hooks/switch-key-mapping.ts
type KeyMappingResult =
  | { readonly kind: 'press-start' | 'press-end'; readonly switchId: SwitchId }
  | { readonly kind: 'none' };

// src/core/morse/input-pipeline.ts (new core file, exported from the core barrel)
interface PipelineResult {
  readonly inputState: InputState;
  readonly editingState: EditingState;
  readonly finishedPattern: string | null;
  readonly decodedResult: DecodeResult | null;
  readonly event: EditorEvent | null;
  readonly recalibrationFlag: boolean;
}

// src/components/telegraph-tape-model.ts
interface TapeGroup { readonly symbols: readonly ('.' | '-')[]; readonly invalid: boolean }
interface TapeModel { readonly finished: readonly TapeGroup[]; readonly pending: readonly ('.' | '-')[] }

// src/hooks/live-announcements.ts
type AnnouncementEvent = /* see above */;
```

All are `readonly`-field interfaces/unions, no classes, consistent with the core's style and with `tech.md`'s TypeScript-strict, no-`any` rule.

### State ownership summary

| State | Owner | Persisted? |
|---|---|---|
| `InputState` (core) | `useSwitchController` (via `App.tsx`) | no |
| `EditingState` (core) | `App.tsx` | no |
| `lastSpokenMessage` | `App.tsx` | no |
| `SavedSettings` | `useSettings` → `settings-store.ts` → `localStorage` | yes |
| `uiMode` (sos-prompt / lantern-alert / normal) | `App.tsx` | no |
| reduced-motion flag | `useReducedMotion` → `matchMedia` | no (read live) |

No other browser storage or network call exists anywhere in this feature (15.11, 14.16, 12.10).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Redundancy review.** Several prework items described the same underlying rule from different acceptance criteria and are merged below: the key-mapping decision (1.1–1.6, 1.16, 1.17) is one property; the two held-switch-flush criteria (1.15, 1.18) are one property; the two metamorphic "visual layer never changes classification" criteria (8.4–8.6) are one property; the two "modal swallows all input except its one escape action" criteria (13.5, 14.14) are kept as two properties only because they guard two different modals with different escape actions and different protected state, but use the same shape; the Hold_Icon mapping-function properties (4.1, 4.4–4.6, 4.11, 4.12) are expressed as one property over the ring fraction and the Angel_Piece position and opacity, since they share the same proof obligation; the cycle-limit property family (7.3, 14.7, 14.8) is three separate properties because they bound three different signals (lit-face cycles, tone repeats, glow cycles) with different numeric limits, even though the sliding-window technique is shared.

### Property 1: Key mapping is a pure, total function of mode and key state

*For any* `SwitchMode`, any key string, any combination of down/up, repeat, already-held, and blocking-modifier flags, `mapKeyToSwitch` returns `none` whenever the key has a blocking modifier or does not belong to the mode, returns `none` for a `press-start` request when the switch is already held (no Key_Repeat duplicate), returns `none` for a `press-end` request when the switch is not held, and otherwise returns the `press-start`/`press-end` result for the correct `SwitchId`, case-insensitively for F and J.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.16, 1.17**

### Property 2: Flushing held switches releases each one exactly once, in a fixed order

*For any* set of held `SwitchId`s, `flushHeldSwitches` returns each member of the set exactly once, in the fixed order (`main`, `dot`, `dash`, `next`), and returns an empty list for an empty set.

**Validates: Requirements 1.15, 1.18**

### Property 3: Frame requests track pending-or-held state exactly

*For any* `pendingPattern` string and any held-switch count, `shouldRequestFrame` returns `true` if and only if the pattern is non-empty or the count is greater than zero.

**Validates: Requirements 2.3, 2.4**

### Property 4: The Core_Pipeline decodes and applies exactly once per non-null finished pattern, and never otherwise

*For any* `InputState`, `EditingState`, and core `InputEvent`, let `out = transition(inputState, event)`. If `out.finishedPattern` is non-null, `applyInputEvent` returns `decodedResult` equal to `decodePattern(out.finishedPattern)` and `editingState` and `event` equal to the fields of `applyDecodeResult(editingState, decodedResult)`. If it is null, `decodedResult` and `event` are null and the returned `editingState` is reference-equal to the input. In both cases `inputState` equals `out.state`. (Exactly-once calls hold by construction; the test checks the results, not call counts.)

**Validates: Requirements 2.5, 2.6**

### Property 5: Clock readings sent to the core never decrease

*For any* sequence of raw (possibly non-monotonic) clock readings, the sequence of `atMs` values the Switch_Controller actually sends is non-decreasing, and each sent value is at least as large as its corresponding raw reading would require for a value that has not decreased.

**Validates: Requirements 2.11**

### Property 6: The Core_Pipeline wrapper agrees with calling the core functions directly

*For any* sequence of valid `InputEvent`s with non-decreasing `atMs`, folding the sequence through `applyInputEvent` produces a final `EditingState.text` equal to the text produced by folding the same sequence through `transition` and separately calling `decodePattern`/`applyDecodeResult` whenever a pattern finishes.

**Validates: Requirements 2.12, 11.7, 11.9, 11.10**

### Property 7: The Hold_Icon's drawn progress always equals `computeHoldProgress`'s result

*For any* press-start time, current time, and dash limit, the `holdProgress` and `isDash` values rendered by `HoldIcon` (read via its exposed `data-progress` test values) equal `computeHoldProgress(pressStartMs, currentTimeMs, dashLimitMs)` for the same three inputs, and the icon shown is the ghost if and only if `isDash` is true.

**Validates: Requirements 3.1, 3.2, 5.7, 5.10**

### Property 8: Ring fraction and Angel_Frame are clamped and monotonic in Hold_Progress, and the Angel_Piece opacity follows its rule

*For any* two Hold_Progress values `p1 <= p2` in the extended range (including values outside 0–1 from a defensive caller) and any frame count `n` from 1 to 12, `ringFraction(p1) <= ringFraction(p2)` and `angelFrame(p1, n) <= angelFrame(p2, n)` (so the halo never goes back up at a larger progress). `ringFraction` is within [0, 1], and `angelFrame(p, n)` is a whole number within [0, n - 1] equal to `min(n - 1, floor(clamp(p, 0, 1) * n))`. *For any* progress and any held, Halloween, and reduced-motion flags, `angelPieceOpacity` is 1 if and only if the switch is held, Halloween_Mode is on, Reduced_Motion is off, and the progress is below 1; otherwise it is 0.

**Validates: Requirements 4.1, 4.4, 4.5, 4.6, 4.11, 4.12**

### Property 9: Lit-state visual cycles never exceed 3 per 1000 ms window

*For any* sequence of press/release timestamps, the number of lit-state (dark-to-lit) transitions the Hold_Icon's cycle limiter allows within any 1000 ms sliding window is at most 3.

**Validates: Requirements 3.4, 7.3**

### Property 10: The announced press result matches the core's own classification

*For any* press classified by the core as a dot or a dash, `announcementText` for the corresponding `press-result` event is exactly `"dot"` or `"dash"`, matching the core's classification, and is produced exactly once per classified press.

**Validates: Requirements 5.8, 16.4, 16.5**

### Property 11: Changing reduced-motion or calm-mode preference never changes non-visual state

*For any* `InputState`, `EditingState`, and tape model, toggling the reduced-motion flag or the Calm_Mode flag leaves the `InputState`, the `EditingState.text`, and the tape model's `finished`/`pending` symbol lists unchanged.

**Validates: Requirements 6.9, 6.11, 15.2**

### Property 12: Visual layer and motion preference never change input classification

*For any* sequence of core `InputEvent`s, the sequence of `finishedPattern` values produced by `transition` is identical regardless of whether the `HoldIcon` is mounted, unmounted, failed, or loading, and regardless of the reduced-motion preference.

**Validates: Requirements 8.4, 8.5, 8.6**

### Property 13: The telegraph tape model has exactly one divider between groups and never loses a finished group except through undo

*For any* list of finished `DecodeResult`s and any `pendingPattern`, `buildTapeModel` produces one `TapeGroup` per finished result in the same order, with a divider implied between each adjacent pair and none before the first or after the last group, the pending symbols appended after the last group, and each group's `invalid` flag true if and only if the source `DecodeResult` was `invalid`; applying `buildTapeModel` after an undo-reduced list is identical to building it from the reduced list directly.

**Validates: Requirements 9.1, 9.2, 9.5, 9.6, 9.11**

### Property 14: The tape's accessible text names every decoded letter and action, and flags every invalid pattern, without exposing symbol glyphs

*For any* list of finished `DecodeResult`s, `accessibleTapeText` contains the name of each `character`/`action` result in order and the fixed "unknown pattern" phrase for each `invalid` result, in the same order as the input list, and never contains a raw `.`/`-` glyph.

**Validates: Requirements 9.9**

### Property 15: The Morse chart's highlighted set always equals `matchingCharacters(pendingPattern)`

*For any* `pendingPattern` string (including the empty string and a string that matches no entry), the set of entries `MorseChart` marks as highlighted equals the set returned by `matchingCharacters(pendingPattern)` exactly, and every one of the 43 entries remains rendered regardless of whether any are highlighted.

**Validates: Requirements 10.5, 10.6, 10.12, 10.13**

### Property 16: Every chart entry's accessible label names the entry and spells its code in words

*For any* of the 43 `MatchEntry` values from `matchingCharacters('')`, `entryAccessibleLabel` produces the entry's display name followed by `codeInWords` of its pattern, with one `"dot"` per `.` and one `"dash"` per `-`, separated by single spaces, in pattern order.

**Validates: Requirements 10.9**

### Property 17: Confirming a non-empty message clears it and records it as last spoken; confirming an empty message replays the last spoken message unchanged

*For any* message text, speaking it via confirm sets `lastSpokenMessage` to exactly that text and clears the message in the same update; *for any* existing `lastSpokenMessage` and any trigger (confirm on an empty message, or the Say_It_Again button), the text passed to the Speech_Service is exactly the stored `lastSpokenMessage`, and both the message and `lastSpokenMessage` are left unchanged by that trigger.

**Validates: Requirements 12.2, 12.3, 12.4**

### Property 18: While the SOS prompt is open, only a confirming dot or the undo action changes prompt or message state

*For any* `DecodeResult` produced while the SOS prompt is open, if the result is the `undo` action the prompt closes with no change to the message; if the result corresponds to a counted dot added to what becomes the confirming pattern, the prompt confirms; for every other result (any character, `space`, `confirm`, `sos`, `invalid`, or a dash continuing the pattern), the message text is unchanged and the prompt remains open.

**Validates: Requirements 13.2, 13.3, 13.4, 13.5**

### Property 19: While the Lantern_Alert is shown, only the dismiss action (button or undo) changes its state, and the message never changes

*For any* `DecodeResult` or UI action occurring while the Lantern_Alert is shown, if it is the "Dismiss SOS alert" button activation or the `undo` action, the alert is dismissed; for every other input, the message text existing before the alert opened is unchanged, and no second alert instance is created.

**Validates: Requirements 14.14, 14.17**

### Property 20: The alert tone never repeats more than twice per second, for any duration the alert is shown

*For any* duration the Lantern_Alert remains open (including the longest duration the test clock allows), the number of Alert_Tone start calls recorded by the fake Alert_Audio_Service within any 1000 ms sliding window is at most 2.

**Validates: Requirements 14.7**

### Property 21: The lantern glow cycles smoothly with a period of at least 2 seconds and never flashes more than 3 times per second, and is perfectly steady under reduced motion or calm mode

*For any* duration the Lantern_Alert remains open in Halloween mode with motion allowed, the glow's opacity completes no more than one full cycle every 2000 ms and the number of threshold crossings in any 1000 ms window is at most 3; *for any* duration under reduced motion or Calm_Mode, the glow's opacity, size, and position are identical at every sampled time.

**Validates: Requirements 14.8, 14.9**

### Property 22: Toggling Calm_Mode or choosing a Switch_Mode sends at most the minimum required core events and preserves unrelated state

*For any* current `SwitchMode` and any chosen `SwitchMode`, choosing it sends exactly one core `mode-change` event if the chosen mode differs from the current one, and sends none if it is the same; in either case, the `EditingState` and the finished portion of the telegraph tape are unchanged.

**Validates: Requirements 15.2, 15.3**

### Property 23: The settings round trip through storage, and corrupted or arbitrary stored values always yield a valid, defaulted result

*For any* valid `SavedSettings` object, `readSettings` applied to the text `writeSettings` would store produces an object equal to the original. *For any* JSON-shaped object with some fields valid, some missing, and some of the wrong type or out of range, `readSettings` preserves every valid field and substitutes the default for every invalid or missing field. *For any* arbitrary string, including the empty string and strings longer than 10,000 characters, `readSettings` does not throw and returns a structurally valid `SavedSettings`.

**Validates: Requirements 15.7, 15.8, 15.9, 15.10**

### Property 24: Unmapped keys never change application state

*For any* key string that `mapKeyToSwitch` resolves to `none` for the active mode, dispatching that key event leaves the `InputState`, the `EditingState`, and the Live_Region's queued text unchanged.

**Validates: Requirements 16.15**

## Error Handling

The UI layer never throws for input it cannot classify; it always has a defined fallback.

| Situation | Behavior | Requirement |
|---|---|---|
| An icon image fails to load (any `HoldIcon` image, including the halo and wings files) | `HoldIcon` stays visible and keeps responding to presses. The `onError` handler shows a simple placeholder shape in place of that failed image only; the message text and tape are unchanged. For a failed body or face layer, the other layer stays displayed and a text label names the missing icon | 7.12, 3.11 |
| `Hold_Icon` throws during render | An error boundary around `HoldIcon` shows a plain fallback in place of the whole `HoldIcon` within 100 ms of the error. Input handling (which lives in `useSwitchController`, a sibling, not a child, of `HoldIcon`) is unaffected because it does not depend on `HoldIcon` mounting | 8.2 |
| `speechSynthesis` is undefined | `SpeechService.isAvailable()` is false; `Main_Screen` shows the fixed fallback text and leaves message/`lastSpokenMessage` untouched | 12.7 |
| `speechSynthesis` reports an error mid-utterance | `Main_Screen` announces the error, restores the spoken text as the message only if the message is currently empty, otherwise leaves it; `lastSpokenMessage` is kept either way | 12.8 |
| A cancellation error arrives because a newer speak request superseded it | Treated as not-an-error; no announcement | 12.11 |
| `AudioContext`/Web Audio unavailable | `AlertAudioService.isAvailable()` is false; Lantern_Alert still renders fully and the Live_Region announces that sound is unavailable | 14.13 |
| `localStorage` missing, blocked, or throws on read | `readSettings` returns `DEFAULT_SETTINGS` | 15.6 |
| Stored settings value is not valid JSON, or has invalid/missing fields | `readSettings` returns defaults for the broken parts only, keeping valid fields | 15.7 |
| `localStorage` throws on write | `writeSettings` returns `false`; `Main_Screen` keeps the new setting for the session and shows a dismissable, screen-reader-readable message | 15.14 |
| `matchMedia` unavailable | `subscribeReducedMotion` reports `false` and never throws | — (supports 6.9, 16.16) |
| A key event arrives for a switch not in the current mode, or with a blocking modifier | `mapKeyToSwitch` returns `none`; the browser's default action is preserved; no state changes | 1.8, 1.16, 16.15 |
| Pointer is cancelled by the browser mid-press | Treated exactly like a held-switch flush: one synthetic `press-end` per currently-held switch | 1.15 |
| `decodePattern` returns `invalid` | `applyDecodeResult` already guarantees the message text is unchanged; `Main_Screen` additionally marks the tape entry invalid and announces it | 9.5, 11.5 |
| The SOS prompt or Lantern_Alert is open and an unrelated input arrives | The dedicated state machine in `App.tsx` (Properties 18 and 19) swallows it; no core message mutation happens | 13.5, 14.14 |

No new error type crosses into `src/core/`. Every browser-facing failure is caught at the service boundary and turned into a value (`isAvailable()`, a boolean return, or a caught exception converted to defaults), consistent with how `src/core/morse/` already treats bad input as data, never an exception.

## Testing Strategy

### Approach

This feature spans pure logic (key mapping, tape/chart models, pipeline wiring, pointer math) and UI/browser wiring (DOM events, timers, `speechSynthesis`, focus, ARIA). The dual approach from `testing-standards.md` applies:

- **Property tests** (fast-check, ≥100 runs each) cover every pure, input-varying rule identified above — the 24 properties.
- **Unit and React Testing Library tests** cover fixed data, specific scenarios, accessibility facts, and the DOM/timer-dependent behaviors that the prework classified as `example` or `edge-case` (file loading failure, focus movement, exact fixed strings, timing windows measured with fake timers, keyboard-only and one-switch-only end-to-end flows required by 19.4 and 19.5).

Every property-bearing pure function is extracted into its own small module precisely so it can be property-tested without mounting a component tree (`switch-key-mapping.ts`, `hold-icon-math.ts`, `telegraph-tape-model.ts`, `morse-chart-labels.ts`, `live-announcements.ts`, `src/core/morse/input-pipeline.ts`). This mirrors the pattern already used successfully in `morse-core` and `switch-input`.

### Test environment (Requirement 19.6)

All UI tests use:
- a fake clock object (`{ now: () => currentMs }`, advanced manually — never a real `setTimeout` wait above 0 ms),
- a fake `SpeechSynthesis` (records `speak`/`cancel` calls, lets tests fire synthetic `onend`/`onerror`),
- a fake `AlertAudioService`-compatible `AudioContextLike` (records scheduled tone starts),
- a fake `matchMedia` returning a controllable `MediaQueryListLike`,
- a fake `localStorage`-compatible `StorageLike` (in-memory map, with a variant that throws on demand).

`jsdom`, `@testing-library/react`, and `@testing-library/dom` are added as dev dependencies only in the first task that needs them, per the approval already recorded in `requirements.md` and `tech.md`.

### Property test configuration

Each property above is implemented by exactly one `fast-check` property test with `numRuns: 100` or more, tagged:

```ts
// Feature: main-screen, Property N: <title>
// Validates: Requirements X.Y, X.Z
```

Generators are added to a new `src/test-support/main-screen-arbitraries.ts` (not inside `src/core/`), reusing the existing `morse-test-arbitraries.ts` generators for `InputEvent`/`InputState`/`DecodeResult` wherever applicable rather than duplicating them.

### Unit/example coverage highlights

| Area | Representative examples |
|---|---|
| Key mapping wiring | `preventDefault` called/not called per 1.7/1.8; Ctrl/Alt/Meta combinations pass through |
| Pointer handling | pointer capture keeps press alive when leaving the button; `pointercancel` releases it |
| Hold_Icon rendering | SVG layer offsets; PNG max 50% width; image `onError` placeholder shape in place of that image only (text label for body/face); error boundary plain fallback for the whole Hold_Icon; Calm_Mode no-glow |
| Reduced motion / Calm Mode | 0 ms fades; no Angel_Piece and exposed opacity 0 under reduced motion and in Calm_Mode; pumpkin swaps to ghost in one render at progress 1; dot/dash glyphs in Calm_Mode |
| Angel_Piece | `data-angel-frame` is 0, 1, 2, 3 at progress 0, 0.25, 0.5, 0.75, and 3 at 1; exactly one halo file and one wings file at opacity 1, as `ANGEL_FRAMES` says; no transform; appears at once and fades out over 250 ms with the ghost swap, keeping frame 3; frame 0 and a fade-out on early release; a placeholder shape when a halo or wings file fails; `PLACEHOLDER(design):` text is in its source file (19.9); one `ANGEL_FRAMES` table; no Angel_Piece in two- and three-switch modes |
| Hold animation CSS | every transition and animation lists only `transform` and `opacity`; the ring has no transition on `stroke-dashoffset` (19.8) |
| Core pipeline (`input-pipeline.test.ts`) | null `finishedPattern` keeps `editingState` reference-equal; letter, space, undo, confirm, SOS, invalid patterns; pass-through of `time-passed` and `mode-change`; plus Properties 4 and 6; `morse-purity.test.ts` still passes |
| Telegraph tape | `·`/`−` glyphs in Calm_Mode; empty-state hint |
| Morse chart | 43 entries in three columns plus four special-code chips; dot and dash marks only, no icons; highlighted rows glow and others dim to 30% |
| Message area | accessible name "Message"; caret drawn in CSS; wraps without truncating |
| Speech | fallback text when `speechSynthesis` undefined; error announced and spoken text restored when message is empty; cancellation is not announced as an error |
| SOS prompt | focus moves to Cancel on open; `role="alertdialog"`; fixed instruction text; Enter/pointer activation of both buttons |
| Lantern alert | full-viewport within 100 ms; fixed strings; focus moves to Dismiss; dismiss stops tone within 200 ms and returns focus |
| Settings | `aria-pressed` toggle; exactly one of three modes selected; Space does not activate; defaults are Halloween + 1-switch with no stored settings |
| Accessibility | tab order matches visual order; unique accessible names; `lang="en"`, title "Ghost Key" |
| Starter content removal | none of the fixed starter strings/files remain; `npm run build`, `npm run lint`, `npm test` all pass |
| Code organization | no literal color outside `tokens.css`; no `any`; named exports only; file naming conventions; `src/core/` purity unaffected (existing `morse-purity.test.ts` still passes unchanged) |
| Keyboard-only and one-switch-only flows (19.4, 19.5) | one RTL test per required action, dispatching only `keydown`/`keyup` on `window` (no pointer events), for: type a letter, undo, space, confirm+speak, SOS confirm, SOS cancel, Lantern_Alert dismiss, Say_It_Again, settings change; a second pass restricted to the single `main` switch's key events only, covering: type a letter, undo, space, confirm, SOS confirm |

### Coverage map (requirement → primary test)

| Requirement range | Primary coverage |
|---|---|
| 1 (switches) | Property 1, Property 2, example tests for pointer capture and `Press_Button` rendering |
| 2 (pipeline/time) | Property 3, Property 4, Property 5, Property 6 (4 and 6 live in `src/core/morse/input-pipeline.test.ts`), example tests for unmount cleanup and synchronous processing |
| 3–7 (hold icon, ring, Angel_Piece, ghost transition, reduced motion/calm, animation limits) | Property 7, Property 8, Property 9, example tests for fixed durations and fallback rendering |
| 8 (animation never changes input) | Property 12, example test for render-error fallback |
| 9 (telegraph tape) | Property 13, Property 14, example tests for glyphs/scroll |
| 10 (Morse chart) | Property 15, Property 16, example tests for layout and dim/glow styling |
| 11 (message area) | Property 6 (pass-through + undo round trip), example tests for the caret and wrapping |
| 12 (speech) | Property 17, example tests for fallback/error/cancellation branches |
| 13 (SOS prompt) | Property 18, example tests for focus/roles/fixed text |
| 14 (lantern alert) | Property 19, Property 20, Property 21, example tests for fixed text/focus/dismiss |
| 15 (settings) | Property 22, Property 23, example tests for mount-time read and save-failure messaging |
| 16 (accessibility) | Property 10, Property 24, example tests for tab order/roles/lang |
| 17 (starter content removal) | Example/smoke tests asserting absence of fixed strings/files and a clean build/lint/test run |
| 18 (code organization) | Structural/grep-style example tests, mirroring `morse-purity.test.ts` |
| 19 (test process) | Satisfied by the fakes, runs ≥100, tags, and gating described above; no separate property |

## Master branch changes (hybrid of main and dev)

The `master` branch is `main` with these changes only. Everything else keeps main's design.

- **Live 1-switch hold (from dev).** `InputArea` runs `useHoldFrames` while the `main` switch is held: it asks for one redraw per animation frame and only reads the Clock (it never sends input). The core input state does not change while time passes, so without it the ring, the Angel_Piece, and the pumpkin-to-ghost change froze until release. Now they move during the press (Requirement 3.1).
- **Hold icon size (from dev).** `ICON_RENDER_PX` is 192 (three quarters of the 256 px PNGs). The art is centered in main's 260 px stage at `--hold-icon-size`, inside main's ring (Requirement 3.8).
- **Clean ring ends.** `ProgressRing` hides the fill while the ring is empty, so no sliver shows at the top, and draws a full ring solid (no dash), so no hairline seam shows where the dash would meet itself.
- **Ghost glow color (from dev).** The ghost's glow layer uses `--ghost-glow` and `--ghost-glow-soft` (white and lilac) instead of the pumpkin's `--glow`. It is a static `filter`; only the layer's opacity changes (Requirement 7.2).
- **Keys and the third switch.** `SWITCH_KEYS` in `switch-key-mapping.ts` is the one place keys are set: Space for `main`; F for `dot`, J for `dash`, and Space for `next` (shown as "End letter"). `main` and `next` share Space, so `pointerPress` only accepts a mapping for the button's own switch (Requirements 1.3 to 1.6, 1.14, 1.20).
- **Hints.** 1-switch: "Tap for a dot. Hold for a dash." 2- and 3-switch: "F for dot, J for dash, Space ends the letter", built from `SWITCH_KEY_LABELS`, with commas and never a middle dot (Requirement 1.19).
- **Morse chart legend.** A dot mark and a dash mark with the words "dot" and "dash" sit next to the title, using the chart's own mark classes, hidden from screen readers (Requirement 10.15).
- **Mode button.** The Calm mode toggle became a button that names the other look: "Calm mode" with a moon in Kiroween (Halloween) mode, "Kiroween mode" with Person 3's painted pumpkin (`pumpkin-body.png`) in Calm mode. Accessible name "Switch to …", no `aria-pressed` (Requirement 15.1).
- **Tab icon (from dev).** `public/favicon.svg` is the Ghost Key ghost instead of the Vite logo (Requirement 17.7).
- **Brand mark (from dev).** `Brand` shows Person 3's painted ghost (body PNG with the face SVG on top) in a 40 px badge instead of Kiro's flat inline ghost (Requirement 17.8).

## Halo and wings frames

The Angel_Piece no longer slides one combined picture (`pumpkin-halo-wings-top.svg`) down the pumpkin with `translateY`. It shows four Angel_Frames drawn from the team's separate halo and wings files, so the halo really goes around the pumpkin instead of sliding over its face:

| Hold_Progress | Angel_Frame | Halo | Wings |
|---|---|---|---|
| 0 up to 0.25 | 0 | `halo-default.svg`, small, above the head | `wing-middle.svg`, level |
| 0.25 up to 0.5 | 1 | `halo-top.svg`, around the top | `wing-top.svg`, raised |
| 0.5 up to 0.75 | 2 | `halo-middle.svg`, around the middle | `wing-middle.svg`, level |
| 0.75 to 1 | 3 | `halo-bottom.svg`, around the bottom | `wing-bottom.svg`, lowered |

- The halo drops down the pumpkin while the wings flap once. The default Dash_Limit is 800 ms (it was 400 ms), so each frame has 200 ms. Around each change the two frames fade into each other for 100 ms (`ANGEL_FADE_WIDTH` 0.5), so the halo dissolves from one place to the next instead of jumping.
- `halo-middle.svg` and `halo-bottom.svg` only have the front half of the ring, so the back half looks hidden behind the pumpkin.
- The whole Angel_Piece appears at once on a press and fades out over 250 ms at the dash limit (staying at frame 3 while the ghost shows) or after an early release (back at frame 0).
- Every file is drawn on the 256 px canvas at x 0 and y 0, the halo first and the wings on top, and all seven stay in the page so none is still loading when its frame comes up.
- Requirements 3.1, 4.4 to 4.7, 4.10, 5.2, 5.3, 5.6, and 7.6 to 7.12 describe this behavior.
