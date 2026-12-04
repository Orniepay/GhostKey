# Requirements Document

## Introduction

Typing Less reduces the switch effort needed to communicate in Ghost Key through two connected capabilities:

1. browser-local word prediction with up to three suggestions from a bundled corpus, chosen through the reserved-code Prediction_Chooser; and
2. a cumulative session counter that reports saved switch presses.

Morse-aware autocorrect, My Words, and learned words (a browser-local vocabulary) are planned for a later spec and are out of scope here.

The feature extends the current app rather than replacing current behavior. The existing Morse tables, decoder, encoder, switch timing, F/J/Space mappings, input pipeline, editor, undo code, telegraph tape, live-region queue, and design tokens remain the sources of truth. New pure logic belongs in `src/core/prediction/`. The feature makes no network request, writes nothing to browser storage, and requires no new package.

The deployable corpus is a deterministic derivative of `data/wordlists/en_50k.txt`. This version caps the derivative at 10,000 eligible words so “trimmed” has a measurable meaning. The raw source file may remain under `data/wordlists/` for reproducible preparation, but the browser bundle, `public/`, and `dist/` contain only the derivative. The user may revise the 10,000-word cap during requirements review.

Out of scope: Morse-aware autocorrect, My Words, learned words and any browser-local vocabulary, AI phrase expansion, calibration UI, the guided “Try it” start screen, general-purpose scanning, and any server or database.

## Resolved Prediction Interaction Decision

The user selected Interaction_Alternative_C. Prediction_Interaction_Choice is resolved, and Prediction_Entry_Code is exactly the reserved code `---.`. All prediction selections use the same fixed Selector_Codes after Prediction_Chooser opens. A Selector_Code has exactly two symbols, completes immediately after the second Counted_Press, and has no timeout between symbols.

### Common selector sequences

| Outcome | Selector_Code | 1-switch sequence (Space) | 2-switch sequence | 3-switch sequence | Context conflict analysis |
|---|---|---|---|---|---|
| Choose suggestion 1 | `..` | tap Space, tap Space | F, F | F, F | `..` is I in normal Morse; Prediction_Chooser context prevents a character collision. |
| Choose suggestion 2 | `.-` | tap Space, hold Space | F, J | F, J | `.-` is A in normal Morse; Prediction_Chooser context prevents a character collision. |
| Choose suggestion 3 | `-.` | hold Space, tap Space | J, F | J, F | `-.` is N in normal Morse; Prediction_Chooser context prevents a character collision. |
| Keep the typed word and finish the word | `--` | hold Space, hold Space | J, J | J, J | `--` is M in normal Morse; Prediction_Chooser context prevents a character collision. |

A tap and a hold use the existing adjustable Dash_Limit. The selector waits indefinitely for the second symbol. The selector does not use a Letter_Gap or the 3-switch End letter key, so a slow user does not lose a partial selection. Outside Prediction_Chooser context, I, A, N, and M retain their current meanings.

### Selected entry and rejected alternatives

| Decision | Alternative | Entry pattern and exact sequences | Rationale |
|---|---|---|---|
| **Selected** | **C. Reserved-code entry** | `---.`; 1-switch: hold Space, hold Space, hold Space, tap Space, then Letter_Gap; 2-switch: J, J, J, F, then Letter_Gap; 3-switch: J, J, J, F, Space (End letter). | The 4 / 4 / 5 entry cost matches the other considered patterns while preserving the existing meanings of Space `..--` and Confirm `.-.-`. Exact decoding at letter completion also preserves digit 8 `---..`. |
| Rejected | A. Space-code entry | `..--` | Rejected because prediction entry would intercept the existing Space_Action when a prefix has suggestions. This alternative remains unimplemented. |
| Rejected | B. Confirm-code entry | `.-.-` | Rejected because prediction entry would intercept the existing confirm event when a prefix has suggestions. This alternative remains unimplemented. |

The selected reserved code costs 4 presses in 1-switch, 4 presses in 2-switch, and 5 presses in 3-switch. A minimum accepted prediction costs 6 presses in 1-switch, 6 presses in 2-switch, and 7 presses in 3-switch after the two-symbol Selector_Code is included. Space `..--`, Confirm `.-.-`, and digit 8 `---..` retain their existing meanings. If `---.` completes without both a non-empty Current_Prefix and at least one Suggestion, Ghost Key applies the existing invalid-pattern handling and keeps Prediction_Chooser closed.

### Worked prediction-cost example

For target word `WATER` after prefix `WA`, the remaining letters are `TER`, whose Morse patterns contain 5 symbols total. Manual completion costs 9 presses in 1-switch or 2-switch (5 symbols plus the 4-symbol Space code) and 13 presses in 3-switch (5 symbols, 3 End letter presses, and the 5-press Space action). The selected reserved-code entry plus selector costs 6, 6, or 7 presses, so the event saves 3, 3, or 6 presses.

## Glossary

- **Typing_Less_Feature**: The complete feature described by this document.
- **Morse_Core**: The existing pure modules in `src/core/morse/`, including the supported characters, Special_Codes, encoder, decoder, timing, and input state machine.
- **Supported_Character**: One of the 39 characters already defined by `MORSE_CHARACTERS` in Morse_Core.
- **Special_Code**: One of the existing Space `..--`, Confirm `.-.-`, Undo `----`, or SOS `...---...` patterns.
- **Space_Action**: The existing Special_Code action that appends one U+0020 space when the message can accept a space.
- **Undo_Action**: The existing `----` action, handled by Message_Editor.
- **Switch_Mode**: Existing `one-switch`, `two-switch`, or `three-switch` mode.
- **Counted_Press**: An existing switch press whose duration reaches Minimum_Press and therefore counts as one switch press, independent of whether the result is a dot or dash.
- **Letter_Completion_Cost**: Zero switch presses in 1-switch and 2-switch because the adjustable Letter_Gap completes a pattern, and one Space End letter press in 3-switch.
- **Switch_Controller**: The existing hook that maps Space in 1-switch, F/J in 2-switch, and F/J/Space in 3-switch to Morse_Core events.
- **Input_Pipeline**: The existing pure pipeline that applies an input event, decodes a finished pattern, and applies the Decode_Result.
- **Message_Editor**: The existing pure editor that owns message text and Consecutive_Undos.
- **Consecutive_Undos**: The existing count that makes the first ordinary Undo_Action remove one character and a repeated Undo_Action remove the last word.
- **Telegraph_Tape**: The existing strip of actual Morse patterns entered by the user.
- **Live_Region**: The existing queued `role="status"`, `aria-live="polite"` announcement mechanism.
- **Tokens_File**: The existing `src/styles/tokens.css` file and its Kiroween and Calm token sets.
- **Source_Corpus**: `data/wordlists/en_50k.txt` from FrequencyWords, with `word count` lines.
- **Source_Line**: One Source_Corpus record with a non-whitespace word token, one or more ASCII spaces, a positive base-10 integer count, and an LF or CRLF line ending except for an optional final line ending.
- **Corpus_Source_Parser**: The deterministic preparation parser for Source_Lines.
- **Corpus_Builder**: The deterministic preparation step that filters, aggregates, sorts, and caps Source_Corpus entries.
- **Derived_Corpus_Serializer**: The deterministic serializer that writes the browser-ready corpus as JSON.
- **Corpus_Loader**: The pure runtime parser and validator for the serialized Derived_Corpus.
- **Derived_Corpus**: The browser-bundled list of at most 10,000 eligible `{ word, count }` entries, ordered by descending count and then ascending Normalized_Word.
- **Normalized_Word**: A word after trimming leading and trailing U+0020 spaces and converting ASCII `a` through `z` to uppercase, without changing any other character.
- **Typeable_Word**: A Normalized_Word with 1 to 64 characters, where every character is an ASCII letter A–Z or digit 0–9 and `encodeCharacter` returns a pattern for every character.
- **Current_Word**: The maximal suffix of the current message after the final U+0020 space.
- **Current_Prefix**: The Normalized_Word form of Current_Word when Current_Word is a Typeable_Word; otherwise the empty string.
- **Blocked_Suggestion_List**: A bundled, case-insensitive list of words excluded from prediction because the words are swear words.
- **Known_Word_Set**: The set of Normalized_Words of the Derived_Corpus entries; Blocked_Suggestion_List entries remain protected manual text but are excluded from prediction.
- **Prediction_Engine**: Pure ranking and filtering logic under `src/core/prediction/`.
- **Suggestion**: A distinct Typeable_Word returned by Prediction_Engine for Current_Prefix.
- **Suggestion_List**: The ordered list of zero to three Suggestions.
- **Prediction_Interaction_Choice**: The resolved decision selecting Interaction_Alternative_C and rejecting Interaction_Alternative_A and Interaction_Alternative_B.
- **Interaction_Alternative_A**: The rejected decision-record option that would have used Space code `..--` for Prediction_Chooser entry; this option remains unimplemented.
- **Interaction_Alternative_B**: The rejected decision-record option that would have used Confirm code `.-.-` for Prediction_Chooser entry; this option remains unimplemented.
- **Interaction_Alternative_C**: The selected Prediction_Chooser entry through reserved code `---.`.
- **Prediction_Entry_Code**: Exactly the selected reserved pattern `---.`.
- **Prediction_Chooser**: The no-timeout contextual state in which exactly two selector symbols choose a Suggestion or keep the typed word.
- **Selector_Code**: One of `..`, `.-`, `-.`, or `--` interpreted only in Prediction_Chooser context.
- **Morse_Symbol_Cost**: One Counted_Press for each dot or dash in an encoded character or Special_Code.
- **Manual_Remaining_Cost**: The switch presses needed from the current prediction decision point to finish the intended word using only existing Morse input.
- **Actual_Acceptance_Cost**: The Counted_Presses consumed by the prediction interaction from Prediction_Entry_Code start through prediction acceptance.
- **Savings_Delta**: `max(0, Manual_Remaining_Cost - Actual_Acceptance_Cost)` for one accepted prediction.
- **Session_Counter**: The non-persisted cumulative sum of Savings_Deltas for predictions accepted in the current app instance.
- **Session**: One app instance from initial page load until reload, tab closure, or a new app instance.

## Requirements

### Requirement 1: Reuse current Ghost Key behavior

**User Story:** As a returning user, I want typing assistance to preserve the input rules I already use, so that fewer presses do not require relearning Ghost Key.

#### Acceptance Criteria

1. THE Typing_Less_Feature SHALL obtain every Supported_Character and its character pattern from the existing Morse_Core tables and encoder and SHALL define zero additional or replacement character-to-pattern mappings.
2. WHILE Prediction_Chooser is not open, THE Switch_Controller SHALL map Space to the `main` switch in `one-switch` mode; F to `dot`, J to `dash`, and no switch to Space in `two-switch` mode; and F to `dot`, J to `dash`, and Space to the `next` switch labeled “End letter” in `three-switch` mode.
3. WHEN a Morse pattern finishes and that completed input was not consumed either to open Prediction_Chooser as the Prediction_Entry_Code `---.` or to complete a Selector_Code while Prediction_Chooser is open, THE Input_Pipeline SHALL decode that exact completed pattern once with Morse_Core, apply the resulting Decode_Result once through Message_Editor, and evaluate prediction behavior only after both operations complete.
4. WHEN an Undo_Action occurs and Consecutive_Undos is 0, THE Message_Editor SHALL return the message text without its final character, treat empty message text as unchanged, and set Consecutive_Undos to 1.
5. WHEN an Undo_Action occurs and Consecutive_Undos is at least 1, THE Message_Editor SHALL remove every trailing U+0020 space and then the final maximal run of characters other than U+0020, return empty text for an empty or all-U+0020-space message, and increase Consecutive_Undos by exactly 1.
6. WHEN Typing_Less_Feature announces an event, THE Live_Region SHALL expose the announcement through its existing `role="status"` and `aria-live="polite"` region by appending it exactly once to the FIFO queue, retaining every earlier queued announcement, and presenting queued announcements in insertion order without interrupting the current announcement.
7. THE Typing_Less_Feature SHALL source every solid color, gradient, border color, glow color, and focus-indicator color exclusively from CSS custom properties in the active Kiroween or Calm token set in Tokens_File and SHALL contain zero literal color values outside Tokens_File.
8. THE Telegraph_Tape SHALL represent only user-entered Morse patterns in their exact entered order and SHALL create zero synthetic Morse patterns for predicted suffix characters that the user did not enter.
9. WHEN completed input is consumed either to open Prediction_Chooser as the exact Prediction_Entry_Code `---.` or as one of the exact Selector_Codes `..`, `.-`, `-.`, or `--` while Prediction_Chooser is open, THE Telegraph_Tape SHALL retain each entered dot and dash of that command exactly once and in entered order as feature-command input and SHALL add zero decoded message-character entries for that command.

### Requirement 2: Prepare and license the word-frequency corpus

**User Story:** As a user, I want useful common-word predictions offline, so that prediction works without sending text anywhere.

#### Acceptance Criteria

1. WHEN Corpus_Source_Parser receives a Source_Line whose mathematical count is from 1 through 9,007,199,254,740,991 inclusive, THE Corpus_Source_Parser SHALL return exactly one parsed entry containing the exact word token unchanged and the numerically equal positive safe-integer count, with no error for that line.
2. IF Corpus_Source_Parser receives a Source_Corpus line containing zero characters before its line ending, a line that does not match Source_Line grammar, or a Source_Line whose mathematical count is outside 1 through 9,007,199,254,740,991 inclusive, THEN THE Corpus_Source_Parser SHALL return no parsed entry for that line, return exactly one source-line validation error containing that line's one-based line number, and retain every parsed entry from other valid Source_Lines in source order.
3. WHEN Corpus_Source_Parser receives two Source_Corpus inputs containing the same word tokens and in-range counts in the same line order that differ only by any combination of LF versus CRLF line endings and the presence versus absence of one permitted final line ending, THE Corpus_Source_Parser SHALL return no errors and entry lists equal in length, order, exact word token, and count.
4. WHEN Corpus_Builder receives parsed Source_Corpus entries, THE Corpus_Builder SHALL use each exact word token's Normalized_Word for duplicate comparison, eligibility, ordering, and Derived_Corpus output.
5. WHEN Corpus_Builder receives one or more entries with the same Normalized_Word whose mathematical count sum is from 1 through 9,007,199,254,740,991 inclusive, THE Corpus_Builder SHALL produce one aggregated entry whose positive safe-integer combined count equals that sum.
6. IF the mathematical sum of counts for one Normalized_Word exceeds 9,007,199,254,740,991, THEN THE Corpus_Builder SHALL return no Derived_Corpus and an error value indicating count overflow for that Normalized_Word.
7. THE Corpus_Builder SHALL define eligible entries as all aggregated entries whose Normalized_Words are Typeable_Words absent from Blocked_Suggestion_List, with no other entries eligible.
8. THE Corpus_Builder SHALL order eligible entries by descending combined count and, for equal counts, by comparing Normalized_Words from left to right with characters ordered `0` through `9` and then `A` through `Z`, placing a word before any longer word for which it is a prefix.
9. IF Corpus_Builder has 0 to 10,000 eligible entries after ordering, THEN THE Corpus_Builder SHALL retain every ordered eligible entry as Derived_Corpus.
10. IF Corpus_Builder has more than 10,000 eligible entries after ordering, THEN THE Corpus_Builder SHALL retain exactly the first 10,000 ordered eligible entries as Derived_Corpus.
11. WHEN Derived_Corpus_Serializer receives a Derived_Corpus, THE Derived_Corpus_Serializer SHALL emit deterministic JSON text containing only each retained Normalized_Word and count in Derived_Corpus order, where deterministic means that any two Derived_Corpus inputs equal in length, entry order, Normalized_Word, and count produce byte-for-byte identical text.
12. WHEN Corpus_Loader receives JSON that represents a Derived_Corpus, THE Corpus_Loader SHALL return an entry list equal in length, order, Normalized_Word, and count to the serialized entries and no error value.
13. IF Corpus_Loader receives malformed JSON or JSON that is not a list of 0 to 10,000 entries with distinct eligible Normalized_Words, positive safe-integer counts from 1 through 9,007,199,254,740,991 inclusive, no entry data other than each Normalized_Word and count, and Derived_Corpus order, THEN THE Corpus_Loader SHALL return an empty entry list, no partially accepted entries, and an error value indicating parsing or validation failure.
14. WHEN Derived_Corpus_Serializer receives any Derived_Corpus containing 0 to 10,000 entries, THE Derived_Corpus_Serializer SHALL produce JSON that Corpus_Loader parses without an error value into an entry list equal in length, order, Normalized_Word, and count to that Derived_Corpus.
15. THE Typing_Less_Feature SHALL bundle Derived_Corpus with the app so prediction reads no runtime network resource.
16. THE Typing_Less_Feature SHALL exclude Source_Corpus text and Source_Lines from `public/`, the browser bundle, and `dist/`.
17. THE README SHALL credit FrequencyWords at `https://github.com/hermitdave/FrequencyWords`, Hermit Dave, and the CC BY-SA 4.0 license.
18. THE README SHALL state that Derived_Corpus data is licensed under CC BY-SA 4.0 and that Ghost Key source code remains licensed under MIT.

### Requirement 3: Normalize words and define known words

**User Story:** As a user, I want the same word recognized despite letter case, so that corpus words rank consistently.

#### Acceptance Criteria

1. WHEN the Prediction_Engine normalizes a word, THE Prediction_Engine SHALL remove every leading and trailing U+0020 space, convert each ASCII lowercase letter `a` through `z` to its corresponding uppercase letter `A` through `Z`, and preserve every other character and the order of the remaining characters.
2. WHEN the Prediction_Engine evaluates a Normalized_Word containing 1 to 64 characters where every character is an ASCII letter `A` through `Z` or digit `0` through `9`, THE Prediction_Engine SHALL classify the Normalized_Word as a Typeable_Word exactly when the Morse_Core encoder returns a pattern for every character.
3. IF a Normalized_Word is empty, contains 65 or more characters, contains an embedded U+0020 space or any other character outside ASCII `A` through `Z` and `0` through `9`, or contains a character for which the Morse_Core encoder returns no pattern, THEN THE Prediction_Engine SHALL classify the Normalized_Word as not typeable.
4. WHEN the Prediction_Engine normalizes a Normalized_Word, THE Prediction_Engine SHALL return that Normalized_Word unchanged.
5. THE Prediction_Engine SHALL derive Current_Word as the maximal suffix of the current message after the final U+0020 space, or as the entire current message when the message contains no U+0020 space.
6. WHEN the Prediction_Engine derives a Current_Word whose Normalized_Word is a Typeable_Word, THE Prediction_Engine SHALL use that Normalized_Word as Current_Prefix.
7. IF Current_Word is empty or its Normalized_Word is not a Typeable_Word, THEN THE Prediction_Engine SHALL use an empty Current_Prefix.
8. THE Prediction_Engine SHALL define Known_Word_Set as the set of the Normalized_Word forms of Derived_Corpus words, with each Normalized_Word represented once.
9. WHEN Space_Action completes a Current_Word entered through decoded Supported_Characters whose Normalized_Word equals the Normalized_Word form of an entry in Blocked_Suggestion_List, THE Message_Editor SHALL retain that Current_Word at its pre-completion message position with every character value, including letter case, and character order unchanged and with no character replaced or deleted.

### Requirement 4: Choose and rank predictions deterministically

**User Story:** As a user, I want likely common words shown after a few letters, so that I can finish a word with fewer presses.

#### Acceptance Criteria

1. WHEN the Prediction_Engine receives a non-empty Current_Prefix, THE Prediction_Engine SHALL select as candidates exactly the Derived_Corpus entries whose Normalized_Word starts with Current_Prefix.
2. IF a candidate's Normalized_Word equals the Normalized_Word form of any Blocked_Suggestion_List entry, THEN THE Prediction_Engine SHALL exclude that candidate from Suggestion_List before ranking.
3. THE Prediction_Engine SHALL rank candidates by descending corpus count and, for equal corpus counts, by comparing their Normalized_Words from left to right with characters ordered `0` through `9` and then `A` through `Z`, placing a word before any longer word for which it is a prefix.
4. IF at least three distinct candidates remain after Blocked_Suggestion_List exclusion, THEN THE Prediction_Engine SHALL return exactly the first three candidates from the resulting ordered ranking as Suggestion_List.
5. IF zero, one, or two distinct candidates remain after Blocked_Suggestion_List exclusion, THEN THE Prediction_Engine SHALL return every remaining candidate in the resulting ordered ranking as Suggestion_List.
6. IF two calls receive identical Current_Prefix values, identical Blocked_Suggestion_List Normalized_Words, and the same Derived_Corpus Normalized_Words and corpus counts, with differences permitted only in entry order, THEN THE Prediction_Engine SHALL return Suggestion_Lists containing the same Normalized_Words in the same order.
7. IF Current_Prefix is empty, THEN THE Prediction_Engine SHALL return an empty Suggestion_List.
8. WHEN Input_Pipeline applies a decoded character that changes Current_Prefix, THE Typing_Less_Feature SHALL display the exact ordered Suggestion_List for the resulting Current_Prefix no later than 100 milliseconds after the Decode_Result is applied.

### Requirement 5: Enter prediction chooser with the selected reserved code

**User Story:** As a user, I want a dedicated prediction-entry code, so that prediction saves presses without changing an existing character or command.

#### Acceptance Criteria

1. THE Typing_Less_Feature SHALL resolve Prediction_Interaction_Choice to exactly Interaction_Alternative_C.
2. THE Typing_Less_Feature SHALL reserve the exact four-symbol pattern `---.` as the sole Prediction_Entry_Code.
3. THE Typing_Less_Feature SHALL keep Interaction_Alternative_A and Interaction_Alternative_B unimplemented by assigning neither Space code `..--` nor Confirm code `.-.-` to Prediction_Entry_Code and by providing no Prediction_Chooser entry transition for either code.
4. WHILE `one-switch` mode is active and Prediction_Chooser is not open, WHEN the user enters hold Space, hold Space, hold Space, tap Space in that order as exactly four Counted_Presses and the following Letter_Gap completes the pattern, THE Switch_Controller SHALL finish exactly one Prediction_Entry_Code with pattern `---.`.
5. WHILE `two-switch` mode is active and Prediction_Chooser is not open, WHEN the user enters J, J, J, F in that order as exactly four Counted_Presses and the following Letter_Gap completes the pattern, THE Switch_Controller SHALL finish exactly one Prediction_Entry_Code with pattern `---.`.
6. WHILE `three-switch` mode is active and Prediction_Chooser is not open, WHEN the user enters J, J, J, F, Space in that order as exactly five Counted_Presses with Space mapped to End letter, THE Switch_Controller SHALL finish exactly one Prediction_Entry_Code with pattern `---.`.
7. WHILE Prediction_Chooser is not open and Current_Prefix is non-empty and Suggestion_List contains 1 to 3 Suggestions, WHEN Prediction_Entry_Code finishes, THE Typing_Less_Feature SHALL consume the completed `---.` exactly once as a feature command, leave message text unchanged, emit no invalid event, and open Prediction_Chooser exactly once with the current Suggestion_List.
8. WHILE Prediction_Chooser is not open, WHEN Space code `..--` finishes, THE Input_Pipeline SHALL apply the existing Space_Action exactly once and keep Prediction_Chooser closed.
9. WHILE Prediction_Chooser is not open, WHEN Confirm code `.-.-` finishes, THE Input_Pipeline SHALL emit the existing confirm event exactly once and keep Prediction_Chooser closed.
10. WHILE Prediction_Chooser is not open, WHEN the complete five-symbol pattern `---..` finishes, THE Typing_Less_Feature SHALL decode the complete pattern through Morse_Core as digit `8` exactly once, apply digit `8` exactly once, consume zero Prediction_Entry_Codes from the four-symbol prefix `---.`, and keep Prediction_Chooser closed.
11. WHILE Prediction_Chooser is not open and Current_Prefix is empty or Suggestion_List contains zero Suggestions, WHEN Prediction_Entry_Code finishes, THE Typing_Less_Feature SHALL apply the existing invalid-pattern handling exactly once by leaving message text unchanged, setting Consecutive_Undos to 0, emitting exactly one invalid event containing `---.`, and keeping Prediction_Chooser closed.
12. THE Typing_Less_Feature SHALL define one completed Prediction_Entry_Code as costing exactly 4 Counted_Presses in `one-switch` mode, exactly 4 Counted_Presses in `two-switch` mode, and exactly 5 Counted_Presses in `three-switch` mode, with each Letter_Gap costing zero presses and the `three-switch` Space End letter press counted as the fifth press.
13. WHEN a Suggestion is accepted through switches after exactly one completed Prediction_Entry_Code and exactly one valid two-symbol Selector_Code with no additional Counted_Press, THE Session_Counter SHALL calculate Actual_Acceptance_Cost as exactly 6 Counted_Presses in `one-switch` mode, exactly 6 Counted_Presses in `two-switch` mode, and exactly 7 Counted_Presses in `three-switch` mode.

### Requirement 6: Operate the prediction chooser without timing pressure

**User Story:** As a one-switch user, I want to choose any prediction with Space at my own pace, so that prediction does not depend on quick reactions.

#### Acceptance Criteria

1. WHEN Prediction_Chooser opens, THE Prediction_Chooser SHALL capture the complete current message text, Current_Prefix, and ordered Suggestion_List of 1 to 3 Suggestions, display that exact list, assign Suggestion 1, Suggestion 2, and Suggestion 3 to its first, second, and third entries when those entries exist, retain the captured list and order until the chooser closes, and begin with zero retained selector symbols.
2. WHILE Prediction_Chooser is open in `one-switch` mode and zero or one selector symbol is retained, WHEN a Space Counted_Press completes, THE Prediction_Chooser SHALL classify that Counted_Press with the existing 1-switch Dash_Limit rule and append exactly one resulting dot or dash after any already retained selector symbol.
3. WHILE Prediction_Chooser is open in `two-switch` or `three-switch` mode and zero or one selector symbol is retained, WHEN an F or J Counted_Press completes, THE Prediction_Chooser SHALL append exactly one dot for F or exactly one dash for J after any already retained selector symbol, in Counted_Press completion order.
4. WHILE Prediction_Chooser is open, WHEN the second selector symbol is appended, THE Prediction_Chooser SHALL interpret the two retained symbols in their retained order as exactly one Selector_Code during that Counted_Press completion event without waiting for a Letter_Gap, another press, or a Space End letter press.
5. WHILE Prediction_Chooser is open and exactly one selector symbol is retained, THE Prediction_Chooser SHALL retain that symbol unchanged for every elapsed duration and every Letter_Gap event until the second selector symbol is appended or the chooser closes.
6. WHILE Prediction_Chooser is open, Suggestion 1 exists, and the current message text and Current_Prefix equal their values captured when the chooser opened, WHEN Selector_Code `..` is received, THE Prediction_Chooser SHALL accept Suggestion 1 exactly once and close.
7. WHILE Prediction_Chooser is open, Suggestion 2 exists, and the current message text and Current_Prefix equal their values captured when the chooser opened, WHEN Selector_Code `.-` is received, THE Prediction_Chooser SHALL accept Suggestion 2 exactly once and close.
8. WHILE Prediction_Chooser is open, Suggestion 3 exists, and the current message text and Current_Prefix equal their values captured when the chooser opened, WHEN Selector_Code `-.` is received, THE Prediction_Chooser SHALL accept Suggestion 3 exactly once and close.
9. WHILE Prediction_Chooser is open and the current message text and Current_Prefix equal their values captured when the chooser opened, WHEN Selector_Code `--` is received, THE Prediction_Chooser SHALL choose the keep-typed-word outcome exactly once, preserve every character of the message text present immediately before that outcome, append exactly one U+0020 space by applying exactly one Space_Action, and close.
10. WHILE Prediction_Chooser is open and the current message text and Current_Prefix equal their values captured when the chooser opened, IF Selector_Code `..`, `.-`, or `-.` is received and its corresponding Suggestion does not exist, THEN THE Prediction_Chooser SHALL clear the two selector symbols that formed the code, remain open with the captured Suggestion_List and order, and leave message text and Session_Counter unchanged.
11. WHILE Prediction_Chooser is open, IF a Selector_Code is received or a Prediction_Chooser button is activated after either the current message text or Current_Prefix differs from its value captured when the chooser opened, THEN THE Prediction_Chooser SHALL reject the attempted outcome, clear every retained selector symbol, remain open with the captured Suggestion_List and order, and leave message text and Session_Counter unchanged from their values immediately before the attempt.
12. WHILE Prediction_Chooser is open in `two-switch` mode, WHEN a Space press event occurs, THE Switch_Controller SHALL leave Space unmapped, produce no selector symbol or chooser outcome, and leave every retained selector symbol and the message text unchanged.
13. WHILE Prediction_Chooser is open in `three-switch` mode, WHEN a Space press event occurs, THE Switch_Controller SHALL suppress the Space End letter action, produce no selector symbol or chooser outcome, and leave every retained selector symbol and the message text unchanged.
14. WHILE Prediction_Chooser is open, the active Switch_Mode has not changed since opening, and none of the valid outcomes in criteria 6 through 9 has completed, THE Prediction_Chooser SHALL remain visible regardless of elapsed time, Letter_Gap events, ignored Space press events, or rejected selector attempts.
15. WHILE Prediction_Chooser is open, WHEN the active Switch_Mode changes, THE Prediction_Chooser SHALL close, clear every retained selector symbol, accept no Suggestion or keep-typed-word outcome, and leave message text and Session_Counter unchanged from their values immediately before the mode change.
16. WHILE Prediction_Chooser is open, THE Prediction_Chooser SHALL expose each displayed Suggestion and the keep-typed-word outcome as a real button with an accessible name unique within Prediction_Chooser, make every button reachable by Tab and activatable by Enter and pointer, and invoke the corresponding outcome and closing behavior in criteria 6 through 9 when the captured message text and Current_Prefix remain current or the rejection behavior in criterion 11 otherwise.
17. WHILE Prediction_Chooser is open, WHEN the Input_Pipeline receives a selector symbol produced by Space, F, or J, THE Input_Pipeline SHALL consume that symbol exclusively as Prediction_Chooser input without decoding the symbol or completed Selector_Code as a message character, invoking a Special_Code action, or reporting invalid Morse input, and SHALL permit message changes only through the valid chooser outcomes in criteria 6 through 9.

### Requirement 7: Apply accepted predictions

**User Story:** As a user, I want an accepted prediction to complete only my current word, so that the rest of my message remains exactly as typed.

#### Acceptance Criteria

1. WHEN a Suggestion is accepted, THE Typing_Less_Feature SHALL replace exactly the pre-acceptance Current_Word with the accepted Normalized_Word and append exactly one U+0020 space.
2. WHEN a Suggestion is accepted, THE Typing_Less_Feature SHALL preserve every pre-acceptance message character before Current_Word unchanged and in its original order, with no other character added, removed, or changed except for the replacement and trailing space specified in criterion 1.
3. WHEN a Suggestion is accepted, THE Typing_Less_Feature SHALL apply the message replacement and the Session_Counter increase by that acceptance's Savings_Delta in one state update, without exposing a state in which only one of the two has changed.
4. WHEN the keep-typed-word outcome is chosen, THE Typing_Less_Feature SHALL preserve every pre-choice message character unchanged and in its original order, append exactly one U+0020 space by applying exactly one Space_Action, and leave Session_Counter unchanged.
5. IF a Selector_Code completes or a Prediction_Chooser button is activated while the current message text does not exactly equal the message text captured when Prediction_Chooser opened or Current_Prefix does not exactly equal the Current_Prefix captured when Prediction_Chooser opened, THEN THE Prediction_Chooser SHALL reject the attempted outcome, clear any retained selector symbols, remain open with its captured Suggestion_List, and leave message text and Session_Counter unchanged from their values immediately before the attempted outcome.
6. THE Typing_Less_Feature SHALL require an open Prediction_Chooser and either completion of the Selector_Code assigned to an existing displayed Suggestion or explicit activation of that Suggestion's displayed button as prerequisites for applying the Suggestion.
7. WHEN Undo_Action decodes after a prediction has been accepted, THE Message_Editor SHALL apply the existing ordinary Undo_Action behavior exactly as defined in Requirement 1 criteria 4 and 5, with no special prediction undo, and THE Session_Counter SHALL remain unchanged by that Undo_Action.

### Requirement 8: Define switch-press costs exactly

**User Story:** As a user, I want savings based on the real input mode and action costs, so that the counter reflects switch effort rather than character count.

#### Acceptance Criteria

1. THE Session_Counter SHALL assign a Morse_Symbol_Cost of exactly 1 Counted_Press to each dot or dash entered in 1-switch, 2-switch, or 3-switch mode.
2. THE Session_Counter SHALL assign a Letter_Completion_Cost of exactly 0 Counted_Presses in 1-switch mode, 0 Counted_Presses in 2-switch mode, and 1 Counted_Press in 3-switch mode.
3. THE Session_Counter SHALL calculate the cost of each Supported_Character for a specified Switch_Mode as the number of dots and dashes in that character's Morse_Core encoded pattern plus the Letter_Completion_Cost for that same Switch_Mode.
4. THE Session_Counter SHALL calculate each Space_Action cost as exactly 4 Counted_Presses in 1-switch mode, 4 Counted_Presses in 2-switch mode, and 5 Counted_Presses in 3-switch mode.
5. THE Session_Counter SHALL calculate the selected Prediction_Entry_Code `---.` cost as exactly 4 Counted_Presses in 1-switch mode, 4 Counted_Presses in 2-switch mode, and 5 Counted_Presses in 3-switch mode.
6. THE Session_Counter SHALL calculate the cost of each completed prediction Selector_Code as exactly 2 Counted_Presses in every Switch_Mode and SHALL add exactly 0 Letter_Completion_Cost.
7. IF a prediction target word starts with Current_Prefix, THEN THE Session_Counter SHALL calculate prediction Manual_Remaining_Cost as the sum of the character costs for the exact target suffix remaining after Current_Prefix plus exactly one Space_Action cost, with the character-cost sum equal to 0 when that suffix is empty.
8. WHEN a prediction is accepted through switches or a Prediction_Chooser button, THE Session_Counter SHALL calculate prediction Actual_Acceptance_Cost as the number of Counted_Presses consumed from and including the Counted_Press that produced the first Prediction_Entry_Code symbol through acceptance, including the 3-switch End letter press, every Counted_Press in each completed Selector_Code that left Prediction_Chooser open, both Counted_Presses of the accepting valid Selector_Code for switch acceptance, and any Counted_Press that produced a retained first selector symbol present at button activation.
9. WHEN a prediction is accepted through switches by one completed Prediction_Entry_Code followed by the first completed Selector_Code in that Prediction_Chooser and that Selector_Code selects an existing Suggestion, THE Session_Counter SHALL calculate prediction Actual_Acceptance_Cost as exactly 6 Counted_Presses in 1-switch mode, 6 Counted_Presses in 2-switch mode, and 7 Counted_Presses in 3-switch mode.
10. WHEN a Prediction_Chooser button is activated without a mapped switch Counted_Press, THE Session_Counter SHALL attribute exactly 0 Counted_Presses to that activation in any Actual_Acceptance_Cost.
11. IF a press is shorter than Minimum_Press, THEN THE Session_Counter SHALL exclude that ignored press from prediction Actual_Acceptance_Cost.
12. WHEN the active Switch_Mode changes after a prediction interaction starts with the first Prediction_Entry_Code symbol and before prediction acceptance, THE Session_Counter SHALL discard the cancelled interaction's accumulated cost, record neither Actual_Acceptance_Cost nor Savings_Delta for that interaction, and retain its value from immediately before that interaction started.
13. WHEN a prediction completes without a Switch_Mode change from the first Prediction_Entry_Code symbol through completion, THE Session_Counter SHALL calculate every cost for that prediction using the Switch_Mode active at the first Prediction_Entry_Code symbol.

### Requirement 9: Maintain and display session savings

**User Story:** As a user and judge, I want to see cumulative saved presses in plain words, so that the benefit is visible and understandable.

#### Acceptance Criteria

1. WHEN a prediction is accepted, THE Session_Counter SHALL set its value exactly once to its value immediately before acceptance plus that prediction's Savings_Delta, with that Savings_Delta equal to `max(0, Manual_Remaining_Cost - Actual_Acceptance_Cost)`.
2. WHEN the keep-typed-word outcome is chosen, THE Session_Counter SHALL retain its value from immediately before that outcome.
3. THE Session_Counter SHALL equal the sum of the Savings_Deltas for all predictions accepted in the current Session, with an empty sum equal to zero, and no ordinary Undo_Action SHALL reduce it.
4. WHEN the Session_Counter initializes or changes, THE Session_Counter SHALL be an integer from 0 through 9,007,199,254,740,991 inclusive.
5. WHEN an initial page load, page reload, or new app instance starts a Session, THE Session_Counter SHALL initialize to zero without carrying a value from any other Session.
6. WHEN a page reloads or its tab closes, THE Typing_Less_Feature SHALL end that page's Session without retaining its Session_Counter for a later Session.
7. WHILE the current Session remains active, WHEN the message is spoken, the message is cleared, Switch_Mode changes, or the active visual mode changes between Kiroween and Calm, THE Session_Counter SHALL retain its value from immediately before the event.
8. THE Typing_Less_Feature SHALL perform zero writes of the Session_Counter or any Savings_Delta used to derive it to localStorage or any other persistent store.
9. WHILE Session_Counter equals 1, THE Typing_Less_Feature SHALL display exactly the text “You saved 1 press this session.”
10. WHILE Session_Counter equals 0 or is an integer from 2 through 9,007,199,254,740,991 inclusive, THE Typing_Less_Feature SHALL display exactly “You saved N presses this session.” with `N` replaced by the Session_Counter value as base-10 ASCII digits without leading zeros or grouping separators.

### Requirement 10: Keep communication offline and private

**User Story:** As a user, I want prediction to work without a server, so that communication remains available and private.

#### Acceptance Criteria

1. THE Prediction_Engine SHALL perform all normalization, ranking, and filtering, and the Corpus_Source_Parser, Corpus_Builder, Derived_Corpus_Serializer, and Corpus_Loader SHALL perform all corpus parsing, building, serializing, and loading, as pure TypeScript under `src/core/prediction/`, meaning that structurally equal explicit inputs produce structurally equal outputs and no pre-existing value, including any caller-provided input, is modified.
2. THE Session_Counter SHALL perform all cost and Savings_Delta calculations as pure TypeScript under `src/core/prediction/`, meaning that structurally equal explicit inputs produce structurally equal outputs and no pre-existing value, including any caller-provided input, is modified.
3. THE Typing_Less_Feature SHALL include zero React imports and zero references to browser globals, localStorage, clock APIs, timer APIs, or network APIs in modules under `src/core/prediction/`.
4. THE Typing_Less_Feature SHALL initiate zero network requests for corpus loading, prediction, or Session_Counter.
5. THE Typing_Less_Feature SHALL perform zero reads and zero writes of localStorage or any other persistent store.
6. IF Derived_Corpus is absent or Corpus_Loader returns an error value, THEN THE Typing_Less_Feature SHALL use an empty Derived_Corpus for the remainder of the Session, leave the current message unchanged by the failure, accept manual Morse input, execute Undo_Action, permit speech and SOS only after their existing confirmations, and continue calculating and displaying Session_Counter.
7. THE Typing_Less_Feature SHALL add zero runtime dependencies and zero development dependencies.
8. THE Typing_Less_Feature SHALL expose every TypeScript export introduced by the feature as a named export and expose none as a default export.
9. THE Typing_Less_Feature SHALL compile under the project's strict TypeScript configuration with zero type errors.
10. THE Typing_Less_Feature SHALL use zero values whose static TypeScript type is `any`, whether explicitly declared or inferred, in TypeScript code introduced or changed for the feature.

### Requirement 11: Present suggestions accessibly

**User Story:** As a switch or screen-reader user, I want concise, stable feedback, so that assistance reduces effort without creating noise.

#### Acceptance Criteria

1. WHILE Kiroween mode is active, THE Typing_Less_Feature SHALL show Suggestion_List in a Visual direction (v2) glass card whose background uses the Kiroween surface token with an alpha strictly between 0 and 1, whose background blur equals the Kiroween glass-blur token, whose border is exactly 1 CSS pixel and uses the Kiroween border token, whose top edge has an exactly 1-CSS-pixel inset highlight using the Kiroween highlight token, whose four corner radii are each from 20 through 28 CSS pixels inclusive, and whose shadow equals the Kiroween card-shadow token, and SHALL show every Suggestion action as a pill button whose end radius is at least half its rendered height and whose border is a gradient from the Kiroween pumpkin-accent token to the Kiroween ghost-accent token.
2. WHILE Calm mode is active, THE Typing_Less_Feature SHALL show Suggestion_List and Prediction_Chooser as surfaces whose backgrounds use the Calm surface token with an alpha of exactly 1, whose background-blur radius is exactly 0 CSS pixels, and whose surfaces and controls have no glow, pointer-following spotlight, custom-cursor effect, CSS animation with a duration above 0 milliseconds, or CSS transition with a duration above 0 milliseconds.
3. WHILE reduced motion is active, THE Typing_Less_Feature SHALL render each update to Suggestion_List, Prediction_Chooser, and Session_Counter with no intermediate motion frames and with every animation and motion-transition duration set to 0 milliseconds, keep pointer-following spotlight and custom-cursor motion disabled on those elements, and retain the non-motion styling required by the active visual mode.
4. THE Typing_Less_Feature SHALL render every Typing_Less_Feature action as a real button, programmatically associate each named field label with exactly one corresponding field, render each titled section with a heading, expose every announcement through Live_Region status text, and give every control an accessible name that is non-empty after trimming leading and trailing whitespace and is not character-for-character equal to the trimmed accessible name of any other control rendered at the same time.
5. WHEN Input_Pipeline applies a decoded character and the resulting ordered Suggestion_List differs in length, item value, or item order from the ordered Suggestion_List immediately before that character and also differs from the list represented by the latest enqueued prediction summary, or no prediction summary has yet been enqueued in the Session, THE Live_Region SHALL enqueue exactly one prediction summary for that character that identifies each of the resulting one to three Suggestions by its exact Normalized_Word in displayed order or identifies the resulting list as empty when it contains zero Suggestions.
6. WHEN Input_Pipeline applies a decoded character and the resulting ordered Suggestion_List is equal in length, item values, and item order to either the ordered Suggestion_List immediately before that character or the list represented by the latest enqueued prediction summary, with a no-Suggestions summary representing an empty list, THE Live_Region SHALL enqueue no prediction summary for that character.
7. WHILE a user-entered Morse pattern contains at least one pending dot or dash and has not completed as a character or command, THE Live_Region SHALL enqueue no prediction summary.
8. WHILE Prediction_Chooser contains exactly one buffered selector symbol, THE Live_Region SHALL enqueue no prediction summary until that symbol is cleared or a second selector symbol completes an outcome.
9. WHEN a switch press begins, THE Typing_Less_Feature SHALL show every existing visible held-state indicator for that switch within 100 milliseconds, with each indicator's rendered appearance differing from its unheld appearance, and SHALL keep each held-state indicator visible until the corresponding press ends.
10. THE Typing_Less_Feature SHALL neither hide, clear, close, nor reset Suggestion_List, Prediction_Chooser, or one buffered selector symbol solely because any amount of time has elapsed.
11. IF the user has not completed the existing confirmation action for the exact character-for-character value of content after that value's most recent change, THEN THE Typing_Less_Feature SHALL neither pass that prediction, Session_Counter text, or message text to app-initiated speech synthesis nor send it to an external recipient.
12. WHILE Prediction_Chooser is not open, WHEN user-entered switch input completes a dot-and-dash pattern that Morse_Core decodes as a Supported_Character, THE Typing_Less_Feature SHALL append that exact decoded character to the message exactly once without rejecting it or substituting another character.
13. IF the Normalized_Word form of a manually entered Current_Word belongs to Blocked_Suggestion_List, THEN THE Typing_Less_Feature SHALL leave every manually entered character unchanged by Blocked_Suggestion_List processing and prediction generation.
14. WHERE pointer input is available, WHILE Kiroween mode is active and reduced motion is inactive, WHEN the pointer moves within the Suggestion_List glass card, THE Typing_Less_Feature SHALL move the card's spotlight center within 100 milliseconds to within 1 CSS pixel on each axis of the latest pointer position relative to the card.

### Requirement 12: Verify pure logic and complete user flows

**User Story:** As a team member, I want deterministic unit, property, and UI tests, so that typing assistance does not break communication.

#### Acceptance Criteria

1. THE Typing_Less_Feature SHALL place each unit test and property test in the same directory as its source file, in a file whose name is the source basename followed by `.test.ts` for a `.ts` source or `.test.tsx` for a `.tsx` source.
2. THE Typing_Less_Feature SHALL include at least one unit test and at least one fast-check property test for every new or changed source file under `src/core/prediction/`.
3. THE Typing_Less_Feature SHALL configure each fast-check property test to execute at least 100 generated cases on every test run.
4. THE Typing_Less_Feature SHALL place a `// Validates: Requirement N.M` comment on the immediately preceding line of every fast-check property test, with `N.M` identifying an existing acceptance criterion in this document by its Requirement 1 through 12 numbering, for example `Requirement 4.3`.
5. THE Typing_Less_Feature SHALL include ranking property tests that verify empty-prefix handling, prefix filtering over Derived_Corpus entries, Blocked_Suggestion_List exclusion, at most three distinct Suggestions, ordering by descending corpus count and then by the word order defined in Requirement 4, and equal ordered results from repeated evaluation of equal inputs and from permutations of Derived_Corpus entry order.
6. THE Typing_Less_Feature SHALL include normalization property tests that verify normalization idempotence and exact Typeable_Word classification for generated strings of 0 through 65 Unicode code points, including lengths 0, 1, 64, and 65 and strings containing U+0020 spaces, ASCII lowercase letters, digits, and unsupported characters.
7. THE Typing_Less_Feature SHALL include counter property tests that verify every mode-specific formula in Requirement 8, non-negative Savings_Delta clamping, cumulative addition of Savings_Deltas for accepted predictions, and Session initialization at zero.
8. THE Typing_Less_Feature SHALL include corpus property tests that verify serialization followed by loading preserves the exact order, Normalized_Word, and count of generated valid Derived_Corpus lists containing 0 through 10,000 entries, and that Corpus_Builder output follows the Requirement 2 sorting rules deterministically and retains only the first 10,000 eligible distinct words for generated source lists containing 0 through 10,001 entries, including a 10,001-eligible-word boundary case.
9. THE Typing_Less_Feature SHALL include independent one-switch UI tests that use only Space Counted_Press input events, classify each tap and hold by the existing Dash_Limit, and, before each of the four prediction outcomes, start with Prediction_Chooser closed, a non-empty Current_Prefix, and exactly three ordered Suggestions; enter Prediction_Entry_Code `---.` as hold Space, hold Space, hold Space, tap Space, then Letter_Gap; verify Prediction_Chooser opens exactly once with message text unchanged; complete Selector_Codes `..`, `.-`, `-.`, and `--` as tap-tap, tap-hold, hold-tap, and hold-hold in separate scenarios; verify that the first three scenarios accept Suggestions 1, 2, and 3 respectively and that the fourth preserves Current_Word and appends exactly one U+0020 space; and verify in one further scenario that one subsequent Undo_Action entered as four hold Space presses followed by Letter_Gap after an accepted prediction applies the ordinary Undo_Action behavior defined in Requirement 1 and leaves Session_Counter unchanged.
10. THE Typing_Less_Feature SHALL include mode-parity UI tests that repeat each of the four prediction outcomes from criterion 9 from the same corresponding initial state; enter Prediction_Entry_Code `---.` as J, J, J, F, then Letter_Gap in 2-switch mode and as J, J, J, F, Space End letter in 3-switch mode; verify Prediction_Chooser opens exactly once with message text unchanged; complete prediction Selector_Codes `..`, `.-`, `-.`, and `--` as F-F, F-J, J-F, and J-J respectively; use no switch input outside the current F/J mapping in 2-switch mode or the current F/J/Space mapping in 3-switch mode; and verify for every scenario the same final message text as the corresponding one-switch outcome and the mode-specific Session_Counter result required by Requirements 8 and 9.
11. THE Typing_Less_Feature SHALL include keyboard-only UI tests that use Tab and Enter without any pointer event to activate Suggestions 1, 2, and 3 from a three-Suggestion list and the keep-typed-word button, and verify the corresponding final message text.
12. THE Typing_Less_Feature SHALL include accessibility tests that verify a decoded character producing a changed final ordered Suggestion_List is the only permitted cause of a prediction announcement, each changed list produces at most one announcement, and unchanged lists, pending raw symbols, and one buffered selector symbol produce none.
13. THE Typing_Less_Feature SHALL configure every network-capable service boundary in tests to use a fake that makes zero real network calls.
14. THE Typing_Less_Feature SHALL include independent reserved-code compatibility UI tests in each Switch_Mode that complete every tested pattern by mapping each dot to tap Space and each dash to hold Space under the existing Dash_Limit followed by Letter_Gap in 1-switch mode, each dot to F and each dash to J followed by Letter_Gap in 2-switch mode, and each dot to F and each dash to J followed by Space End letter in 3-switch mode; from a state with a non-empty Current_Prefix and 1 to 3 Suggestions, verify completed Prediction_Entry_Code `---.` opens Prediction_Chooser exactly once, changes no message character, and produces no decoded message character; from an equivalent eligible state in separate scenarios, verify Space code `..--` applies exactly one existing Space_Action without opening Prediction_Chooser, Confirm code `.-.-` emits exactly one existing confirm event without opening Prediction_Chooser, and pattern `---..` decodes and applies digit 8 exactly once without opening Prediction_Chooser before or after pattern completion; and, in separate fallback scenarios, verify completed Prediction_Entry_Code `---.` reports the exact pattern once through existing invalid-pattern handling, keeps Prediction_Chooser closed, changes no message character, and leaves Session_Counter unchanged both when Current_Prefix is empty and when Current_Prefix is non-empty with zero Suggestions.
15. WHEN implementation validation runs, THE Typing_Less_Feature SHALL produce exit status 0 from `npm test`, `npm run lint`, and `npm run build`, with zero failed tests, zero skipped or todo tests required by criteria 1 through 14, and zero lint, type-check, or build errors.
