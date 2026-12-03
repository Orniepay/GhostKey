# Requirements Document

## Introduction

The main screen is the first React UI for Ghost Key. It connects the existing pure Morse logic in `src/core/morse/` (`transition`, `computeHoldProgress`, `decodePattern`, `applyDecodeResult`, `matchingCharacters`) to the browser. It adds switch input from the keyboard and pointer, a hold animation (pumpkin, progress ring, angel piece, ghost), a telegraph tape, the Morse chart, a message area, speech, an SOS prompt with a lantern alert, and settings. It also removes the Vite starter content.

Browser code (the clock, keyboard and pointer events, speech, audio, `localStorage`, `matchMedia`) stays out of `src/core/`. It lives in `src/hooks/`, `src/services/`, `src/components/`, and `src/features/`, as `structure.md` requires. This spec follows `accessibility.md`, `design-system.md`, `morse-rules.md`, `structure.md`, `tech.md`, and `testing-standards.md`.

Out of scope: the calibration screen, autocorrect suggestions, word prediction, AI phrase expansion, the "Try it" start screen, the "Show to caregiver" view, sending SOS to another device or person, and the animated scene layers (fog, bats, stars).

Eight decisions are made in this document. The user has accepted all eight as written:
- **SOS confirm versus undo.** `accessibility.md` rule 6 says a single press of any switch confirms, and the undo code `----` cancels. Undo needs four presses, so the first press of undo would confirm. This spec resolves it as follows: while the SOS prompt is open, a counted dot press confirms, and a dash press starts the undo code. A visible "Cancel" button also cancels.
- **One-switch access to Speak again, settings, and the lantern dismiss.** The core has only four special codes. While the message is empty, the confirm code repeats the last spoken message. The undo code also dismisses the lantern alert. For now, the settings (Calm_Mode and Switch_Mode) can be changed only by keyboard or pointer, not by one switch. This is a known limit against accessibility rule 1. It stays until a new special code or the scanning mode exists.
- **Space is reserved for the switch.** The Space key never activates a focused button. Buttons activate with Enter or a pointer click.
- **Glow without filter animation.** The design system draws the glow with a CSS `drop-shadow`. The hold animation may animate only `transform` and `opacity`, so the glow is a separate layer whose opacity changes.
- **Progress ring set per frame.** The ring fill may set the SVG `stroke-dashoffset` directly on each animation frame, with no CSS transition. The rule that only `transform` and `opacity` change applies to CSS transitions and CSS animations, not to this per-frame attribute.
- **Durations.** The pumpkin-to-ghost change and the Angel_Piece fade-out last 250 ms. The ghost glow after a dash release lasts 500 ms.
- **Spoken message.** After the confirm code speaks a non-empty message, the message area is cleared, and the spoken text is kept as the last spoken message.
- **Tests need packages that are not installed.** React Testing Library and jsdom are not in `package.json`. The user has approved installing `jsdom`, `@testing-library/react`, and `@testing-library/dom` as dev dependencies. They are installed when the first UI test task needs them, and not before. Nothing is installed by this spec.

## Glossary

- **Main_Screen**: The React screen in `src/App.tsx` and `src/features/` that contains every part named in this glossary.
- **Switch_Controller**: The hook and service code that turns keyboard events, pointer events, and the clock into core `InputEvent` values and keeps the core `InputState`.
- **Core_Pipeline**: The existing core functions used in sequence: `transition`, then `decodePattern` on the finished pattern, then `applyDecodeResult` on the message.
- **Clock**: The single browser function that returns `performance.now()` in milliseconds. Every timestamp sent to the core comes from the Clock.
- **Frame_Loop**: The `requestAnimationFrame` loop that sends `time-passed` events.
- **Switch_Mode**: One of `one-switch`, `two-switch`, or `three-switch`, the same values as the core `SwitchMode`.
- **Press_Button**: The large on-screen button that acts as a switch with pointer down and pointer up. In 1-switch mode it is one button. In 2-switch mode it is two buttons (dot and dash). In 3-switch mode it is three buttons (dot, dash, and next letter).
- **Hold_Icon**: The component that shows the pumpkin, progress ring, Angel_Piece, and ghost, or the calm dot and dash mark.
- **Hold_Progress**: The `holdProgress` value (0 to 1) returned by `computeHoldProgress`.
- **Dash_Limit**: The `dashLimitMs` value in the core `TimingSettings`.
- **Progress_Ring**: The ring around the pumpkin that fills clockwise with the Hold_Progress.
- **Angel_Piece**: The halo and wings drawn over the pumpkin while the `main` switch is held in 1-switch mode. It is drawn from the halo files `halo-default.svg`, `halo-top.svg`, `halo-middle.svg`, and `halo-bottom.svg` and the wing files `wing-top.svg`, `wing-middle.svg`, and `wing-bottom.svg` in `src/assets/icons/`. Each file has the same canvas size as `pumpkin-body.png` and is drawn at its own position, so it needs no extra positioning. It is not the Progress_Ring.
- **Angel_Frame**: One picture of the Angel_Piece: one halo file and one wings file. In hold order: frame 0 is `halo-default.svg` (above the pumpkin's head) with `wing-middle.svg` (level wings); frame 1 is `halo-top.svg` (around the top) with `wing-top.svg` (raised wings); frame 2 is `halo-middle.svg` (around the middle) with `wing-middle.svg`; frame 3 is `halo-bottom.svg` (around the bottom) with `wing-bottom.svg` (lowered wings). The halo drops down the pumpkin while the wings flap once.
- **Ghost_Glow**: The soft white and lilac glow (`--ghost-glow` and `--ghost-glow-soft`) behind the ghost after a dash: a ghost's own colors, not the pumpkin's candle orange.
- **Lit_Face**: The `pumpkin-face-lit.svg` layer drawn over `pumpkin-body.png`.
- **Reduced_Motion**: The state in which the device reports `prefers-reduced-motion: reduce`.
- **Halloween_Mode**: The default theme with the painted scene, pumpkins, ghosts, and glow.
- **Calm_Mode**: The plain theme with a paper-like background, no scene, no glow, no animation, and dot and dash marks in place of pumpkins and ghosts.
- **Telegraph_Tape**: The strip that shows the pending pattern and the finished patterns of entered letters, with dividers between letters.
- **Morse_Chart**: The always-visible reference of the 39 supported characters and the 4 special codes (space, confirm, undo, SOS), 43 entries in total.
- **Message_Area**: The area that shows the message text held in the core `EditingState`.
- **Speech_Service**: The module in `src/services/` that wraps the browser's `speechSynthesis`.
- **Last_Spoken_Message**: The text most recently passed to the Speech_Service for speaking.
- **Say_It_Again_Button**: The button that speaks the Last_Spoken_Message again.
- **SOS_Prompt**: The large "Send SOS alert?" prompt that opens after the SOS code.
- **Lantern_Alert**: The full-screen alert shown after the SOS_Prompt is confirmed.
- **Alert_Tone**: The repeating tone played on this device while the Lantern_Alert is shown.
- **Alert_Audio_Service**: The module in `src/services/` that plays and stops the Alert_Tone.
- **Settings_Panel**: The controls for Calm_Mode and Switch_Mode.
- **Settings_Store**: The module in `src/services/` that reads and writes the saved settings in `localStorage`.
- **Saved_Settings**: The object `{ calmMode: boolean, switchMode: Switch_Mode }`. The defaults are `calmMode: false` and `switchMode: one-switch`.
- **Live_Region**: The visually hidden element with `role="status"` and `aria-live="polite"` that announces decoded letters and press results.
- **Tokens_File**: `src/styles/tokens.css`, which defines every color as a CSS custom property for both modes.
- **Angel_Frame_Table**: The one table, `ANGEL_FRAMES` in `HoldIcon.tsx` (with `HALO_ART` and `WING_ART`), that names the halo and wings files and the order of the Angel_Frames, so that changing the art or the order changes only that table. If a halo or wings file fails to load, the Angel_Piece is one simple placeholder shape marked with a `PLACEHOLDER(design):` comment.
- **Starter_Content**: The Vite template demo in `src/App.tsx`, `src/App.css`, `src/index.css`, `src/assets/hero.png`, `src/assets/react.svg`, `src/assets/vite.svg`, and any file used only by those.

## Requirements

### Requirement 1: Keyboard and pointer switches

**User Story:** As a user with one, two, or three reliable movements, I want to use keyboard keys or a large on-screen button as my switches, so that I can write with the movements I have.

#### Acceptance Criteria

1. WHILE the Switch_Mode is `one-switch`, WHEN the Space key goes down and the `main` switch is not held, THE Switch_Controller SHALL send a `press-start` event for the `main` switch.
2. WHILE the Switch_Mode is `one-switch`, WHEN the Space key goes up and the `main` switch is held, THE Switch_Controller SHALL send a `press-end` event for the `main` switch.
3. WHILE the Switch_Mode is `two-switch` or `three-switch`, WHEN the F key goes down or up, THE Switch_Controller SHALL send a `press-start` or `press-end` event for the `dot` switch.
4. WHILE the Switch_Mode is `two-switch` or `three-switch`, WHEN the J key goes down or up, THE Switch_Controller SHALL send a `press-start` or `press-end` event for the `dash` switch.
5. WHILE the Switch_Mode is `three-switch`, WHEN the Space key goes down or up, THE Switch_Controller SHALL send a `press-start` or `press-end` event for the `next` switch, which is shown to the user as "End letter". WHILE the Switch_Mode is `two-switch`, THE Switch_Controller SHALL map no switch to the Space key.
6. THE Switch_Controller SHALL match the F and J keys whether Caps Lock or Shift makes the key value uppercase or lowercase. The keys are defined in one place, `SWITCH_KEYS` in `src/hooks/switch-key-mapping.ts`. (F and J sit far apart and have the bumps a user can feel; Space is the biggest key.)
7. WHEN a key goes down or up for a key that the current Switch_Mode maps to a switch, THE Switch_Controller SHALL call `preventDefault` on the event, including repeated key-down events of a held key.
8. IF a key-down or key-up event has the Control, Alt, or Meta modifier active, THEN THE Switch_Controller SHALL send no input event, SHALL NOT call `preventDefault`, and SHALL leave the browser's default action in place.
9. WHEN a pointer goes down on a Press_Button, THE Switch_Controller SHALL send a `press-start` event for the switch of that button, and WHEN that pointer goes up, THE Switch_Controller SHALL send the matching `press-end` event.
10. WHILE a pointer is down on a Press_Button, THE Switch_Controller SHALL keep the press active when the pointer moves outside the button, until the pointer goes up or the browser cancels the pointer.
11. WHILE the Switch_Mode is `one-switch`, THE Main_Screen SHALL show one Press_Button for the `main` switch.
12. WHILE the Switch_Mode is `two-switch`, THE Main_Screen SHALL show two Press_Buttons, one for `dot` and one for `dash`.
13. WHILE the Switch_Mode is `three-switch`, THE Main_Screen SHALL show three Press_Buttons, one for `dot`, one for `dash`, and one for `next`, labeled "Dot", "Dash", and "End letter" with their key chips F, J, and Space.
14. THE Press_Button SHALL have an accessible name that contains both the name of its switch and the key that works the same way, in the form "Switch, or Space key" for `main`, "Dot switch, or F key" for `dot`, "Dash switch, or J key" for `dash`, and "End letter switch, or Space key" for `next`.
15. WHEN the window loses focus or the browser cancels a pointer while a switch is held, THE Switch_Controller SHALL send exactly one `press-end` event for each held switch, so that no switch stays held without a real press.
16. IF a key or pointer event arrives for a switch that the current Switch_Mode does not have, THEN THE Switch_Controller SHALL send no input event for that event.
17. WHEN a key-down event repeats for a key whose switch is already held, THE Switch_Controller SHALL send no additional `press-start` event, so that one physical press produces exactly one `press-start` and one `press-end`.
18. WHEN the Switch_Mode changes while one or more switches are held, THE Switch_Controller SHALL send exactly one `press-end` event for each held switch before the new Switch_Mode takes effect.
19. THE Main_Screen SHALL show a one-line hint under the Press_Buttons: "Tap for a dot. Hold for a dash." in `one-switch` mode; "F for dot, J for dash" in `two-switch` mode; and "F for dot, J for dash, Space ends the letter" in `three-switch` mode, with a pumpkin emoji before "dot" and a ghost emoji before "dash" in Halloween_Mode only. THE hint SHALL separate its parts with commas and SHALL NOT contain a middle dot (`·`), which looks like a Morse dot.
20. WHEN a pointer press or release reaches a Press_Button, THE Switch_Controller SHALL send events only for that button's own switch, even though `main` and `next` share the Space key.

### Requirement 2: Input pipeline and time

**User Story:** As a user, I want every press and every pause to be handled by the Morse core with accurate times, so that my letters are decoded the same way every time.

#### Acceptance Criteria

1. WHEN the Switch_Controller handles a browser key or pointer event that produces a `press-start` or `press-end` event, THE Switch_Controller SHALL set `atMs` to the value the Clock returns during that same handler call, and SHALL NOT use the browser event's own timestamp.
2. THE Main_Screen SHALL read the current time only through the Clock.
3. WHILE the core `pendingPattern` is not empty or any switch is held, THE Frame_Loop SHALL send exactly one `time-passed` event per animation frame, with `atMs` set to the Clock value read in that frame.
4. WHILE the core `pendingPattern` is empty and no switch is held, THE Frame_Loop SHALL send no events and SHALL have no animation frame request pending.
5. WHEN the core `transition` returns a non-null `finishedPattern`, THE Core_Pipeline SHALL call `decodePattern` exactly once with that pattern, and then call `applyDecodeResult` exactly once with the current message state and the decode result.
6. WHEN the core `transition` returns a null `finishedPattern`, THE Core_Pipeline SHALL NOT call `decodePattern` or `applyDecodeResult`, and SHALL leave the message state unchanged.
7. WHEN the Main_Screen is unmounted, THE Switch_Controller SHALL remove all key, pointer, and window listeners it added and SHALL cancel any pending animation frame request, so that no event reaches the core after unmount.
8. WHEN the Switch_Mode changes, THE Switch_Controller SHALL send exactly one core `mode-change` event with the new mode, and SHALL send it before any later `press-start`, `press-end`, or `time-passed` event.
9. THE Switch_Controller SHALL process each input event synchronously in the handler that received it, with no timer, debounce, or animation wait before the event reaches the core.
10. IF a held switch is released before the first `time-passed` event of the next animation frame, THEN THE Switch_Controller SHALL still send the `press-end` event with its own Clock value, and SHALL NOT drop or merge it with a `time-passed` event.
11. IF the Clock returns a value lower than the previous value it returned, THEN THE Switch_Controller SHALL send the event with the previous (higher) value as `atMs`, so that event times never decrease, and SHALL keep the message state unchanged by this correction.
12. FOR ALL sequences of valid input events with non-decreasing times, THE Core_Pipeline SHALL produce the same message text as applying `transition`, `decodePattern`, and `applyDecodeResult` directly to the same events.

### Requirement 3: Hold icon source and lit face

**User Story:** As a user, I want the pumpkin to light up while I hold the switch, so that I see right away that my press registered.

#### Acceptance Criteria

1. WHILE the Switch_Mode is `one-switch` and the `main` switch is held, THE Hold_Icon SHALL compute the Hold_Progress on each animation frame by calling `computeHoldProgress` with the press start time of the `main` switch, the Clock value, and the Dash_Limit, and SHALL draw the resulting progress in the same frame. Because the core input state does not change while time passes during a hold, THE Input_Area SHALL ask for a redraw on every animation frame while the `main` switch is held, so the ring fills, the Angel_Piece steps through its Angel_Frames, and the pumpkin turns into the ghost during the press. The redraw only reads the Clock and SHALL send no input event.
2. THE Hold_Icon SHALL take every progress value and every dash decision it draws from `computeHoldProgress`, and SHALL use no timer of its own to decide progress or dash.
3. WHILE any switch is held in Halloween_Mode, THE Hold_Icon SHALL show the Lit_Face at opacity 1.0, and THE Hold_Icon SHALL show the Lit_Face at opacity 0 while no switch is held, with no time limit on how long the held state may last.
4. WHILE any switch is held in Halloween_Mode and Reduced_Motion is off, THE Hold_Icon SHALL fade the Lit_Face and its glow layer in over 100 to 300 ms after the press and out over 100 to 300 ms after the release, with opacity changing in one direction during each fade, and SHALL NOT change them from dark to lit more than 3 times in any 1 second.
5. WHILE the Switch_Mode is `two-switch` or `three-switch` and the `dot` switch is held, THE Hold_Icon SHALL show the lit pumpkin and SHALL draw no Progress_Ring.
6. WHILE the Switch_Mode is `two-switch` or `three-switch` and the `dash` switch is held, THE Hold_Icon SHALL show the ghost with the Ghost_Glow.
7. THE Hold_Icon SHALL draw each icon as one SVG with a body layer (`<image>` of the PNG) and a face layer (`<image>` of the face SVG) of the same width and height.
8. THE Hold_Icon SHALL draw each PNG at a rendered width of exactly 75% of the pixel width of that PNG file (192 CSS pixels for the 256-pixel files), so no PNG is stretched past its file size.
9. IF the pumpkin and face layers are offset from each other by more than 1 pixel in the rendered icon, THEN THE Hold_Icon SHALL correct them with one offset constant and SHALL leave the files in `src/assets/icons/` unchanged.
10. WHEN a switch press or release occurs while Reduced_Motion is on, THE Hold_Icon SHALL change the Lit_Face opacity between 0 and 1.0 within one animation frame and SHALL use no fade.
11. IF the body layer or the face layer fails to load, THEN THE Hold_Icon SHALL keep the other layer displayed, SHALL keep accepting and registering switch presses, and SHALL show the placeholder shape required by criterion 12 of Requirement 7 in place of the failed layer, together with a text label naming the missing icon.
12. WHILE Halloween_Mode is off, THE Hold_Icon SHALL draw no Lit_Face glow layer and SHALL keep a visible held-state indication.

### Requirement 4: Progress ring and angel piece

**User Story:** As a user, I want to see how close my press is to becoming a dash, so that I know when to let go.

#### Acceptance Criteria

1. WHILE the Switch_Mode is `one-switch` and the `main` switch is held, THE Progress_Ring SHALL show a filled fraction equal to the Hold_Progress (clamped to the range 0 to 1), filling clockwise from the top, and SHALL update within 50 ms of each change in Hold_Progress.
2. THE Progress_Ring SHALL sit on a track that is always drawn, including when the Hold_Progress is 0, and that is drawn at no more than 50% of the opacity of the filled ring but above 0% opacity.
3. WHILE Halloween_Mode is on, THE Progress_Ring SHALL be drawn in `--glow`, and WHILE Calm_Mode is on, THE Progress_Ring SHALL be drawn in `--accent`.
4. WHILE the Switch_Mode is `one-switch` and the `main` switch is held and Halloween_Mode is on and Reduced_Motion is off, THE Hold_Icon SHALL show the Angel_Frame for the Hold_Progress, splitting the hold into four equal parts: frame 0 below 0.25, frame 1 from 0.25, frame 2 from 0.5, and frame 3 from 0.75 up to and including 1. So the halo is above the pumpkin's head at a Hold_Progress of 0, around the middle of the pumpkin at 0.5, and around its bottom at 1. Around each change from one frame to the next, the two frames fade into each other over half of one part of the hold (a quarter part before the change and a quarter part after), so the halo never jumps; the halo files always add up to full opacity, and so do the wings files. The fade is set by the Hold_Progress on each animation frame, not by a CSS transition, and nothing moves.
5. WHILE the Switch_Mode is `one-switch` and the `main` switch is held and Halloween_Mode is on and Reduced_Motion is off and the Hold_Progress is below 1, THE Angel_Piece SHALL be fully visible, with an opacity of 1, at every Hold_Progress from 0 up to but not including 1, and SHALL appear at full opacity at once when the press starts, with no fade-in.
6. FOR ALL Hold_Progress values from 0 to 1, THE Hold_Icon SHALL map a larger Hold_Progress to an Angel_Frame no earlier than the Angel_Frame for a smaller Hold_Progress (monotonic mapping), so the halo never goes back up during a hold.
7. THE Hold_Icon SHALL expose the Progress_Ring fraction, the Angel_Frame number, and the Angel_Piece opacity as values that tests can read.
8. THE Progress_Ring and THE Angel_Piece SHALL be hidden from screen readers with `aria-hidden="true"`.
9. WHILE the Switch_Mode is `two-switch` or `three-switch`, THE Hold_Icon SHALL show no Progress_Ring and no Angel_Piece.
10. WHEN the `main` switch is released, THE Hold_Icon SHALL return the Progress_Ring fraction to 0, and the Angel_Piece to Angel_Frame 0, within 100 ms, except that while the ghost shows after a dash (criterion 4 of Requirement 5) the Angel_Piece stays at Angel_Frame 3 as it fades out.
11. WHILE Halloween_Mode is on and Reduced_Motion is on and the Switch_Mode is `one-switch` and the `main` switch is held, THE Hold_Icon SHALL show no Angel_Piece at any Hold_Progress, and SHALL expose an Angel_Piece opacity of 0.
12. WHILE Calm_Mode is on, THE Hold_Icon SHALL show no Angel_Piece, and SHALL show only the Progress_Ring.

### Requirement 5: Becoming the ghost and release

**User Story:** As a user, I want the pumpkin to turn into a ghost at the exact moment a release would give a dash, so that I never guess.

#### Acceptance Criteria

1. WHEN the Hold_Progress reaches exactly 1 and Halloween_Mode is on and Reduced_Motion is off, THE Hold_Icon SHALL fade the pumpkin out and the ghost in over 250 ms, starting in the same render in which the Hold_Progress reaches 1.
2. WHEN the Hold_Progress reaches exactly 1 and Halloween_Mode is on and Reduced_Motion is off, THE Hold_Icon SHALL fade the Angel_Piece out, from opacity 1 to 0, over the same 250 ms, showing Angel_Frame 3 (the halo around the bottom) until it is gone.
3. WHEN the `main` switch is released and the Hold_Progress at the release is below 1 in Halloween_Mode with Reduced_Motion off, THE Hold_Icon SHALL show Angel_Frame 0 (the halo back above the pumpkin's head) and fade the Angel_Piece out, from opacity 1 to 0, over 250 ms.
4. WHEN the `main` switch is released and the Hold_Progress at the release is 1, THE Hold_Icon SHALL show the Ghost_Glow for 500 ms, counted from the moment of release.
5. WHEN the 500 ms of the Ghost_Glow have passed, THE Hold_Icon SHALL show the pumpkin again with a Hold_Progress of 0 and an empty Progress_Ring, ready for the next press.
6. WHEN the `main` switch is pressed again during the release animation (the 250 ms Angel_Piece fade, or the 500 ms Ghost_Glow), THE Hold_Icon SHALL stop that animation, show the pumpkin, and start the new hold from a Hold_Progress of 0 within 100 ms of the press.
7. THE Hold_Icon SHALL decide ghost versus pumpkin from the `isDash` value of `computeHoldProgress`, so that the ghost is shown if and only if a release at that moment gives a dash, and the pumpkin is shown whenever the Hold_Progress is below 1.
8. WHEN a press ends, THE Live_Region SHALL announce the result of the press as exactly one of the words "dot" or "dash" once per press, and THE Progress_Ring SHALL NOT be announced while it fills.
9. IF Halloween_Mode is off or Reduced_Motion is on, THEN THE Hold_Icon SHALL switch between pumpkin and ghost, and show no Angel_Piece, in 0 ms with no fade, and the 500 ms Ghost_Glow display time in criterion 4 SHALL still apply.
10. WHEN the `main` switch is released and the Hold_Progress at the release is below 1, THE Hold_Icon SHALL keep showing the pumpkin and SHALL NOT show the ghost or the Ghost_Glow at any time during that release.

### Requirement 6: Reduced motion and calm mode

**User Story:** As a user who is sensitive to motion or who wants a plain screen, I want the hold display to stay clear without movement, so that I can still see my progress.

#### Acceptance Criteria

1. WHILE Reduced_Motion is on, THE Hold_Icon SHALL keep the Progress_Ring filling in step with the Hold_Progress, so that the filled share of the ring equals the Hold_Progress (0 to 1) at every update.
2. WHILE Reduced_Motion is on, THE Hold_Icon SHALL show no Angel_Piece.
3. WHILE Reduced_Motion is on, WHEN the Hold_Progress reaches 1, THE Hold_Icon SHALL swap the pumpkin for the ghost in a single render, with a fade duration of 0 ms.
4. WHILE Reduced_Motion is on, THE Hold_Icon SHALL switch the Lit_Face and the Ghost_Glow on and off with a fade duration of 0 ms and a position change of 0 px.
5. WHILE Reduced_Motion is on, THE Main_Screen SHALL run no CSS transition, CSS animation, or scene animation with a duration above 0 ms. THE Progress_Ring SHALL keep filling through the per-frame `stroke-dashoffset` value, which is not a CSS transition.
6. WHILE Calm_Mode is on, THE Hold_Icon SHALL show a dot mark in place of the pumpkin and a dash mark in place of the ghost, and SHALL show no Angel_Piece.
7. WHILE Calm_Mode is on, THE Progress_Ring SHALL fill in step with the Hold_Progress, and WHEN the Hold_Progress reaches 1, THE Hold_Icon SHALL change the dot mark to the dash mark with a fade duration of 0 ms.
8. WHILE Calm_Mode is on, THE Main_Screen SHALL show no scene image, no glow, and no animation, where no animation means no CSS transition or CSS animation with a duration above 0 ms. THE Progress_Ring SHALL keep filling through the per-frame `stroke-dashoffset` value, which is not a CSS transition.
9. WHEN the device's reduced-motion setting changes while the Main_Screen is open, THE Main_Screen SHALL apply the new setting within 1 second, without a reload, and without losing the current Hold_Progress, the entered message, or the Calm_Mode state.
10. WHILE Reduced_Motion and Calm_Mode are both on, THE Main_Screen SHALL meet every criterion of this requirement for Calm_Mode and every criterion for Reduced_Motion at the same time.
11. WHEN Calm_Mode is switched on or off while the Main_Screen is open, THE Main_Screen SHALL apply the change within 1 second, without a reload, and without losing the current Hold_Progress or the entered message.

### Requirement 7: Animation limits and art files

**User Story:** As a team member, I want the animation to be light, safe, and easy to update when the final art arrives, so that nothing breaks and each swap is quick.

#### Acceptance Criteria

1. THE Hold_Icon SHALL limit every CSS transition and CSS animation of the hold animation to the `transform` and `opacity` properties. THE Hold_Icon MAY set the Progress_Ring `stroke-dashoffset` directly on each animation frame, with no CSS transition on `stroke-dashoffset`.
2. THE Hold_Icon SHALL animate the glow only through the `opacity` of a separate glow layer, and SHALL NOT animate a CSS `filter` property.
3. THE Hold_Icon SHALL limit every glow and other effect to at most 3 on-off cycles in any 1000 ms window.
4. THE Hold_Icon SHALL use the files `pumpkin-body.png`, `pumpkin-face-lit.svg`, `ghost-body.png`, `ghost-face.svg`, `calm-dot.svg`, and `calm-dash.svg` from `src/assets/icons/`.
5. WHILE Halloween_Mode is active, THE Main_Screen SHALL show `src/assets/scenes/halloween-background.png` as the background, with an empty `alt` text, covering 100% of the viewport width and height at any window size with no empty gap.
6. WHILE a halo or wings file of the Angel_Piece does not exist or fails to load, THE Hold_Icon SHALL draw the Angel_Piece as one simple placeholder shape in place of the halo and wings files.
7. THE Hold_Icon SHALL mark the placeholder shape of the Angel_Piece with a `PLACEHOLDER(design):` comment placed directly above the code that draws it.
8. THE Hold_Icon SHALL name the halo and wings files and the order of the Angel_Frames in the one Angel_Frame_Table, so that changing the art or the order changes only that table.
9. THE Hold_Icon SHALL draw every halo and wings file on a canvas with the same pixel width and height as `pumpkin-body.png`, at the file's own position, so that no file needs extra positioning. It SHALL draw the wings after the halo, so raised wings show over the wide halo, and SHALL keep every halo and wings file in the page while the Angel_Piece is shown, so each file has loaded before its Angel_Frame comes up.
10. THE Hold_Icon SHALL leave every file in `src/assets/`, including the halo and wings files, byte-for-byte unchanged.
11. WHILE Calm_Mode is active, THE Main_Screen SHALL take the color of the calm dot mark and the calm dash mark from CSS tokens, and SHALL NOT show the fixed black of the SVG files.
12. IF any file listed in criterion 4, or any halo or wings file of the Angel_Piece, fails to load, THEN THE Hold_Icon SHALL stay visible and keep responding to presses, SHALL show a simple placeholder shape in place of that failed image only, and SHALL keep the message text and the Morse tape unchanged. An error thrown by the Hold_Icon itself is handled by criterion 2 of Requirement 8.

### Requirement 8: Animation never changes input

**User Story:** As a user, I want my presses to count exactly the same whatever the screen is doing, so that a slow computer or a missing image never changes my letters.

#### Acceptance Criteria

1. THE Hold_Icon SHALL receive the Hold_Progress and the held state as read-only values and SHALL NOT call the Switch_Controller.
2. IF the Hold_Icon throws an error, THEN THE Main_Screen SHALL keep processing input events and decoding letters, SHALL keep every pattern and letter entered so far unchanged, and SHALL show a plain fallback in place of the whole Hold_Icon within 100 milliseconds of the failure. A failed image load is not a thrown error and is handled by criterion 12 of Requirement 7.
3. WHILE an animation is running, THE Switch_Controller SHALL process each key and pointer event at the time it happens, using the Clock value read in the handler, with no wait for the animation to end.
4. FOR ALL sequences of input events, THE Main_Screen SHALL produce the same finished patterns whether the Hold_Icon is shown or not shown.
5. WHILE the device asks for reduced motion, THE Main_Screen SHALL produce the same finished patterns for any sequence of input events as when it does not ask for reduced motion.
6. WHEN a key or pointer event is received while the Hold_Icon is loading, failed, or hidden, THE Switch_Controller SHALL count the press as a dot or dash using the same timing limits as when the Hold_Icon is shown.

### Requirement 9: Telegraph tape

**User Story:** As a user, I want a strip that shows my dots and dashes, so that I can see what I have entered.

#### Acceptance Criteria

1. THE Telegraph_Tape SHALL show the finished patterns of the entered letters, oldest on the left and newest on the right, with exactly one divider between each two adjacent letters, and no divider before the first letter or after the last finished letter.
2. WHILE the core `pendingPattern` is not empty, THE Telegraph_Tape SHALL show the pending pattern after the last divider, one symbol for each character in the pattern, in the order the characters were entered. IF at least one finished pattern exists, THEN a divider SHALL separate the last finished pattern from the pending pattern.
3. WHILE Halloween_Mode is on, THE Telegraph_Tape SHALL draw each `.` as a small pumpkin and each `-` as a small ghost.
4. WHILE Calm_Mode is on, THE Telegraph_Tape SHALL draw each `.` as `·` and each `-` as `−`.
5. WHEN a pattern finishes and its decode result is `invalid`, THE Telegraph_Tape SHALL mark that pattern as invalid with a visible text label and a distinct shape, and SHALL NOT use color alone. The invalid pattern SHALL stay on the tape until the user removes it with undo.
6. THE Telegraph_Tape SHALL keep every finished pattern in view or scrollable, and SHALL NOT remove a pattern because of time or because the tape is full. WHERE the tape content is wider than the tape, THE Telegraph_Tape SHALL be scrollable with a keyboard alone.
7. WHEN a new symbol or pattern is added, THE Telegraph_Tape SHALL scroll so that the newest symbol is fully visible within 100 ms. WHILE the user's device asks for reduced motion, THE Telegraph_Tape SHALL jump to the newest symbol without animated scrolling.
8. THE Telegraph_Tape SHALL be drawn as a glowing glass strip in Halloween_Mode (translucent surface, 1 px hairline border, soft glow) and as a plain paper strip in Calm_Mode.
9. THE Telegraph_Tape SHALL give screen readers the decoded letters, and SHALL hide the individual pumpkin and ghost symbols from screen readers. IF a finished pattern is `invalid`, THEN THE Telegraph_Tape SHALL give screen readers a text statement that an unknown pattern was entered in place of a letter.
10. WHEN the tape has no finished patterns and `pendingPattern` is empty, THE Telegraph_Tape SHALL show an empty strip with a visible text hint that the tape is waiting for the first press, and SHALL give screen readers the same hint.
11. WHEN undo removes a pattern or a symbol, THE Telegraph_Tape SHALL update within 100 ms to show exactly the remaining patterns and pending symbols, with no leftover divider.

### Requirement 10: Morse chart

**User Story:** As a user, I want the full Morse chart always on screen with the matching characters lit, so that I never need to memorize the code.

#### Acceptance Criteria

1. THE Morse_Chart SHALL show all 43 entries of `matchingCharacters('')`, which are the 39 supported characters and the special codes for space, confirm, undo, and SOS.
2. THE Morse_Chart SHALL show each entry with its character or action name and its pattern drawn with dot and dash marks: a dot is a small filled circle and a dash is a rounded bar. THE Morse_Chart SHALL NOT use pumpkins or ghosts; those belong to the Hold_Icon and the Telegraph_Tape.
3. THE Morse_Chart SHALL label each action entry with a text name, using exactly "Space", "Confirm", "Undo", or "SOS".
4. THE Morse_Chart SHALL be on the Main_Screen at all times, with all 43 entries on the page without opening a menu or pressing any switch. WHERE the screen is short or narrow, the page MAY scroll to reach the Morse_Chart.
5. WHEN the core `pendingPattern` changes, THE Morse_Chart SHALL, within 100 ms, highlight exactly the entries returned by `matchingCharacters` for that pending pattern, and SHALL fade all other entries.
6. WHILE the core `pendingPattern` is empty, THE Morse_Chart SHALL highlight all 43 entries.
7. THE Morse_Chart SHALL mark every highlighted entry with a visible cue that does not depend on color or opacity (for example, a thin outline ring), so that a highlighted entry and a faded entry differ when the chart is viewed in grayscale.
8. WHILE the core `pendingPattern` is not empty, THE Morse_Chart SHALL give the highlighted entries a soft amber glow and SHALL dim the other entries to about 30% opacity. THE Morse_Chart SHALL show the SOS special code in the SOS red.
9. THE Morse_Chart SHALL expose each entry to screen readers as a list item whose accessible text contains the entry name followed by its code in words, with "dot" for each dot and "dash" for each dash, separated by spaces (for example, "A, dot dash").
10. WHILE Calm_Mode is on, THE Morse_Chart SHALL draw only the plain dot and dash marks, with no pumpkin or ghost icons and no Halloween effects.
11. THE Morse_Chart SHALL lay out the 39 characters in three columns like the classic international Morse chart (A to M, then N to Z, then 1 to 0 followed by `.`, `,`, and `?`), aligned so that each code starts at the same place in its column, and SHALL show the four special codes as chips under the columns.
12. WHEN a symbol is added to the core `pendingPattern`, THE Morse_Chart SHALL highlight a subset of the entries that were highlighted before the symbol was added (the highlighted set never grows as symbols are added).
13. IF `matchingCharacters` returns no entries for the core `pendingPattern`, THEN THE Morse_Chart SHALL keep all 43 entries visible, SHALL highlight none of them, and SHALL NOT change or clear the `pendingPattern`.
14. WHILE the device's `prefers-reduced-motion` setting is on, THE Morse_Chart SHALL change entries between highlighted and faded with no animation, and SHALL NOT flash any entry more than 3 times per second at any setting.
15. THE Morse_Chart SHALL show a legend next to its title with one dot mark labeled "dot" and one dash mark labeled "dash", drawn with the same marks as the chart entries. The legend SHALL be hidden from screen readers, because every entry already says its code in words.

### Requirement 11: Message area

**User Story:** As a user, I want my message to appear in large text and to change through the Morse codes for space and undo, so that I can write and fix a message with one switch.

#### Acceptance Criteria

1. THE Message_Area SHALL show the `text` of the core `EditingState` in large display text on a glass card, with a slowly blinking caret that is drawn by CSS and is not part of the text.
2. WHEN a letter decodes to a character, THE Message_Area SHALL append that character to the end of the message through `applyDecodeResult` within 100 ms of the decode.
3. WHEN the space code decodes, THE Message_Area SHALL add one space to the end of the message through `applyDecodeResult` within 100 ms of the decode.
4. WHEN the undo code decodes once, THE Message_Area SHALL remove the last character, and WHEN the undo code decodes twice in a row with no other decode result between the two, THE Message_Area SHALL remove the last word, as `applyDecodeResult` defines.
5. IF a letter decodes as `invalid`, THEN THE Message_Area SHALL leave the message text unchanged, AND THE Live_Region SHALL announce, within 500 ms, a message that the pattern is not a letter.
6. WHILE the message is empty, THE Message_Area SHALL show a hint text of at most 8 words, and SHALL hide the hint text as soon as the message has at least 1 character.
7. THE Main_Screen SHALL change no word in the message except through a decode result, and SHALL NOT autocorrect any word.
8. THE Message_Area SHALL be a region with the accessible name "Message" for screen readers.
9. FOR ALL supported characters, adding the character and then decoding the undo code once SHALL return the message text to its previous value.
10. IF the undo code decodes while the message is empty, THEN THE Message_Area SHALL leave the message empty and THE Main_Screen SHALL NOT show an error.
11. WHEN the message grows longer than the visible Message_Area, THE Message_Area SHALL wrap the text onto new lines and SHALL keep the last typed character visible, without removing, truncating, or shortening any part of the message text.

### Requirement 12: Speaking

**User Story:** As a user, I want to speak my message with a code and repeat it with one press, so that people nearby hear me.

#### Acceptance Criteria

1. WHEN the confirm code decodes and the message contains at least one character, THE Speech_Service SHALL cancel any speech in progress and speak the full message text with `speechSynthesis` within 200 ms of the decode.
2. WHEN the Speech_Service starts to speak a message, THE Main_Screen SHALL set the Last_Spoken_Message to that message text and clear the message in the same update.
3. WHEN the confirm code decodes and the message contains zero characters and a Last_Spoken_Message exists, THE Speech_Service SHALL cancel any speech in progress and speak the Last_Spoken_Message again within 200 ms of the decode, leaving the message and the Last_Spoken_Message unchanged.
4. WHEN the Say_It_Again_Button is activated and a Last_Spoken_Message exists, THE Speech_Service SHALL cancel any speech in progress and speak the Last_Spoken_Message again within 200 ms of the activation, leaving the message and the Last_Spoken_Message unchanged.
5. WHEN the Say_It_Again_Button is activated and no Last_Spoken_Message exists, THE Live_Region SHALL announce, within 1 second, that there is nothing to say again.
6. THE Say_It_Again_Button SHALL stay in the keyboard order and stay enabled at all times, including while speech is in progress and while the message is empty.
7. IF the browser has no `speechSynthesis` when a confirm code or Say_It_Again_Button activation asks to speak, THEN THE Main_Screen SHALL leave the message and the Last_Spoken_Message unchanged, show the text "Speech is not available on this device" until the next successful speech or until the page is closed, and keep all input working.
8. IF `speechSynthesis` reports an error after speech has started, THEN THE Main_Screen SHALL announce the error in the Live_Region within 1 second, keep the Last_Spoken_Message, restore the spoken text as the message when the message contains zero characters at that time, leave the message unchanged otherwise, and keep all input working.
9. THE Speech_Service SHALL speak no text that the user did not confirm with the confirm code or the Say_It_Again_Button.
10. THE Speech_Service SHALL make no network call and use no paid service.
11. IF the user cancels speech in progress by starting a new speech request, THEN THE Main_Screen SHALL treat the cancelled speech as not an error and SHALL NOT announce an error for it.

### Requirement 13: SOS prompt

**User Story:** As a user, I want an SOS code that asks me to confirm before an alert starts, so that I get help fast and never raise a false alert by accident.

#### Acceptance Criteria

1. WHEN the SOS code decodes, THE Main_Screen SHALL open the SOS_Prompt with the text "Send SOS alert?" shown as a large title.
2. WHILE the SOS_Prompt is open, WHEN a counted press ends that adds a dot to the pending pattern, THE Main_Screen SHALL confirm the SOS_Prompt and show the Lantern_Alert.
3. WHILE the SOS_Prompt is open, WHEN a counted dash press ends, THE Main_Screen SHALL add the dash to the pending pattern and SHALL keep the SOS_Prompt open.
4. WHILE the SOS_Prompt is open, WHEN the undo code decodes, THE Main_Screen SHALL close the SOS_Prompt, show no Lantern_Alert, and add nothing to the message.
5. WHILE the SOS_Prompt is open, WHEN a letter ends with a pattern that is not the undo code, THE Main_Screen SHALL keep the SOS_Prompt open and add nothing to the message.
6. WHILE the SOS_Prompt is open, THE SOS_Prompt SHALL stay open until the user confirms or cancels, with no time limit.
7. THE SOS_Prompt SHALL contain a "Send alert" button and a "Cancel" button, each reachable and activatable with the keyboard (Tab and Enter) and with a pointer. Activating "Send alert" SHALL confirm the SOS_Prompt as in criterion 2, and activating "Cancel" SHALL close the SOS_Prompt without an alert as in criterion 4.
8. WHEN the SOS_Prompt opens, THE Main_Screen SHALL move keyboard focus to the "Cancel" button.
9. THE SOS_Prompt SHALL use the role `alertdialog` with an accessible name of "Send SOS alert?", and WHEN the SOS_Prompt opens, THE Live_Region SHALL announce that the prompt is open and how to confirm or cancel.
10. WHILE the SOS_Prompt is open, THE SOS_Prompt SHALL show a text line that reads "Short press: send. Undo code: cancel."
11. WHEN the SOS_Prompt is confirmed or cancelled, THE Switch_Controller SHALL clear the pending pattern and held switches with a `mode-change` event for the current Switch_Mode.
12. THE SOS_Prompt SHALL stay on screen in both Halloween_Mode and Calm_Mode.

### Requirement 14: Lantern alert

**User Story:** As a user and as a caregiver, I want a clear full-screen alert with a sound after I confirm SOS, so that people nearby notice and know what is happening.

#### Acceptance Criteria

1. WHEN the SOS_Prompt is confirmed, THE Main_Screen SHALL show the Lantern_Alert over the full screen within 100 milliseconds, covering 100% of the viewport width and height.
2. WHILE Halloween_Mode is on, THE Lantern_Alert SHALL show a full-screen amber bloom made from `--pumpkin` that breathes slowly.
3. WHILE Calm_Mode is on, THE Lantern_Alert SHALL use calm tokens only, with no glow.
4. THE Lantern_Alert SHALL show the text "SOS alert is on" as huge display text, and SHALL show the text "Show this screen to a caregiver. This alert is only on this device." under it.
5. THE Lantern_Alert SHALL NOT state or imply that any person or service was notified.
6. WHEN the Lantern_Alert opens, THE Alert_Audio_Service SHALL start the Alert_Tone within 500 milliseconds.
7. WHILE the Lantern_Alert is shown, THE Alert_Audio_Service SHALL repeat the Alert_Tone with no time limit, and THE Alert_Tone SHALL repeat no more than 2 times in any one second.
8. WHILE Halloween_Mode is on and Reduced_Motion is off, THE Lantern_Alert SHALL change its glow opacity smoothly with a period of at least 2 seconds, so that nothing flashes more than 3 times in any one second.
9. WHILE Reduced_Motion is on or Calm_Mode is on, THE Lantern_Alert SHALL show a steady glow state with no change in opacity, size, or position over time.
10. THE Lantern_Alert SHALL show a button with the visible text and accessible name "Dismiss SOS alert", and THE Lantern_Alert SHALL stay on screen with no time limit until that button is activated or the undo code decodes.
11. WHEN the Lantern_Alert opens, THE Main_Screen SHALL move keyboard focus to the "Dismiss SOS alert" button, and that button SHALL show a visible focus outline.
12. WHEN the Lantern_Alert is dismissed, THE Alert_Audio_Service SHALL stop the Alert_Tone within 200 milliseconds, and THE Main_Screen SHALL return keyboard focus to the Press_Button, or to the first focusable control if the Press_Button is not present.
13. IF the browser cannot play audio, THEN THE Lantern_Alert SHALL still show with all its text and buttons, and THE Live_Region SHALL announce that the sound is not available.
14. WHILE the Lantern_Alert is shown, THE Main_Screen SHALL add no letter to the message, SHALL leave the existing message text unchanged, and SHALL start no second Lantern_Alert, except that the undo code dismisses the alert as described in criterion 17.
15. THE Lantern_Alert SHALL use the role `alert` so that screen readers announce it when it opens.
16. WHEN the SOS_Prompt is confirmed, THE Main_Screen SHALL make no network call.
17. WHEN the undo code decodes while the Lantern_Alert is shown, THE Main_Screen SHALL dismiss the Lantern_Alert with the same result as activating the "Dismiss SOS alert" button.
18. WHEN the Lantern_Alert is dismissed, THE Main_Screen SHALL remove the Lantern_Alert from the screen, SHALL keep the message that was on screen before the alert opened, and SHALL accept new presses again.

### Requirement 15: Settings and saved settings

**User Story:** As a user or caregiver, I want to switch calm mode and the number of switches and have my choice remembered, so that the app is ready the next time.

#### Acceptance Criteria

1. THE Settings_Panel SHALL provide a mode button that names the look it switches to: it shows "Calm mode" (with a moon icon) while Halloween_Mode is on, and "Kiroween mode" (with Person 3's painted pumpkin, `pumpkin-body.png`) while Calm_Mode is on. Its accessible name SHALL be "Switch to Calm mode" or "Switch to Kiroween mode", and it SHALL NOT use `aria-pressed`, because its label flips. (Kiroween mode is the name the screen uses for Halloween_Mode.) THE Settings_Panel SHALL also provide a choice of exactly three options: 1-switch, 2-switch, and 3-switch mode, each with an accessible name, where exactly one option is selected at any time.
2. WHEN the mode button is activated, THE Main_Screen SHALL change between Halloween_Mode and Calm_Mode within 100 ms, without a page reload, and SHALL keep the current message text, telegraph tape, and entered presses unchanged.
3. WHEN a Switch_Mode is chosen, THE Main_Screen SHALL change to that mode within 100 ms, without a page reload, and THE Switch_Controller SHALL send exactly one `mode-change` event that names the chosen mode. IF the chosen mode is already the active mode, THEN THE Switch_Controller SHALL NOT send a `mode-change` event.
4. WHEN a setting changes, THE Settings_Store SHALL save the complete Saved_Settings to `localStorage` within 100 ms.
5. WHEN the Main_Screen starts, THE Settings_Store SHALL read the Saved_Settings before the first screen render and THE Main_Screen SHALL apply them, so that the first render shows the saved Calm_Mode and Switch_Mode with no visible change to the other mode afterward.
6. IF `localStorage` is missing, blocked, or throws when read, THEN THE Settings_Store SHALL return the default Saved_Settings and SHALL NOT throw an error.
7. IF the stored value is not valid JSON, THEN THE Settings_Store SHALL return the default Saved_Settings. IF the stored value is valid JSON but a field is missing or has an unknown value, THEN THE Settings_Store SHALL use the default for each invalid field and SHALL keep each valid field unchanged.
8. THE Settings_Store SHALL write the Saved_Settings as JSON text, and THE Settings_Store SHALL read that text back into an equal Saved_Settings object.
9. FOR ALL valid Saved_Settings objects, reading the written text SHALL produce an equal object (round-trip property).
10. FOR ALL arbitrary stored strings, including the empty string and strings longer than 10,000 characters, THE Settings_Store SHALL return a valid Saved_Settings object and SHALL NOT throw an error.
11. THE Settings_Store SHALL store nothing except the Saved_Settings and SHALL send nothing to a server.
12. IF no Saved_Settings exist, THEN THE Main_Screen SHALL start in Halloween_Mode and 1-switch mode.
13. THE Settings_Panel SHALL activate its controls with Enter or a pointer click, and SHALL NOT activate them with the Space key.
14. IF saving to `localStorage` fails because it is blocked, full, or throws, THEN THE Settings_Store SHALL NOT throw an error, THE Main_Screen SHALL keep the new setting active for the current session, and THE Settings_Panel SHALL show a visible message, readable by a screen reader, that the setting will not be remembered. The message SHALL stay visible until the user dismisses it or the save succeeds on a later change.

### Requirement 16: Accessibility

**User Story:** As a user who may have only one reliable movement, and as a caregiver who may use a screen reader, I want the screen to be fully usable with a keyboard and clear to assistive technology, so that nothing blocks communication.

#### Acceptance Criteria

1. THE Main_Screen SHALL let every control be reached with the Tab key (and Shift+Tab in reverse), in the same order as the visual order from top to bottom and left to right, and SHALL let every control be activated with the Enter key, with no keyboard trap (focus can always move on with Tab).
2. THE Main_Screen SHALL show a visible focus outline of at least 2 px width on every focused control, in both Halloween_Mode and Calm_Mode.
3. THE Main_Screen SHALL use real `button`, `label`, and heading elements, and every control SHALL have a non-empty accessible name that is different from the name of every other control on the screen.
4. WHEN a letter is decoded, THE Live_Region SHALL announce the letter by name (for example "Letter A") within 500 ms.
5. WHEN a press is classified, THE Live_Region SHALL announce exactly one of "dot", "dash", or "press too short, ignored" within 500 ms.
6. WHEN a space, undo, confirm (spoken, or nothing to speak), SOS prompt shown, alert on, alert dismissed, or invalid result occurs, THE Live_Region SHALL announce that event by name within 500 ms.
7. THE Live_Region SHALL use `aria-live="polite"` and SHALL NOT interrupt an announcement that is already being read; announcements that arrive during a reading SHALL be queued and read in order, none dropped.
8. THE Main_Screen SHALL use only colors that come from CSS variables in the Tokens_File.
9. THE Tokens_File SHALL define every token for both Halloween_Mode and Calm_Mode, using the values in "Visual direction (v2)" of `design-system.md`. Calm_Mode SHALL be a separate token set.
10. THE Main_Screen SHALL make the Press_Button the largest control on the screen.
11. THE Main_Screen SHALL use Space Grotesk for display text and Inter for all other text, and every label, prompt, and message SHALL use plain words in sentences of at most 12 words.
12. WHILE Halloween_Mode is on, THE Main_Screen SHALL show the painted scene full-bleed and fixed behind everything, under a dark radial overlay, and SHALL put cards on translucent glass surfaces. THE page background and body SHALL NOT paint over the scene.
13. THE Main_Screen SHALL make no flash or glow change more than 3 times in any one second, and glow SHALL fade in and out rather than strobe.
14. THE Main_Screen SHALL set the page language to English (`en`) and the page title to "Ghost Key".
15. IF a key is pressed that has no meaning for the current Switch_Mode, THEN THE Main_Screen SHALL keep the browser's default action for it (for example, Tab) and SHALL NOT change the message, the Telegraph tape, or the Live_Region.
16. WHILE the device setting `prefers-reduced-motion: reduce` is on, THE Main_Screen SHALL turn off all animations and transitions, except a non-moving change of color or outline that shows press feedback.
17. WHEN a control is removed from the screen while it has focus (for example, the SOS prompt after it is confirmed or cancelled), THE Main_Screen SHALL move focus to the Press_Button within 100 ms.

### Requirement 17: Remove the Vite starter content

**User Story:** As a team member, I want the template demo removed, so that the app shows only Ghost Key.

#### Acceptance Criteria

1. WHEN the Starter_Content removal is complete, THE Main_Screen SHALL have no Starter_Content code or styles left in `src/App.tsx`, `src/App.css`, and `src/index.css`. Those files SHALL contain only Ghost Key content and styles, and each of them SHALL still exist or be replaced by a file that the app imports.
2. WHEN the Starter_Content removal is complete, THE project SHALL NOT contain `src/assets/hero.png`, `src/assets/react.svg`, or `src/assets/vite.svg`. No file in `src/` or `index.html` SHALL import or reference any of these three files, and no other file in `src/assets/` SHALL be deleted unless it is used only by the Starter_Content.
3. THE `index.html` SHALL have the exact title "Ghost Key". It SHALL NOT contain a reference to a Vite logo or a React logo, including the file names `vite.svg` and `react.svg`.
4. THE project SHALL keep every file that is in `src/assets/icons/` and `src/assets/scenes/` before the removal, with the same file names and the same contents.
5. THE Main_Screen SHALL NOT display any Starter_Content text. This includes "Get started", "Edit src/App.tsx and save to test HMR", "count is", "Click on the Vite and React logos to learn more", and any click counter button.
6. WHEN the Starter_Content removal is complete, THE project SHALL pass `npm run build`, `npm run lint`, and `npm test` with zero errors, so that no deleted file is still imported.
7. THE browser tab icon `public/favicon.svg` SHALL be the Ghost Key ghost (a white ghost with a dot and a dash for a mouth), not the Vite logo.
8. THE top bar SHALL show Person 3's painted ghost (`ghost-body.png` with `ghost-face.svg` on top) as the brand mark next to the "Ghost Key" title, hidden from screen readers, and SHALL NOT draw a flat inline ghost.

### Requirement 18: Code organization

**User Story:** As a team member, I want browser code kept apart from the pure Morse logic, so that the logic stays testable and works offline.

#### Acceptance Criteria

1. THE project SHALL keep every file in `src/core/` free of imports from React and free of references to browser globals (including `window`, `document`, `navigator`, `localStorage`, and `matchMedia`), and the existing Purity_Test SHALL pass with 0 failures.
2. THE project SHALL place the Clock, speech, audio, `localStorage`, and `matchMedia` code in `src/services/`, and hooks that connect them to React in `src/hooks/`, with none of that code placed in `src/core/` or in a React component file.
3. THE project SHALL place screens and feature UI in `src/features/` (input, compose, sos, settings) and shared UI used by more than one feature in `src/components/`.
4. THE project SHALL define every color in `src/styles/tokens.css` (the Tokens_File) and place shared CSS in `src/styles/`.
5. THE project SHALL name React component files in PascalCase (for example `MorseKey.tsx`) and all other TypeScript files in lowercase kebab-case (for example `morse-decoder.ts`), and every import path SHALL match its file name with identical letter case.
6. THE project SHALL use named exports in every module, except where a tool requires a default export.
7. THE project SHALL contain no color value (hex, `rgb()`, `hsl()`, or named color keyword) in any component file or in any CSS file other than the Tokens_File.
8. THE project SHALL contain 0 uses of the `any` type in TypeScript files.
9. WHEN `tsc -b` is run on the project, THE project SHALL report 0 errors.
10. WHEN `eslint .` is run on the project, THE project SHALL report 0 errors.
11. IF a task needs a package that is not already listed in `package.json`, THEN THE project SHALL NOT add that package until the user has approved it. The user has approved `jsdom`, `@testing-library/react`, and `@testing-library/dom` as dev dependencies, to be installed when the first UI test task needs them.
12. THE project SHALL contain no API key, no real person's name, no real facility name, and no patient detail in any committed file, and SHALL keep API keys only in environment variables, with `.env.example` listing variable names without values.

### Requirement 19: Tests

**User Story:** As a team member, I want required tests for the main screen, so that the screen keeps working for people who depend on it.

#### Acceptance Criteria

1. THE project SHALL include tests that cover the main behavior of every requirement (Requirements 1 to 18), plus every property in criterion 3 and every flow in criteria 4 and 5. Each property test SHALL run at least 100 generated cases. Each test file SHALL sit next to the file it tests, with the same base name. Every test task SHALL stay required.
2. THE project MAY install `jsdom`, `@testing-library/react`, and `@testing-library/dom` as dev dependencies when the first UI test task needs them, and SHALL add no other package without user approval.
3. THE property tests SHALL include one property for each statement marked as a round trip, invariant, or monotonic mapping in Requirements 2, 4, 10, 11, and 15, and each property test SHALL carry a comment in the exact form `// Validates: Requirement N.M`, where N.M is the number of the criterion it checks.
4. THE tests SHALL prove, using keyboard events only and no pointer events, that each of these actions completes: typing a letter, undo, space, confirm and speak, SOS confirm, SOS cancel, Lantern_Alert dismiss, Say_It_Again_Button, and settings.
5. THE tests SHALL prove, using the key events of one switch only, that each of these actions completes: typing a letter, undo, space, confirm, and SOS confirm.
6. THE tests SHALL use a fake Clock, a fake `speechSynthesis`, a fake audio service, a fake `matchMedia`, and a fake `localStorage`, SHALL make zero real network calls, and SHALL NOT wait on real time (no real timer delay longer than 0 ms).
7. THE tests SHALL prove that the Hold_Icon takes the Hold_Progress from `computeHoldProgress` by checking, for at least 100 generated inputs, that each value the Hold_Icon draws equals the value `computeHoldProgress` returns for the same inputs.
8. THE tests SHALL prove that every CSS transition and CSS animation of the hold animation changes only the `transform` and `opacity` properties, and that the Progress_Ring has no CSS transition on `stroke-dashoffset`.
9. THE tests SHALL prove that the text `PLACEHOLDER(design):` appears in the source file of the Angel_Piece.
10. THE tests SHALL prove that no Starter_Content remains in the source files or the rendered screen, as defined in Requirement 17.
11. THE tests SHALL prove that the Tokens_File defines the "Visual direction (v2)" palette for Halloween_Mode and defines every Halloween_Mode token in Calm_Mode, as set in Requirement 16.9.
12. THE tests SHALL prove that the Lantern_Alert never plays its tone, and never repeats its glow, more often than the limits in Requirement 14, including at least one test that runs the alert for the longest time the fake Clock allows.
13. THE project SHALL treat every test task as required, and IF a test fails, THEN THE project SHALL fix the code under test or correct a test that contradicts the requirements, and SHALL NOT delete the test, skip the test, or weaken its assertions to make it pass.
14. WHEN a task is about to be marked done, THE project SHALL have run `npm test` with the result of zero failing tests, zero skipped tests, and exit code 0.
