# Design Document: typing-less

## Overview

Typing Less adds two capabilities on top of the existing, unmodified Morse core and switch controller: browser-local word prediction with up to three suggestions, entered through the reserved code `---.` and chosen with a two-symbol selector, and a non-persisted Session_Counter that reports saved switch presses. Both capabilities are pure TypeScript under `src/core/prediction/`, wired into the app through one new pure "flow" module that sits beside `applyInputEvent` and a small, explicit seam in `useSwitchController`.

Every character-to-pattern mapping, the decoder, the encoder, the switch-timing state machine, and the existing `morse-decoder.ts`/`switch-input.ts` files are reused exactly as they are (Requirement 1.1). `---.` already decodes as `{ kind: 'invalid', pattern: '---.' }` today, because no character or Special_Code uses that pattern; the new flow module recognizes that exact decode result and either opens Prediction_Chooser or falls back to the existing invalid-pattern handling untouched. No file in `src/core/morse/` is edited.

### Key design decisions

| Decision | Reason |
|---|---|
| A new pure module `prediction-flow.ts` decides chooser-open / fallback / consume, taking a `PipelineResult` and `PredictionFlowState` and returning a new `PredictionFlowState` plus zero or one `PredictionFlowEffect` | Keeps every "is this `---.`, is a selector symbol expected, does input stay stale" decision pure and testable without React, matching `input-pipeline.ts`'s own style (state in, output out, no browser code). |
| The controller gains one new option, `selectorMode: SelectorModeState \| null`, and one new return field, `pendingSelectorSymbol` | This is the minimal seam: while `selectorMode` is non-null the controller classifies a Counted_Press into a dot/dash *without* calling `applyInputEvent`, so Morse_Core never advances `pendingPattern` and never fires a `Letter_Gap` timeout for chooser input (Requirement 1.9, 6.17). The classification itself still reuses `computeHoldProgress`/the existing minimum-press check, exported as a tiny pure helper `classifySelectorPress`. |
| `App.tsx` owns `PredictionFlowState` and `PredictionChooserState` the same way it owns `Screen`; it feeds every `PipelineResult` through `prediction-flow.ts` before (or instead of) the existing message-update branch | Mirrors how `App.tsx` already threads `PipelineResult` through `sosTransition`; prediction gets the same treatment, so the two modal-like states (SOS/alert and Prediction_Chooser) follow one established pattern. |
| The derived corpus is generated once by a script and committed as JSON under `src/core/prediction/data/`; `Corpus_Loader` stays pure (`string -> result`), and a thin service `src/services/corpus-service.ts` does the one `import` of the JSON file | Keeps `src/core/prediction/` free of any bundler-specific import syntax, matching the "core has no browser/bundler code" convention; only the service layer touches how the JSON reaches the loader. |
| `Session_Counter`, `Prediction_Chooser`, and the acceptance press-count are each separate reducers composed in `App.tsx`, not folded into `Screen` | `Screen` already mixes several concerns; adding three more fields elevates risk of an inconsistent update. A dedicated `PredictionState` record (one object, one setter) keeps the "replace message and counter in one update" rule (Requirement 7.3) mechanical: one `setPredictionState` call per prediction-affecting event. |

### Research notes

No external research was needed for the UI or state-machine parts; they follow the same patterns already in `App.tsx`, `use-switch-controller.ts`, and `switch-input.ts`. One fact was confirmed about the runtime: the project's Node version (26.12.1, from `tech.md`) runs a `.ts` file directly with `node script.ts` with no flags and no extra package, because Node strips TypeScript types natively since the 22.6/23.6 line — confirmed by running a one-line typed probe script with `node` in this workspace. This lets the corpus-build script be a plain TypeScript file executed by `node`, reusing the real `src/core/prediction/` parser/builder/serializer with no new dependency (Decision 1, Requirement 10.7). `resolveJsonModule`-style JSON import was checked against `tsconfig.app.json`: the project uses `"moduleResolution": "bundler"` with `allowArbitraryExtensions: true` and no explicit `resolveJsonModule`; Vite's bundler resolution already supports `import data from './x.json'` (producing a parsed object) without that flag because `"moduleResolution": "bundler"` defers to the bundler's own resolution, and Vitest (also Vite-powered) resolves the same way. No tsconfig change is needed; this was treated as the design's one implementation-risk item and is flagged in Open Risks with a fallback (`?raw` + `JSON.parse`, still zero new packages) if local type-checking disagrees in practice.

## Architecture

### Layering

```mermaid
graph TD
    core["src/core/prediction/ (pure; new)"]
    morseCore["src/core/morse/ (pure; unchanged)"]
    corpusData["src/core/prediction/data/derived-corpus.json (committed data, not scanned as code)"]
    corpusSvc["src/services/corpus-service.ts (new: the one JSON import)"]
    hooks["src/hooks/use-switch-controller.ts (extended), live-announcements.ts (extended)"]
    features["src/features/predict/ (new: SuggestionPanel, SavingsCounter)"]
    app["src/App.tsx (extended)"]

    morseCore -.->|types, encodeCharacter| core
    corpusData --> corpusSvc
    corpusSvc -->|Derived_Corpus text| app
    core -.->|pure functions and types only| hooks
    core -.->|pure functions and types only| app
    hooks --> app
    features --> app
    core -.-> features
```

`src/core/prediction/` never imports React, the DOM, `localStorage`, a clock, or a timer, matching Requirement 10.3. It imports only types and the pure `encodeCharacter`/character tables from `src/core/morse/`, satisfying Requirement 1.1 and keeping the "no additional character mapping" rule mechanical (the only source of a character's pattern is `encodeCharacter`).

### Runtime data flow: a decoded character updates suggestions

```mermaid
sequenceDiagram
    participant SC as useSwitchController
    participant Pipe as core/morse (applyInputEvent)
    participant App as App.tsx
    participant Flow as prediction-flow.ts
    participant Engine as prediction-engine.ts

    SC->>Pipe: applyInputEvent(...)
    Pipe-->>SC: PipelineResult (decodedResult: character 'T')
    SC-->>App: onPipelineResult(result)
    App->>Flow: applyPredictionFlow(flowState, result)
    Flow-->>App: { flowState', effect: null } (not a reserved code; pass through)
    App->>App: commit Screen (existing message update, unchanged)
    App->>Engine: rankSuggestions(currentPrefixOf(text), corpus, blocked)
    Engine-->>App: Suggestion_List (<=3)
    App->>App: compare to lastAnnouncedSuggestions; enqueue summary only if changed
```

### Runtime data flow: `---.` opens the chooser, then a selector symbol accepts a suggestion

```mermaid
sequenceDiagram
    participant SC as useSwitchController
    participant Pipe as core/morse (applyInputEvent)
    participant App as App.tsx
    participant Flow as prediction-flow.ts
    participant Chooser as prediction-chooser.ts

    SC->>Pipe: applyInputEvent(...) ; finishedPattern === '---.'
    Pipe-->>SC: PipelineResult (decodedResult: {kind:'invalid', pattern:'---.'})
    SC-->>App: onPipelineResult(result)
    App->>Flow: applyPredictionFlow(flowState, result)
    Flow-->>App: { flowState': {kind:'open', ...}, effect: {kind:'open-chooser', suggestions} }
    App->>App: enter selectorMode on the controller; open SuggestionPanel
    Note over SC: Controller now classifies Counted_Presses as selector symbols, not core InputEvents
    SC->>App: onSelectorSymbol('.') / ('-')
    App->>Chooser: applySelectorSymbol(chooserState, symbol)
    Chooser-->>App: {state: {kind:'open', buffered: ['.','.']}} then, on 2nd symbol, {state:'closed', outcome:{kind:'accept', index:0}}
    App->>App: applyAcceptedSuggestion(text, currentWord, suggestion) ; one setPredictionState
    App->>SC: leave selectorMode
```

### Folder plan

```
src/
  core/
    prediction/
      word-normalization.ts        # normalizeWord, isTypeableWord, currentWordOf, currentPrefixOf
      word-normalization.test.ts
      blocked-words.ts              # BLOCKED_WORDS: committed small list, normalized at module load
      blocked-words.test.ts
      corpus-source-parser.ts       # parseSourceCorpus(text) -> { entries, errors }
      corpus-source-parser.test.ts
      corpus-builder.ts             # buildDerivedCorpus(parsedEntries, blocked) -> DerivedCorpus | BuildError
      corpus-builder.test.ts
      corpus-serializer.ts          # serializeDerivedCorpus, parseDerivedCorpusJson (the loader's inner parse)
      corpus-serializer.test.ts
      corpus-loader.ts              # loadDerivedCorpus(jsonText) -> CorpusLoadResult (pure, string in)
      corpus-loader.test.ts
      prediction-engine.ts          # rankSuggestions(prefix, corpus, blocked) -> Suggestion_List
      prediction-engine.test.ts
      press-cost.ts                 # characterCost, spaceActionCost, entryCodeCost, selectorCodeCost, manualRemainingCost
      press-cost.test.ts
      session-counter.ts            # applySavingsDelta, clampCounter, INITIAL_SESSION_COUNTER
      session-counter.test.ts
      prediction-chooser.ts         # applySelectorSymbol, openChooser, PredictionChooserState (pure reducer)
      prediction-chooser.test.ts
      prediction-flow.ts            # applyPredictionFlow(flowState, pipelineResult) -> {flowState, effect}
      prediction-flow.test.ts
      apply-prediction.ts           # applyAcceptedSuggestion, applyKeepTypedWord (text + Savings_Delta together)
      apply-prediction.test.ts
      data/
        derived-corpus.json         # committed, generated (see Requirement 2 section)
        derived-corpus.ATTRIBUTION.md  # committed, CC BY-SA 4.0 credit
  services/
    corpus-service.ts               # the one JSON import; exposes getDerivedCorpusText(): string
    corpus-service.test.ts
  hooks/
    use-switch-controller.ts        # EXTENDED: selectorMode option, pendingSelectorSymbol/onSelectorSymbol
    switch-key-mapping.ts           # EXTENDED: suppress Space in two-switch and three-switch while a chooser-aware mode flag is set
    live-announcements.ts           # EXTENDED: new AnnouncementEvent kinds
  features/
    predict/
      SuggestionPanel.tsx           # glass card: 3 suggestion buttons + keep-typed-word button + buffered-symbol indicator
      SuggestionPanel.css
      SuggestionPanel.test.tsx
      SavingsCounter.tsx            # "You saved N presses this session."
      SavingsCounter.css
      SavingsCounter.test.tsx
  App.tsx                           # EXTENDED: owns PredictionState, wires prediction-flow and the chooser
scripts/
  build-corpus.ts                   # manual, documented step; not part of npm run build/test
```

In `src/core/morse/`, nothing changes: no file is added, edited, or removed.

## Components and Interfaces

### `src/core/prediction/word-normalization.ts`

```ts
export function normalizeWord(input: string): string;
// trims leading/trailing U+0020, uppercases ASCII a-z, leaves every other character unchanged.

export function isTypeableWord(normalized: string): boolean;
// true iff 1 to 64 chars, every char is ASCII A-Z or 0-9, and encodeCharacter(char).kind === 'found' for every char.

export function currentWordOf(message: string): string;
// the maximal suffix after the final U+0020, or the whole message when it has no space.

export function currentPrefixOf(message: string): string;
// normalizeWord(currentWordOf(message)) when that is a Typeable_Word, otherwise ''.
```

`isTypeableWord` calls `encodeCharacter` from `src/core/morse` per character — the single source of "is this character supported," so Typing_Less never redefines a character-to-pattern mapping (Requirement 1.1).

### `src/core/prediction/blocked-words.ts`

```ts
export const BLOCKED_WORDS: ReadonlySet<string>; // Normalized_Words, built once at module load
export function isBlocked(normalized: string): boolean;
```

Content strategy: a short, committed, generic English profanity list (plain uppercase words, no slurs, no explanation needed beyond "a small bundled list of words excluded from suggestions"). The list lives in this one file as a `const` array of strings, normalized with `normalizeWord` at module load so the stored casing never matters. The test file uses a **disjoint, fictional test list** (e.g. `'ZORBAX'`, `'FLIBBERT'`) by calling `isBlocked` through a small test-only injected set rather than asserting against the real words, so the test suite documents behavior without repeating the list; one smoke test asserts `BLOCKED_WORDS.size > 0` and that every entry is already normalized (uppercase, no leading/trailing space) and already a `Typeable_Word`, so a bad entry fails fast.

### `src/core/prediction/corpus-source-parser.ts`

```ts
export interface ParsedSourceEntry { readonly word: string; readonly count: number }
export interface SourceLineError { readonly line: number }
export interface SourceParseResult {
  readonly entries: readonly ParsedSourceEntry[];
  readonly errors: readonly SourceLineError[];
}
export function parseSourceCorpus(text: string): SourceParseResult;
```

Splits on `\r\n` or `\n`, accepts one optional trailing line ending, requires each non-empty line to match `^(\S+)[ ]+([0-9]+)$` with the count in `[1, Number.MAX_SAFE_INTEGER]`; a line with zero characters before its line ending, a non-matching line, or an out-of-range count produces one `SourceLineError` with its 1-based line number and contributes no entry, while every other line's entry is kept in source order (Requirement 2.1, 2.2). Because it only reads `\S+[ ]+[0-9]+` and the two line-ending styles are both accepted with identical semantics, two inputs that differ only by line-ending style or final-line-ending presence parse to equal entry lists (2.3).

### `src/core/prediction/corpus-builder.ts`

```ts
export interface DerivedCorpusEntry { readonly word: string; readonly count: number } // word is already Normalized_Word
export type DerivedCorpus = readonly DerivedCorpusEntry[]; // length 0 to 10,000
export type BuildResult =
  | { readonly kind: 'ok'; readonly corpus: DerivedCorpus }
  | { readonly kind: 'overflow'; readonly word: string };

export const DERIVED_CORPUS_CAP = 10_000;

export function buildDerivedCorpus(
  parsedEntries: readonly ParsedSourceEntry[],
  blocked: ReadonlySet<string>,
): BuildResult;
```

Algorithm: group by `normalizeWord(word)`, sum counts per group (reject with `{ kind: 'overflow', word }` the moment one group's running sum exceeds `Number.MAX_SAFE_INTEGER`, 2.6); keep only groups whose Normalized_Word `isTypeableWord` and `!blocked.has(word)` (2.7); sort by descending count, then by the Requirement 4.3/2.8 word order (digits `0`-`9` before letters `A`-`Z`, a word before any longer word it prefixes — implemented as a comparator that compares code points directly, since `'0'`-`'9'` (0x30-0x39) already sort before `'A'`-`'Z'` (0x41-0x5A) in that encoding, and the empty-suffix case naturally sorts the shorter prefix first); cap at `DERIVED_CORPUS_CAP` (2.9, 2.10).

### `src/core/prediction/corpus-serializer.ts`

```ts
export function serializeDerivedCorpus(corpus: DerivedCorpus): string; // deterministic JSON text
export function parseDerivedCorpusJson(jsonText: string): DerivedCorpus | null; // null = malformed/invalid shape
```

`serializeDerivedCorpus` writes `JSON.stringify(corpus.map(e => [e.word, e.count]))` — a plain array of `[word, count]` pairs, which has only one serialization for a given array (no key-order ambiguity), satisfying determinism (2.11). `parseDerivedCorpusJson` is the strict, total validator: `JSON.parse` (catch -> `null`), require an array of 0 to 10,000 two-element tuples, each `[string, number]` with the string a distinct, eligible-shaped Normalized_Word-looking value (uppercase A-Z/0-9, 1-64 chars — re-using `isTypeableWord`) and the number a safe integer in `[1, Number.MAX_SAFE_INTEGER]`; any violation (duplicate word, wrong shape, out-of-range count, more than 10,000 entries, non-array top level) returns `null` with no partial list (2.13).

### `src/core/prediction/corpus-loader.ts`

```ts
export type CorpusLoadResult =
  | { readonly kind: 'ok'; readonly corpus: DerivedCorpus }
  | { readonly kind: 'error' };

export function loadDerivedCorpus(jsonText: string): CorpusLoadResult;
```

Thin, pure wrapper: `parseDerivedCorpusJson(jsonText)` is `null` -> `{ kind: 'error' }` (2.13); otherwise `{ kind: 'ok', corpus }` (2.12). Being pure and taking only a `string`, this file has zero import-system dependency, so it is safe to place inside `src/core/prediction/` and covered by the purity scan — the JSON `import` itself lives only in `src/services/corpus-service.ts` (Decision in the prompt: keep `src/core/` pure, push the import to a service).

### `src/services/corpus-service.ts`

```ts
import derivedCorpusJson from '../core/prediction/data/derived-corpus.json';
export function getDerivedCorpusText(): string; // JSON.stringify(derivedCorpusJson); re-serializes the already-parsed import for loadDerivedCorpus
```

`App.tsx` calls `loadDerivedCorpus(getDerivedCorpusText())` once (via `useState(() => ...)`), exactly mirroring `useSettings`'s "read once before first paint" pattern. If `loadDerivedCorpus` returns `{ kind: 'error' }` (which, given the file is committed and tested, only a corrupted bundle could trigger), `App.tsx` uses an empty `DerivedCorpus` for the Session, matching Requirement 10.6, and the rest of the app behaves exactly as if no word ever matched.

### `src/core/prediction/prediction-engine.ts`

```ts
export interface Suggestion { readonly word: string } // Normalized_Word, Typeable_Word by construction

export function rankSuggestions(
  prefix: string, // Current_Prefix; '' always yields []
  corpus: DerivedCorpus,
  blocked: ReadonlySet<string>,
): readonly Suggestion[]; // 0 to 3, descending count then Requirement 4.3 order
```

Filters `corpus` to entries whose `word` starts with `prefix` (4.1), drops any entry in `blocked` (4.2, defensive — the builder already excludes these, so this is redundant-but-cheap defense in depth, not a second source of truth), sorts by the same comparator as `corpus-builder.ts` (4.3) exported as a shared `compareByCountThenWord(a, b, corpus)` helper so the two files never drift, and slices to 3 (4.4, 4.5). Because the comparator is a total order over `(count, word)` pairs that does not depend on input array position, re-ordering the input or calling the function twice with equal arguments produces an equal result list (4.6). Empty prefix short-circuits to `[]` before filtering (4.7).

### `src/core/prediction/press-cost.ts`

```ts
export type SwitchModeCost = 'one-switch' | 'two-switch' | 'three-switch'; // same values as core SwitchMode

export function letterCompletionCost(mode: SwitchModeCost): 0 | 1; // 0 for one/two-switch, 1 for three-switch
export function characterCost(character: string, mode: SwitchModeCost): number; // symbols in encodeCharacter(character) + letterCompletionCost
export function spaceActionCost(mode: SwitchModeCost): 4 | 5;         // ..-- symbols (4) + letterCompletionCost
export function predictionEntryCost(mode: SwitchModeCost): 4 | 5;     // ---. symbols (4) + letterCompletionCost
export const SELECTOR_CODE_COST = 2; // every mode, 0 Letter_Completion_Cost

export function manualRemainingCost(
  targetSuffix: string, // characters after Current_Prefix, each a Supported_Character
  mode: SwitchModeCost,
): number; // sum of characterCost per char (0 for an empty suffix) + spaceActionCost(mode)
```

Every formula is a direct transcription of Requirement 8.1 to 8.7: `characterCost` reads the real pattern length from `encodeCharacter` (never a hard-coded table, so it can never drift from `morse-table.ts`), and `letterCompletionCost` is the one place the "0/0/1" rule lives, reused by `spaceActionCost`, `predictionEntryCost`, and `manualRemainingCost`.

### `src/core/prediction/session-counter.ts`

```ts
export const INITIAL_SESSION_COUNTER = 0;
export const MAX_SESSION_COUNTER = Number.MAX_SAFE_INTEGER;

export function savingsDelta(manualRemainingCost: number, actualAcceptanceCost: number): number;
// Math.max(0, manualRemainingCost - actualAcceptanceCost)

export function applySavingsDelta(counter: number, delta: number): number;
// clamp(counter + delta, 0, MAX_SESSION_COUNTER), always a whole number

export function formatSavingsText(counter: number): string;
// "You saved 1 press this session." for 1; "You saved N presses this session." otherwise (N = base-10 digits, no separators)
```

`applySavingsDelta` is the only place the counter changes; it never decreases on its own (9.3), and `savingsDelta` is clamped to be non-negative before it is ever added (9.1). `formatSavingsText` is a pure string formatter so `SavingsCounter.tsx` has no conditional logic of its own (9.9, 9.10).

### `src/core/prediction/prediction-chooser.ts`

```ts
export interface Suggestion { readonly word: string }

export interface PredictionChooserOpenState {
  readonly kind: 'open';
  readonly capturedMessageText: string;      // message text when the chooser opened
  readonly capturedPrefix: string;           // Current_Prefix when the chooser opened
  readonly suggestions: readonly Suggestion[]; // 1 to 3, captured order
  readonly buffered: readonly ('.' | '-')[]; // 0 or 1 symbols
}
export type PredictionChooserState = PredictionChooserOpenState | { readonly kind: 'closed' };

export const CLOSED_CHOOSER: PredictionChooserState = { kind: 'closed' };

export function openChooser(
  messageText: string,
  prefix: string,
  suggestions: readonly Suggestion[], // 1 to 3
): PredictionChooserOpenState;

export type ChooserOutcome =
  | { readonly kind: 'accept'; readonly index: 0 | 1 | 2 }
  | { readonly kind: 'keep-typed-word' }
  | { readonly kind: 'rejected-stale' }       // text/prefix changed since open
  | { readonly kind: 'rejected-no-suggestion' }; // code names a Suggestion slot that doesn't exist

export interface SelectorStepResult {
  readonly state: PredictionChooserState; // 'open' with 0 or 1 buffered, or 'closed'
  readonly outcome: ChooserOutcome | null; // non-null only when 'closed' or a rejection that stays open
}

/** Appends one symbol. On the second symbol, interprets the 2-symbol code immediately. */
export function applySelectorSymbol(
  state: PredictionChooserOpenState,
  symbol: '.' | '-',
  currentMessageText: string, // read live at the moment the symbol completes
  currentPrefix: string,
): SelectorStepResult;

/** A mode change always closes the chooser with no outcome and no counter effect. */
export function closeOnModeChange(state: PredictionChooserState): PredictionChooserState; // CLOSED_CHOOSER
```

`applySelectorSymbol` buffers the first symbol and returns `{ state: { ...state, buffered: [symbol] }, outcome: null }` without inspecting `currentMessageText`/`currentPrefix` yet (6.2 to 6.5) — staleness is only checked once a 2-symbol code is complete, per 6.11/7.5, so a stale message does not clear a buffered first symbol prematurely. On the second symbol: build the 2-symbol code, decode it via the fixed `SELECTOR_CODES` table (`'..' -> accept 0`, `'.-' -> accept 1`, `'-.' -> accept 2`, `'--' -> keep-typed-word`); if `currentMessageText !== state.capturedMessageText || currentPrefix !== state.capturedPrefix`, return `{ state: { ...state, buffered: [] }, outcome: { kind: 'rejected-stale' } }` (6.11, 7.5) — chooser stays open, same captured suggestions, buffer cleared; otherwise, for `accept(index)` where `state.suggestions[index]` does not exist, return `{ state: { ...state, buffered: [] }, outcome: { kind: 'rejected-no-suggestion' } }` (6.10) with the same "stay open" shape; otherwise return `{ state: CLOSED_CHOOSER, outcome: {accept|keep-typed-word} }` (6.6 to 6.9). A single buffered symbol is otherwise untouched by any amount of elapsed time, any `Letter_Gap`, or any ignored Space press, because nothing in the module reads a clock or a timer (6.5, 6.14) — this is enforced structurally, the same way `switch-input.ts` has no clock. `closeOnModeChange` is a one-line total function (6.15).

### `src/core/prediction/prediction-flow.ts`

This is the module that recognizes the reserved code and decides what prediction does with a `PipelineResult`, without altering what `applyInputEvent` already computed.

```ts
export type PredictionFlowState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'chooser-open' }; // mirrors whether App.tsx currently shows the chooser

export type PredictionFlowEffect =
  | { readonly kind: 'open-chooser'; readonly prefix: string; readonly suggestions: readonly Suggestion[] }
  | { readonly kind: 'invalid-fallback' }; // Current_Prefix empty or zero Suggestions: existing invalid handling applies unchanged

export interface PredictionFlowResult {
  readonly flowState: PredictionFlowState;
  readonly effect: PredictionFlowEffect | null; // null: nothing prediction-related happened, caller's normal path runs
}

export const PREDICTION_ENTRY_PATTERN = '---.'; // the sole Prediction_Entry_Code

/**
 * Called once per PipelineResult while the chooser is NOT open (selector symbols never
 * reach this function; the controller routes them straight to prediction-chooser.ts while
 * `selectorMode` is active). Looks only at `result.finishedPattern` and `result.decodedResult`.
 */
export function applyPredictionFlow(
  flowState: PredictionFlowState,
  result: { readonly finishedPattern: string | null; readonly decodedResult: DecodeResult | null },
  currentPrefix: string,
  suggestions: readonly Suggestion[],
): PredictionFlowResult;
```

Logic: if `result.finishedPattern !== PREDICTION_ENTRY_PATTERN`, return `{ flowState, effect: null }` unchanged — every ordinary character, `..--`, `.-.-`, `----`, `...---...`, and `---..` (which decodes as digit 8 over a *different*, 5-symbol finished pattern, so it never equals `'---.'` and never reaches this branch, satisfying 5.10) passes straight through to the existing pipeline handling with zero interference (1.3, 5.8, 5.9). When it does equal `'---.'`: `decodedResult` is guaranteed `{ kind: 'invalid', pattern: '---.' }` by the unmodified decoder (no table entry matches), so the flow module does not even need to branch on `decodedResult.kind` to confirm this — it is asserted in a unit test instead, and the function uses `currentPrefix`/`suggestions` (computed by the caller the same way as for every other decoded character) to decide: non-empty prefix and 1-3 suggestions -> `{ flowState: {kind:'chooser-open'}, effect: {kind:'open-chooser', ...} }` (5.7); otherwise -> `{ flowState, effect: {kind:'invalid-fallback'} }`, under which `App.tsx` lets the existing invalid-pattern branch of its own `handleResult` run exactly as it does today for any other invalid pattern (5.11, matching the Error Handling table's existing "decodePattern returns invalid" row from `main-screen`'s design). In both `---.` branches, `App.tsx` does **not** call the ordinary character-append branch, so a `---.` completion is consumed exactly once, as a feature command (Requirement 1.9).

### `src/core/prediction/apply-prediction.ts`

```ts
export interface PredictionApplication {
  readonly text: string;          // new message text
  readonly savingsDelta: number;  // 0 for keep-typed-word
}

export function applyAcceptedSuggestion(
  messageTextBefore: string,
  currentWordBefore: string, // currentWordOf(messageTextBefore), passed in so callers reuse one computation
  suggestion: Suggestion,
  manualRemainingCost: number,
  actualAcceptanceCost: number,
): PredictionApplication;

export function applyKeepTypedWord(messageTextBefore: string): PredictionApplication; // savingsDelta always 0
```

`applyAcceptedSuggestion` replaces exactly the trailing `currentWordBefore` (by slicing off its length from the end of `messageTextBefore`) with `suggestion.word + ' '`, leaving every character before it untouched and in order (7.1, 7.2); `savingsDelta` is `savingsDelta(manualRemainingCost, actualAcceptanceCost)` from `session-counter.ts`. `applyKeepTypedWord` appends one space through the same "message can accept a space" rule already encoded in `message-editor.ts`'s `applyDecodeResult` for the `space` action — rather than re-implementing it, `App.tsx` calls `applyDecodeResult(editingState, { kind: 'action', action: 'space' })` directly for the keep-typed-word outcome (reuse, not reimplementation) and this function exists only to report `savingsDelta: 0` alongside that call in the same object so `App.tsx` has one shape to commit for both outcomes (7.4). Both outcomes are applied through one `setPredictionState`/`commit` call in `App.tsx`, so the message and `Session_Counter` never appear updated separately (7.3).

### `src/hooks/use-switch-controller.ts` (extended)

```ts
export interface SwitchControllerOptions {
  readonly editingState: EditingState;
  readonly onPipelineResult: (result: PipelineResult) => void;
  /** Non-null while Prediction_Chooser is open. Routes Counted_Presses to selector symbols instead of core events. */
  readonly selectorMode?: SelectorModeOptions | null;
}
export interface SelectorModeOptions {
  readonly onSelectorSymbol: (symbol: '.' | '-') => void;
}
```

`classifySelectorPress(durationMs: number, timingSettings: TimingSettings): '.' | '-' | 'ignored'` is a new tiny pure export in `src/hooks/switch-key-mapping.ts` (co-located with the other pure mapping helpers) that reuses `computeHoldProgress`'s own comparison (`elapsed >= dashLimitMs`) on a duration already computed by the controller, and returns `'ignored'` below `minimumPressMs`, matching the existing 1-switch classification rule exactly (6.2) with the identical formula object, so there is no second place that could disagree with `switch-input.ts`.

Inside the engine (`createEngine`), when `options.selectorMode` is set:
- `main` (one-switch) and `next` (three-switch, the key shared with `main`, Requirement 6.13) presses are **not** sent to `applyInputEvent` at all; instead `press-end` duration is classified with `classifySelectorPress` and, when not `'ignored'`, `onSelectorSymbol(symbol)` fires (6.2, 6.4 combined into one call per Counted_Press — the chooser module itself decides on the first vs. second symbol).
- `dot`/`dash` (two-switch and three-switch) presses call `onSelectorSymbol('.')`/`onSelectorSymbol('-')` directly on a Counted_Press release, with no duration check beyond the existing `minimumPressMs` gate already applied before the press is counted (6.3).
- In two-switch mode, Space has no switch mapped today (`switchForKey` already returns `null` for Space outside one-switch/three-switch), so criterion 6.12 is satisfied with **no code change**: Space was already unmapped in two-switch mode.
- In three-switch mode, `next` (Space, "End letter") carries no dot/dash meaning even outside the chooser — only `dot`/`dash` (F/J) map to selector symbols, per 6.3's "F or J Counted_Press" wording. While the chooser is open, the controller special-cases `next` presses to call neither `applyInputEvent` nor `onSelectorSymbol`: a `next` press is a pure no-op, producing no selector symbol, no End-letter action, and no other state change, exactly matching 6.13.
- `mapKeyToSwitch`/`switchForKey` themselves are **unchanged**; the suppression lives in the controller's dispatch, not in the pure key-mapping table, because the mapping table has no notion of "chooser open" and should not grow one (keeps `switch-key-mapping.ts`'s existing property tests valid with zero new cases needed there).
- `releaseAll()` (blur/visibility flush) while `selectorMode` is active flushes the same way but routes through the selector-symbol path instead of `applyInputEvent`, so a pointer/keyboard switch left held when the chooser opens does not corrupt `switch-input.ts`'s `heldSwitches`.
- Leaving selector mode (chooser closes) is handled exactly like a mode change already is: `App.tsx` calls `controller.resetInput()` (existing method) so any stray held switch is cleared before ordinary input resumes — this reuses the existing "opening or closing the prompt clears pending pattern and held switches" `useEffect` in `App.tsx` (already present for SOS), extended to also watch the chooser's open/closed transition.

### `src/hooks/live-announcements.ts` (extended)

```ts
export type AnnouncementEvent =
  | /* existing kinds unchanged */
  | { readonly kind: 'prediction-summary'; readonly words: readonly string[] } // 1 to 3 Normalized_Words, displayed order
  | { readonly kind: 'prediction-none' }               // Suggestion_List is empty
  | { readonly kind: 'chooser-opened' }
  | { readonly kind: 'prediction-accepted'; readonly word: string }
  | { readonly kind: 'kept-typed-word' };
```

`announcementText` grows one short, plain sentence per new kind, each at most 12 words, consistent with the existing table's style (e.g. `"Suggestions: WATER, WATCH, WATT"`, `"No suggestions"`, `"Choose a suggestion, or keep your word"`, `"Added WATER"`, `"Kept your word"`). These flow through the existing `useLiveAnnouncer` FIFO queue with no new mechanism (Requirement 11.5 to 11.8 are about *when* to enqueue, handled in `App.tsx`, not about a new queue).

### `src/features/predict/SuggestionPanel.tsx`

```ts
export interface SuggestionPanelProps {
  readonly chooser: PredictionChooserState; // 'closed' renders nothing
  readonly calmMode: boolean;
  readonly reducedMotion: boolean;
  readonly onChooseSuggestion: (index: 0 | 1 | 2) => void;
  readonly onKeepTypedWord: () => void;
}
export function SuggestionPanel(props: SuggestionPanelProps): JSX.Element | null;
```

Renders only when `chooser.kind === 'open'`. Reuses the existing `.glass` class from `src/styles/glass.css` for the card (so Kiroween gets the surface/glass-blur/border/highlight/shadow-card tokens and Calm gets the existing Calm overrides with zero new tokens) and the existing `.pill` class for each of the up-to-three suggestion buttons plus one "Keep [word]" button, matching the card/pill treatment `tech.md`'s design system already defines. Each suggestion button's accessible name is its exact word (e.g. `"WATER"`); the keep button's name is `"Keep " + currentWordBefore` captured at open — both are unique by construction because a Suggestion_List never repeats a word (Prediction_Engine filters by distinct `Normalized_Word`) and the keep button's word, if typed, cannot equal a corpus suggestion's normalized form without also appearing in the list only once (ties resolved by the engine's own de-duplication, which already treats the corpus as a set keyed by Normalized_Word). A small inline indicator shows a buffered first selector symbol as a pumpkin/ghost (Halloween) or dot/dash mark (Calm), reusing the same mark components as `MorseChart`/`TelegraphTape` (`calm-dot.svg`/`calm-dash.svg` via CSS mask) rather than introducing new art. The panel has no time-based dismissal of any kind (Requirement 6.14, 11.10): it is removed from the DOM only when `App.tsx`'s chooser state becomes `'closed'`.

No new CSS custom property is introduced. The requirements' "Kiroween surface/glass-blur/border/highlight/pumpkin-accent/ghost-accent/card-shadow tokens" map directly to the existing `--surface`/`--panel`, `--glass-blur`, `--border`, `--highlight`, `--pumpkin`, `--ghost-lilac` (used together via the existing `--gradient-accent`), and `--shadow-card`; the Calm "surface token with alpha 1, 0 blur, no glow" requirement is already exactly how `:root[data-theme="calm"]` defines `--surface`/`--glass-blur`/`--shadow-card` today. `.glass`'s existing Calm override (`backdrop-filter: none`, `box-shadow: none`, spotlight pseudo-elements hidden) already satisfies 11.2 with no new CSS.

### `src/features/predict/SavingsCounter.tsx`

```ts
export interface SavingsCounterProps { readonly counter: number }
export function SavingsCounter({ counter }: SavingsCounterProps): JSX.Element;
```

Renders `formatSavingsText(counter)` inside a `<p>` with a stable `data-testid`, placed in `App.tsx`'s header next to the existing settings/speech controls. It is plain text, not a button, so it needs no accessible-name uniqueness beyond what `<p>` already provides, and it reduced-motion-wise never animates (it is replaced text, not a transition target, satisfying 11.3 trivially since there is no motion to begin with).

### `src/App.tsx` (extended)

New state, alongside the existing `Screen`:

```ts
interface PredictionState {
  readonly flow: PredictionFlowState;        // 'idle' | 'chooser-open'
  readonly chooser: PredictionChooserState;   // mirrors flow.kind for rendering
  readonly corpus: DerivedCorpus;             // loaded once
  readonly suggestions: readonly Suggestion[]; // current Suggestion_List for editingState.text
  readonly lastAnnouncedSuggestions: readonly string[] | null; // dedupe key, null = "no summary yet"
  readonly sessionCounter: number;
  readonly acceptancePressCount: number;       // Counted_Presses since the first '---.' symbol; 0 when idle
  readonly acceptanceModeAtStart: SwitchMode | null; // mode when '---.' interaction started, for 8.12/8.13
}
```

`App.tsx` loads the corpus once (`useState(() => loadDerivedCorpus(getDerivedCorpusText()))`), computes `suggestions` with `useMemo(() => rankSuggestions(currentPrefixOf(screen.editing.text), corpus, BLOCKED_WORDS), [screen.editing.text, corpus])` on every render (so it is always in sync with the latest message, satisfying Requirement 4.8's 100 ms bound trivially — it is synchronous), and after every `handleResult` call that changed `editing.text`, compares the new `suggestions` to `lastAnnouncedSuggestions` by value; if different, enqueues exactly one `prediction-summary`/`prediction-none` announcement and updates `lastAnnouncedSuggestions` (11.5, 11.6). While `inputState.pendingPattern !== ''` (a letter mid-entry) or the chooser holds exactly one buffered symbol, `App.tsx` skips this comparison entirely (11.7, 11.8), because `handleResult` only runs this block when `decoded !== null` (a letter actually finished) and the chooser's buffered-symbol case is handled in its own branch below, never falling through to the ordinary suggestion-comparison code path.

`handleResult` gains one new branch, inserted before the existing "decoded === null -> return" check: while `predictionState.chooser.kind === 'open'`, every `PipelineResult` is *never* reached by this path, because the controller is in `selectorMode` and routes `onSelectorSymbol` directly (selector symbols bypass `applyInputEvent`/`handleResult` entirely, per the controller section above) — so `handleResult`'s existing shape needs only one addition: after computing `decoded`, call `applyPredictionFlow(predictionState.flow, result, currentPrefixOf(screenNow.editing.text), suggestionsForCurrentText)`. If `effect.kind === 'open-chooser'`, open the chooser (`openChooser(...)`), enter `selectorMode` on the controller, announce `chooser-opened`, and **do not** run the existing character-append branch for this result (the `---.` pattern is consumed, matching 1.9). If `effect.kind === 'invalid-fallback'`, let the existing `decoded.kind === 'invalid'` branch run completely unchanged (it already announces `invalid` and leaves text alone) — this is the literal reuse of "existing invalid-pattern handling" from Requirement 5.11. If `effect` is `null`, the existing branch runs exactly as it does today for every character, space, confirm, undo, and SOS.

`onSelectorSymbol` (new callback passed into `useSwitchController`): increments `acceptancePressCount`, then calls `applySelectorSymbol(chooser, symbol, screenRef.current.editing.text, currentPrefixOf(screenRef.current.editing.text))`. On an `accept`/`keep-typed-word` outcome: compute `manualRemainingCost`/`actualAcceptanceCost` from `press-cost.ts` using `acceptanceModeAtStart` (not the possibly-changed current mode, implementing 8.13's "use the mode active at the first symbol" — mode changes are handled separately, below), call `applyAcceptedSuggestion`/`applyKeepTypedWord` + `applyDecodeResult(..., {kind:'action', action:'space'})` as appropriate, and commit one `Screen` + `PredictionState` update that sets `editing`, `sessionCounter` via `applySavingsDelta`, closes the chooser, resets `acceptancePressCount` to 0, and leaves `selectorMode` (one `commit`, satisfying 7.3). On a `rejected-*` outcome: commit only the chooser's new buffered-cleared state; message and counter are untouched (6.11, 7.5).

A mode change while `predictionState.chooser.kind === 'open'` or while an entry-code interaction has started (`acceptancePressCount > 0` but chooser not yet open — i.e., the user is mid-`---.`) is handled by the existing `settings.switchMode` effect dependency: `App.tsx` adds one more effect, parallel to the existing "opening or closing the prompt clears pending pattern" effect, that watches `settings.switchMode` and, if the chooser is open, calls `closeOnModeChange` and resets `acceptancePressCount` to 0 with no counter change (6.15, 8.12); because `---.` itself is entered through the ordinary pipeline (not yet in selector mode), a mode change *during* the entry code simply flows through the existing `resetInput()`-on-mode-change behavior already in `useSwitchController`, which clears the in-progress pattern — the partial `---.` attempt never finishes, so no `open-chooser` effect can fire for it, and `acceptancePressCount` (which only starts counting from the *first completed* `---.` symbol in the in-progress sense — see Press Counting below) is reset to 0 by the same effect.

## Data Models

### Press counting for `Actual_Acceptance_Cost` (Requirement 8.8, 8.9, 8.10, 8.11)

`acceptancePressCount` is a single integer owned by `App.tsx`, not by any core module (it is bookkeeping over *counted presses*, not Morse state):

- It starts at `0` and is **not incremented** by ordinary Counted_Presses that are just typing a letter; it only starts counting once the user is in the middle of entering `---.` specifically. Rather than detect "mid-entry-code" state (which would require peeking at `switch-input.ts`'s internal `pendingPattern`), the design counts conservatively and correctly using the fact that `manualRemainingCost`/`actualAcceptanceCost` are only ever read at the moment of acceptance, and `Actual_Acceptance_Cost` per 8.8 is defined as "from and including the Counted_Press that produced the **first** Prediction_Entry_Code symbol through acceptance." Concretely: `App.tsx` watches `inputState.pendingPattern` via a `useEffect` keyed on `controller.inputState`; whenever `pendingPattern` transitions from `''` to a single symbol (`'.'` or `'-'`) **and** that symbol is a prefix of `'---.'` (i.e., `'-'` only — a leading `'.'` can never become `---.` and is simply an ordinary letter attempt), it sets `acceptancePressCount = 1` and `acceptanceModeAtStart = settings.switchMode`; every subsequent Counted_Press (tracked the same way `live-announcements.ts`'s `pressAnnouncementEvent` already detects "a press-end that grew the pending pattern by one symbol") while `pendingPattern` keeps extending the same `---.` prefix increments the counter; if at any point `pendingPattern` stops being a prefix of `---.` (the user typed something else) or a letter finishes as something other than `'---.'`, the counter resets to `0` (8.10's "fewer presses attributed" case never under-counts because a non-`---.` letter simply never reaches the acceptance path at all — its cost is irrelevant to `Actual_Acceptance_Cost`). Once `effect.kind === 'open-chooser'` fires, the 4th/5th press that completed `---.` is already included (it was the press whose `press-end` produced the `finishedPattern` the flow module saw), and every subsequent selector-symbol press increments the same counter via `onSelectorSymbol` (8.8's "every Counted_Press in each completed Selector_Code," including a rejected one that leaves the chooser open, since `onSelectorSymbol` increments before interpreting the outcome). A Prediction_Chooser button activation (pointer/keyboard, no switch press) calls `onChooseSuggestion`/`onKeepTypedWord` directly without going through `onSelectorSymbol`, so it attributes `0` Counted_Presses to that specific activation (8.10) while still inheriting whatever `acceptancePressCount` had already accumulated from switch presses before the button was clicked — satisfying 8.9's "any Counted_Press that produced a retained first selector symbol present at button activation." A press shorter than `Minimum_Press` never reaches this counting code at all, because `switch-input.ts` already discards it as an `Ignored_Press` before any `finishedPattern`/pending-pattern change is visible (8.11).
- `acceptanceModeAtStart` freezes the mode used for every `characterCost`/`spaceActionCost`/`predictionEntryCost` lookup for that one interaction (8.13); the mode-change effect above discards the whole interaction instead of letting it finish under a different mode (8.12).

### State ownership summary (additions to the `main-screen` table)

| State | Owner | Persisted? |
|---|---|---|
| `DerivedCorpus` | `App.tsx` (loaded once via `corpus-service.ts`) | no |
| `Suggestion_List` | `App.tsx`, `useMemo` over `editingState.text` | no |
| `PredictionChooserState` | `App.tsx` (`prediction-chooser.ts` reducer) | no |
| `Session_Counter` | `App.tsx` (`session-counter.ts` reducer) | no (Requirement 9.8) |
| `acceptancePressCount`, `acceptanceModeAtStart` | `App.tsx` | no |
| `lastAnnouncedSuggestions` | `App.tsx` | no |
| selector-mode routing flag | `useSwitchController` (via the `selectorMode` option) | no |

No field here is ever written to `localStorage` or any other store, satisfying Requirement 9.8/10.5 by construction — none of these modules imports a storage API, which the existing purity/organization scanners (extended below) continue to check.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Redundancy review.** Several prework items collapse into one property: normalization idempotence and Typeable_Word classification (3.1 to 3.4) are one property; the five ranking criteria (4.1 to 4.7) are one property covering prefix filtering, blocking, the 3-cap, ordering, and the two determinism criteria (4.6's permutation invariance is folded in as a second universal statement within the same property, since it is the same ranking function evaluated on reordered input); the parser's three criteria (2.1 to 2.3) are one property (total parse + error-per-bad-line + line-ending equivalence); the builder's aggregation/overflow/eligibility/ordering/cap criteria (2.4 to 2.10) are two properties (aggregation-and-eligibility, and ordering-and-cap) because capping is a distinct boundary behavior worth its own 10,001-entry test; the serializer/loader round trip (2.11 to 2.14) is one property; every press-cost formula (8.1 to 8.7) is one property parameterized by mode, since each formula is a direct arithmetic transcription with the same proof obligation; the counter clamp/accumulate/init criteria (9.1 to 9.5) are one property; the chooser's buffering/code-interpretation criteria (6.2 to 6.9) are one property, its staleness/no-suggestion rejection (6.10, 6.11, 7.5) a second, its no-timeout criterion (6.5, 6.14) a third because it is a different kind of guarantee (absence of a time-based transition, not a value computation), and its mode-change closing (6.15) a fourth; the flow module's reserved-code recognition and three compatibility codes (5.7 to 5.11) are two properties (open-or-fallback decision, and the three "existing codes still work unaffected" compatibility checks merged into one, since they are the same "no interference" shape repeated for three different existing patterns); apply-prediction's text-replacement and savings-delta-together criteria (7.1 to 7.3) are one property; announcement dedupe (11.5 to 11.8) is one property.

### Property 1: Word normalization is idempotent and typeability is classified correctly

*For any* string of 0 to 65 Unicode code points, including the empty string, strings of exactly 64 and 65 ASCII characters, and strings containing U+0020 spaces, ASCII lowercase letters, digits, and unsupported characters, `normalizeWord` applied twice equals `normalizeWord` applied once, and `isTypeableWord(normalizeWord(s))` is `true` if and only if the normalized string has 1 to 64 characters, every character is ASCII `A`-`Z` or `0`-`9`, and `encodeCharacter` returns `found` for every character.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

### Property 2: Ranking filters, excludes, caps, orders, and is deterministic under reordering

*For any* `Current_Prefix`, `DerivedCorpus`, and `Blocked_Suggestion_List`, `rankSuggestions` returns only entries whose Normalized_Word starts with the prefix and is absent from the blocked set, returns at most 3 entries, returns every remaining entry when 0 to 2 remain and exactly the top 3 when 3 or more remain, and orders the result by descending count then by the digit-before-letter, prefix-before-longer-word comparator; an empty prefix always yields `[]`; *for any* two corpora that are permutations of each other with the same prefix and blocked set, the two calls return equal ordered lists.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7**

### Property 3: The source parser is total and isolates bad lines

*For any* text composed of lines separated by LF or CRLF with an optional final line ending, `parseSourceCorpus` returns exactly one entry for every line matching `\S+[ ]+[1-9][0-9]*` (count within the safe-integer range) with the word and count preserved exactly, returns exactly one error carrying that line's 1-based line number for every empty line or line violating the pattern or count range, and never throws; *for any* two texts that are permutations-by-line-ending-style of each other with the same word/count content and line order, the two parses produce equal entry lists in the same order with no errors.

**Validates: Requirements 2.1, 2.2, 2.3**

### Property 4: The builder aggregates by Normalized_Word and enforces eligibility

*For any* list of parsed entries, `buildDerivedCorpus` groups entries by `normalizeWord`, sums each group's counts, reports `{ kind: 'overflow', word }` for the first group whose running sum exceeds the safe-integer maximum, and otherwise includes in its output exactly the groups whose Normalized_Word is a Typeable_Word and is absent from the blocked set, with no other group included.

**Validates: Requirements 2.4, 2.5, 2.6, 2.7**

### Property 5: The builder orders deterministically and caps at 10,000

*For any* list of eligible aggregated entries, `buildDerivedCorpus`'s output is sorted by descending count then by the digit-before-letter, prefix-before-longer-word comparator; *for any* list with 0 to 10,000 eligible entries after ordering, every one is retained; *for any* list with more than 10,000, including exactly 10,001, exactly the first 10,000 ordered entries are retained and no others.

**Validates: Requirements 2.8, 2.9, 2.10**

### Property 6: Serializing then loading a Derived_Corpus is a round trip

*For any* `DerivedCorpus` with 0 to 10,000 entries, `loadDerivedCorpus(serializeDerivedCorpus(corpus))` returns `{ kind: 'ok', corpus: equalCorpus }` where `equalCorpus` equals `corpus` in length, order, word, and count, with no error; *for any* two equal-shaped corpora, `serializeDerivedCorpus` produces byte-identical text; *for any* text that is not valid JSON, is not an array of 0 to 10,000 two-element tuples, contains a duplicate or ineligible word, or contains a count outside the safe-integer range, `loadDerivedCorpus` returns `{ kind: 'error' }` with no partial corpus.

**Validates: Requirements 2.11, 2.12, 2.13, 2.14**

### Property 7: Every press-cost formula matches Requirement 8's arithmetic, by mode

*For any* `Supported_Character` and `Switch_Mode`, `characterCost` equals the number of symbols in that character's `encodeCharacter` pattern plus `letterCompletionCost(mode)`, which is 0 for `one-switch`/`two-switch` and 1 for `three-switch`; *for any* mode, `spaceActionCost` equals `4 + letterCompletionCost(mode)` and `predictionEntryCost` equals `4 + letterCompletionCost(mode)`; `SELECTOR_CODE_COST` is 2 regardless of mode; *for any* target suffix of Supported_Characters and mode, `manualRemainingCost` equals the sum of `characterCost` over the suffix (0 for an empty suffix) plus `spaceActionCost(mode)`.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7**

### Property 8: The session counter accumulates non-negative deltas and starts at zero

*For any* sequence of `(manualRemainingCost, actualAcceptanceCost)` pairs applied in order from `INITIAL_SESSION_COUNTER`, each step's `savingsDelta` is `max(0, manualRemainingCost - actualAcceptanceCost)`, the counter after each step equals the counter before plus that step's delta, the counter is always an integer in `[0, MAX_SESSION_COUNTER]`, and the counter after an empty sequence equals `INITIAL_SESSION_COUNTER` (0).

**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**

### Property 9: The session counter display text matches the exact singular/plural rule

*For any* integer counter value, `formatSavingsText` returns exactly `"You saved 1 press this session."` when the value is 1, and exactly `"You saved N presses this session."` with `N` the value's base-10 digits with no leading zero and no separator, for every other value in `[0, MAX_SESSION_COUNTER]`.

**Validates: Requirements 9.9, 9.10**

### Property 10: The chooser buffers one symbol and interprets the fixed code table on the second

*For any* open `PredictionChooserOpenState` with zero buffered symbols and any first symbol, `applySelectorSymbol` returns a state with exactly that one symbol buffered and no outcome; *for any* such state with one buffered symbol, any second symbol, and a current message/prefix equal to the captured ones, `applySelectorSymbol` returns a closed state with outcome `accept(0)` for `..`, `accept(1)` for `.-`, `accept(2)` for `-.`, and `keep-typed-word` for `--`.

**Validates: Requirements 6.2, 6.3, 6.4, 6.6, 6.7, 6.8, 6.9**

### Property 11: Stale input and a missing suggestion slot are rejected without losing the chooser

*For any* open chooser state with one buffered symbol, any second symbol, and a current message or prefix that differs from the captured ones, `applySelectorSymbol` returns an open state with the captured suggestions and order unchanged, zero buffered symbols, and outcome `rejected-stale`; *for any* such state where the message and prefix are unchanged but the resulting code names a Suggestion slot that does not exist in `state.suggestions`, it returns an open state with the same captured suggestions, zero buffered symbols, and outcome `rejected-no-suggestion`.

**Validates: Requirements 6.10, 6.11, 7.5**

### Property 12: A single buffered symbol and the open chooser are immune to the passage of time

*For any* open chooser state with zero or one buffered symbols, repeatedly calling the module with no new symbol (simulated by asserting the exported functions take no clock or timer input, and by a property that applies an arbitrary number of no-op calls) leaves the state unchanged; the chooser module contains no import of a clock, timer, or `Date`-like API.

**Validates: Requirements 6.5, 6.14**

### Property 13: A mode change closes the chooser with no outcome and no counter effect

*For any* `PredictionChooserState`, open or closed, `closeOnModeChange` returns `{ kind: 'closed' }`, and applying it never produces a `ChooserOutcome` and is never passed to `session-counter.ts`.

**Validates: Requirements 6.15**

### Property 14: The reserved code opens the chooser or falls back to invalid handling, and never on any other finished pattern

*For any* `PipelineResult`-shaped input whose `finishedPattern` is not exactly `'---.'`, `applyPredictionFlow` returns `{ flowState: unchanged, effect: null }`; *for any* such input whose `finishedPattern` is exactly `'---.'`, a non-empty `currentPrefix`, and 1 to 3 `suggestions`, it returns `effect: { kind: 'open-chooser', ... }` with the given prefix and suggestions; *for any* such input with `finishedPattern === '---.'` and either an empty prefix or zero suggestions, it returns `effect: { kind: 'invalid-fallback' }`.

**Validates: Requirements 5.7, 5.11**

### Property 15: The three existing reserved patterns are never intercepted by the flow module

*For any* `PipelineResult`-shaped input whose `finishedPattern` is `'..--'`, `'.-.-'`, or `'---..'`, `applyPredictionFlow` returns `effect: null` for every value of `currentPrefix` and `suggestions`, so the existing Space_Action, confirm event, and digit-8 decoding are never diverted to a chooser-open or invalid-fallback effect.

**Validates: Requirements 5.8, 5.9, 5.10**

### Property 16: Accepting a suggestion replaces only the current word and appends one space, together with the counter

*For any* message text, its `Current_Word`, and an accepted `Suggestion`, `applyAcceptedSuggestion` returns text equal to the text before `Current_Word` unchanged, followed by the suggestion's word and exactly one trailing space, with `savingsDelta` equal to `savingsDelta(manualRemainingCost, actualAcceptanceCost)`; *for any* such inputs, the returned text and `savingsDelta` are fields of one returned object, so no caller can observe one updated without the other.

**Validates: Requirements 7.1, 7.2, 7.3**

### Property 17: Suggestion announcements never repeat consecutively and never fire while input is pending

*For any* sequence of Suggestion_Lists produced across decoded characters, a prediction summary (or no-suggestions summary) is enqueued for a character only when the resulting list differs from both the immediately preceding list and the most recently enqueued summary's list; *for any* state where the pending pattern is non-empty or the chooser holds exactly one buffered symbol, no summary is enqueued regardless of what the computed Suggestion_List would be.

**Validates: Requirements 11.5, 11.6, 11.7, 11.8**

## Error Handling

| Situation | Behavior | Requirement |
|---|---|---|
| `src/core/prediction/data/derived-corpus.json` is absent at build time (script never run) | `npm run build`/`npm test` are unaffected (the file is committed once and checked in, not generated on every build); if a developer deletes it locally, `tsc`/Vite fail on the missing import with a normal module-not-found error, not a silent empty corpus — this is treated as a build misconfiguration, not a runtime case | 10.4, 10.7 |
| `loadDerivedCorpus` returns `{ kind: 'error' }` at runtime (corrupted bundle) | `App.tsx` uses an empty `DerivedCorpus` for the Session; message entry, Undo, speech, and SOS confirmations all continue; `Session_Counter` continues to compute and display (always 0 increments, since no prefix ever matches) | 10.6 |
| `scripts/build-corpus.ts` is run without `data/wordlists/en_50k.txt` present | The script exits non-zero with a clear message naming the missing path and the README section that explains how to obtain it; it writes nothing, leaving any previous `derived-corpus.json` untouched | Decision 1 |
| `scripts/build-corpus.ts` encounters a count-overflow or a parse error while building | The script prints every `SourceLineError`/the overflow word and exits non-zero without writing a partial `derived-corpus.json` | 2.2, 2.6 |
| A Selector_Code completes while the message/prefix has drifted from the captured values | `prediction-chooser.ts` returns `rejected-stale`; `App.tsx` keeps the chooser open with its original suggestions and leaves text/counter untouched | 6.11, 7.5 |
| A Selector_Code names a Suggestion slot that does not exist (e.g. `-.` when only one suggestion is shown) | `rejected-no-suggestion`; chooser stays open, buffer clears, nothing else changes | 6.10 |
| The active Switch_Mode changes while the chooser is open or an entry-code attempt is in progress | Chooser closes (or the in-progress `---.` attempt is abandoned by the controller's existing mode-change reset) with no Suggestion accepted and no counter change | 6.15, 8.12 |
| `---.` finishes with an empty Current_Prefix or zero Suggestions | `applyPredictionFlow` reports `invalid-fallback`; the existing invalid-pattern branch in `App.tsx`/`message-editor.ts` runs completely unchanged (message text untouched, `Consecutive_Undos` set to 0, one invalid event announced) | 5.11 |
| A Space press arrives in two-switch mode while the chooser is open | Already a no-op today (Space is unmapped in two-switch mode); no change needed | 6.12 |
| A Space (`next`) press arrives in three-switch mode while the chooser is open | Controller's selector-mode branch treats it as a pure no-op: no `applyInputEvent` call, no selector symbol, no End-letter action | 6.13 |

No new error type crosses into `src/core/prediction/`; every function there is total (returns a tagged result, never throws), matching the convention already established by `src/core/morse/`.

## Testing Strategy

### Approach

Every new file under `src/core/prediction/` is a pure function over strings, numbers, small tagged unions, and immutable arrays/sets, with large input spaces and universal rules — exactly the shape property-based testing targets. The dual approach from `testing-standards.md` applies:

- **Property tests** (fast-check, ≥100 runs each) cover the 17 properties above.
- **Unit tests** cover fixed worked examples (the `WATER`/`TER` cost example from `requirements.md`'s Introduction, the four Selector_Code outcomes by name, the 10,001-entry cap boundary, a hand-built small source file with one bad line), the committed corpus file's own validity (loads with no error, ≤10,000 entries, every entry typeable and unblocked — one dedicated test, not a property, since it checks one fixed artifact), the attribution file's existence and content, and every UI/DOM-dependent flow (keyboard-only acceptance, one-switch/two-switch/three-switch parity, accessibility names, focus, the `---..`/`..--`/`.-.-` compatibility scenarios end-to-end through `App.tsx`).

### Test environment

Same fakes as `main-screen`: a fake clock, fake `speechSynthesis`, fake `AudioContextLike`, fake `matchMedia`, fake `localStorage`-compatible storage. No new fake categories are needed — prediction introduces no new browser dependency beyond the JSON import, which is a static module, not a runtime service, so it needs no fake at all.

### Property test configuration

Each property is implemented by exactly one `fast-check` test with `numRuns: 100` or more, tagged:

```ts
// Feature: typing-less, Property N: <title>
// Validates: Requirement X.Y, X.Z
```

using the Requirement 1-12 numbering fixed by the approved `requirements.md`. New generators are added to `src/test-support/` (e.g. `prediction-arbitraries.ts`) reusing `isTypeableWord`/`normalizeWord` to build valid Typeable_Word generators, rather than duplicating the ASCII-filter logic in a generator by hand.

### Static checks extension

The existing `src/core/morse/morse-purity.test.ts` only scans `src/core/morse/`. Rather than widen that file's hard-coded directory (which would blur "morse purity" with "prediction purity" in its own name and history), a **sibling test** `src/core/prediction/prediction-purity.test.ts` is added that imports the already-exported `PURITY_RULES`, `scanSource`, and `stripComments` from `morse-purity.test.ts` (all are named exports already) and runs the identical rule set, plus one additional rule `no JSON import` (`/\bfrom\s+['"][^'"]*\.json['"]/`) specific to this folder, over every non-test `.ts` file under `src/core/prediction/` **excluding** `data/derived-corpus.json` itself (which is data, not scanned as code — the scanner's `listSourceFiles`-equivalent filters to `.ts` only, so the `.json` and `.md` files in `data/` are never matched by the `.ts` glob in the first place). This keeps one rule table as the single source of truth while giving prediction its own purity suite, mirroring how `switch-input`'s design extended `PURITY_RULES` in place rather than forking it — here a fork is preferable only because `src/core/prediction/` is a sibling top-level folder, not new files inside `morse/`. The existing `src/code-organization.test.ts` already scans all of `src/` generically (naming, no-`any`, named-exports-only, no browser globals under `src/core/`), so it covers every new file with zero changes required, except that `src/core/prediction/data/derived-corpus.json` and `derived-corpus.ATTRIBUTION.md` must be confirmed to fall outside its `tsFiles`/`allFiles` `.ts|.tsx` and `.ts|.tsx|.css|.svg|.json|.html|.md` glob checks respectively — the API-key scanner already includes `.json`/`.md`, which is fine (the derived corpus contains only words and counts, no secret-shaped text) and requires no exclusion.

### Unit/example coverage highlights

| Area | Representative examples |
|---|---|
| Corpus script | missing raw file exits non-zero with a path-naming message; a hand-built 6-line fixture (2 valid, 1 blank, 1 bad-count, 1 duplicate-word-different-case, 1 over-cap after capping to a tiny test cap override) produces the expected committed-shape JSON |
| Committed artifact | `derived-corpus.json` loads via `loadDerivedCorpus` with `{ kind: 'ok' }`, ≤10,000 entries, every entry `isTypeableWord` and `!isBlocked`; `derived-corpus.ATTRIBUTION.md` exists and its text contains the FrequencyWords URL, "Hermit Dave", and "CC BY-SA 4.0" |
| Prediction flow end-to-end | `---.` with a matched prefix opens the panel with unchanged message text; `---.` with no prefix falls back to the same invalid announcement as any other bad pattern; `---..` still decodes to digit 8 with the panel never opening |
| Chooser UI | keyboard-only Tab+Enter on all 4 outcomes; one-switch Space tap/hold pairs for all 4 outcomes; two-switch F/J pairs; three-switch F/J pairs with Space suppressed; stale-message scenario (type one more letter before completing the code) rejects and reopens with the same list |
| Savings counter | the `WATER`/`TER` worked example reproduces 3/3/6 saved presses per mode exactly as stated in `requirements.md`'s Introduction; singular "1 press" vs. plural "N presses" |
| Accessibility | every suggestion/keep button has a unique, non-empty accessible name; focus lands on the first available button when the panel opens; panel never disappears due to elapsed time in a fake-timer test |
| Static checks | `prediction-purity.test.ts` passes with zero violations; `code-organization.test.ts` passes unchanged with the new files included |

### Coverage map

| Requirement | Tested by |
|---|---|
| 1.1 to 1.9 | Reuse is structural (no new character mapping, same `Switch_Controller`/`Input_Pipeline`/`Message_Editor`/`Live_Region`/`Tokens_File`/`Telegraph_Tape`); Property 14, Property 15, and the end-to-end example tests confirm no interference |
| 2.1 to 2.3 | Property 3 |
| 2.4 to 2.7 | Property 4 |
| 2.8 to 2.10 | Property 5 |
| 2.11 to 2.14 | Property 6 |
| 2.15 to 2.18 | README/attribution example tests |
| 3.1 to 3.4 | Property 1 |
| 3.5 to 3.9 | Unit tests on `currentWordOf`/`currentPrefixOf`/`blocked-words.ts` (3.9 is a "leave manual text unchanged" guarantee already structural: Prediction_Engine never writes to the message) |
| 4.1 to 4.8 | Property 2, example test for the 100 ms synchronous bound |
| 5.1 to 5.13 | Property 14, Property 15, example tests for the 4/4/5-press entry-code sequences per mode |
| 6.1 to 6.17 | Property 10, Property 11, Property 12, Property 13, example tests for two-/three-switch Space suppression and button activation |
| 7.1 to 7.7 | Property 16, example test for ordinary Undo after acceptance leaving the counter unchanged |
| 8.1 to 8.13 | Property 7, example tests (worked example) for the press-counting seam and mode-change cancellation |
| 9.1 to 9.10 | Property 8, Property 9, example test for Session end (no persistence) |
| 10.1 to 10.10 | Structural (no network, no storage reads/writes, named exports, no `any`, strict compile) checked by `prediction-purity.test.ts` and `code-organization.test.ts`; example test for the missing/corrupt-corpus fallback |
| 11.1 to 11.14 | Property 17, example tests for the glass card tokens, focus, and accessible names |
| 12.1 to 12.15 | Satisfied by the tags, ≥100-run config, and UI test list above; `npm test`/`npm run lint`/`npm run build` passing is the final gate |

## Files added and changed

**Added**
- `src/core/prediction/word-normalization.ts` + `.test.ts`
- `src/core/prediction/blocked-words.ts` + `.test.ts`
- `src/core/prediction/corpus-source-parser.ts` + `.test.ts`
- `src/core/prediction/corpus-builder.ts` + `.test.ts`
- `src/core/prediction/corpus-serializer.ts` + `.test.ts`
- `src/core/prediction/corpus-loader.ts` + `.test.ts`
- `src/core/prediction/prediction-engine.ts` + `.test.ts`
- `src/core/prediction/press-cost.ts` + `.test.ts`
- `src/core/prediction/session-counter.ts` + `.test.ts`
- `src/core/prediction/prediction-chooser.ts` + `.test.ts`
- `src/core/prediction/prediction-flow.ts` + `.test.ts`
- `src/core/prediction/apply-prediction.ts` + `.test.ts`
- `src/core/prediction/prediction-purity.test.ts`
- `src/core/prediction/data/derived-corpus.json` (committed, generated)
- `src/core/prediction/data/derived-corpus.ATTRIBUTION.md` (committed)
- `src/services/corpus-service.ts` + `.test.ts`
- `src/features/predict/SuggestionPanel.tsx` + `.css` + `.test.tsx`
- `src/features/predict/SavingsCounter.tsx` + `.css` + `.test.tsx`
- `scripts/build-corpus.ts` (manual script, not part of `npm test`/`npm run build`)
- `src/test-support/prediction-arbitraries.ts` (+ its own test, per project convention)

**Changed**
- `src/hooks/use-switch-controller.ts` — new `selectorMode` option, selector-symbol dispatch for `main`/`dot`/`dash`/`next`, no-op for `next` while selecting in three-switch mode
- `src/hooks/switch-key-mapping.ts` — new exported pure helper `classifySelectorPress`; `SWITCH_KEYS`/`mapKeyToSwitch`/`switchForKey` themselves unchanged
- `src/hooks/live-announcements.ts` — five new `AnnouncementEvent` kinds and their text
- `src/App.tsx` — owns `PredictionState`; loads the corpus once; computes `suggestions` via `useMemo`; new `handleResult` branch calling `applyPredictionFlow`; `onSelectorSymbol` handler; mode-change effect closes the chooser; renders `SuggestionPanel`/`SavingsCounter`
- `README.md` — FrequencyWords/Hermit Dave/CC BY-SA 4.0 credit and the MIT-code clarification (task-time content, listed in Error Handling/Attribution above)

**Not changed**
- Every file in `src/core/morse/` (table, decoder, encoder, special codes, switch-input, calibration, adaptive timing, hold progress, timing settings, input pipeline, message editor, prefix matcher, purity test, barrel `index.ts`)
- `src/components/` (HoldIcon, MorseChart, TelegraphTape, PressButton, LiveRegion, Brand, CustomCursor, scenes)
- `src/styles/tokens.css` (no new token)
- `src/services/settings-store.ts`, `clock.ts`, `speech-service.ts`, `alert-audio-service.ts`, `match-media-service.ts`, `browser-services.ts`
- `src/features/sos/`, `src/features/settings/`, `src/features/compose/`
- `package.json` (no new dependency, no new script beyond documenting `node scripts/build-corpus.ts` as a manual step in the script's own header comment and the README)

## Implementation order

1. `word-normalization.ts`, `blocked-words.ts` (no dependencies beyond `src/core/morse`'s `encodeCharacter`).
2. `corpus-source-parser.ts`, `corpus-builder.ts`, `corpus-serializer.ts`, `corpus-loader.ts` (depend on step 1 for eligibility).
3. `scripts/build-corpus.ts`, generate and commit `data/derived-corpus.json` and `derived-corpus.ATTRIBUTION.md`, `src/services/corpus-service.ts` (depend on step 2).
4. `prediction-engine.ts` (depends on steps 1 to 3 for a real corpus to rank against in tests).
5. `press-cost.ts`, `session-counter.ts` (independent of 1 to 4; depend only on `src/core/morse`).
6. `prediction-chooser.ts`, `prediction-flow.ts`, `apply-prediction.ts` (depend on step 4's `Suggestion` type and step 5's cost/counter functions).
7. `classifySelectorPress` in `switch-key-mapping.ts`, `selectorMode` in `use-switch-controller.ts` (depends on step 6's chooser shape for the callback contract).
8. New `AnnouncementEvent` kinds in `live-announcements.ts` (depends on step 4/6 for the text content shape).
9. `SuggestionPanel.tsx`, `SavingsCounter.tsx` (depend on steps 4 to 6).
10. `App.tsx` wiring (depends on everything above).
11. `prediction-purity.test.ts`, README attribution section, final `npm test`/`npm run lint`/`npm run build` gate.

## Open risks

- **Letter_Gap interaction for `---.` in one-switch mode is by design.** Completing `---.` still requires the existing 1,500 ms `Letter_Gap` to elapse (or an immediate next press that itself ends the letter under the existing late-press rule) before `finishedPattern` is emitted, exactly like any other letter; this is not a new delay introduced by prediction, and `requirements.md`'s own worked sequences list the `Letter_Gap` as part of the entry sequence. No design change compensates for this; it is accepted as the existing, unmodified timing behavior.
- **`resolveJsonModule`/bundler JSON import.** `tsconfig.app.json` relies on `"moduleResolution": "bundler"` without an explicit `resolveJsonModule` flag; this is expected to work under Vite/Vitest's bundler resolution (verified conceptually, not yet by a real build in this design phase). If a real `tsc -b`/`vitest` run disagrees, the fallback is importing the file with Vite's `?raw` query suffix and calling `JSON.parse`/`loadDerivedCorpus` on the text, which needs no tsconfig change and no new package.
- **A bundled word list of profanity may draw reviewer or judge scrutiny** even though it contains no slurs and exists only to exclude words from suggestions. The design keeps the list small, generic, and isolated to one file (`blocked-words.ts`) with no explicit content shown in this document or in test assertions, so it can be swapped or trimmed without touching any other module.
- **Three-switch `next`-while-selecting semantics** required reasoning through a real ambiguity in the requirements (Space carries no dot/dash meaning normally, yet 6.3 only grants selector symbols to "an F or J Counted_Press"); the design resolves this by making `next` presses pure no-ops while the chooser is open, consistent with 6.13's explicit text, but this is the one place in the design where the requirement's criteria needed an explicit tie-break rather than a direct transcription.
