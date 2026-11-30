---
inclusion: fileMatch
fileMatchPattern: ["**/*.tsx", "**/*.css"]
---

# Design system: Ghost Key

## Visual direction (v2)
This section overrides every older rule below that conflicts with it.
- Inspiration: Cuberto's Wickret site (playful smooth motion, floating illustrated objects, bold headline typography, pill buttons, a custom cursor that grows over buttons, magnetic buttons), Linear (dark interface, fine 1px borders, soft glows, a spotlight glow that follows the pointer across cards, keyboard-key chips), and Stripe (rich animated gradients). Halloween mood, premium and modern, never a plain web form.
- Palette (all in tokens.css): near-black midnight base, translucent dark glass surfaces, pumpkin amber and ghost lilac as the two accents, amber-to-lilac gradients for the title, borders and active states, soft white text with muted lilac-gray secondary text.
- Type: Space Grotesk for display text and Inter for interface text, from Google Fonts. Large, confident headings. No horror fonts.
- Surfaces: floating glass cards with background blur, a 1px faint light border, a soft highlight on the top edge, 20 to 28px rounded corners, soft shadows, and a pointer-following spotlight glow.
- Controls: pill buttons with a gradient hairline border, glow and a slight lift on hover, a slight press-in on click, and a magnetic pull toward the pointer on big buttons. Segmented control for switch mode, a toggle switch for Calm mode, small inline SVG icons.
- Custom cursor (pointer devices only): a small glowing dot with a trailing ring that grows over buttons.
- Motion: staggered fade-and-rise on load, smooth 200 to 400ms transitions, slow ambient loops (fog, twinkling stars, floating). Nothing strobes faster than 3 times a second. Reduced motion turns ambient and cursor motion off.
- Morse chart: a compact reference card laid out like the classic international Morse chart, in three columns (A to M, N to Z, numbers then punctuation). Each row is a bold character followed by its code drawn as dots (small filled circles) and dashes (rounded bars). Matching rows glow; the rest dim. Special codes as four chips underneath. Pumpkins and ghosts live in the hold stage and the tape, not in the chart.
- The hold icon is the hero of the screen (about 220px).
- Calm mode: the same layout as a warm paper theme with no blur, glow, cursor or ambient motion.

## Two modes
- **Halloween mode (default):** Person 3's painted Halloween night scene with subtle coded animation, pumpkin and ghost icons, and glow effects.
- **Calm mode:** a warm, paper-like light theme with no scene, no glow, and no animation. Pumpkins and ghosts become simple dot and dash marks.
- Switching modes must work with one switch (accessibility rule 1).

## Colors
All colors are CSS variables (custom properties) in `src/styles/tokens.css`. Never write a color directly inside a component. These are starting values with contrast already checked; Person 3 may change them, but every change must be re-checked against the contrast rules in `accessibility.md`.

### Halloween mode
| Token | Value | Use |
|---|---|---|
| `--bg` | #1E1830 | Page background behind the scene |
| `--panel` | #2A2340 | Solid panels behind all text and controls |
| `--text` | #F3EDE4 | Main text (14.7:1 on `--bg`) |
| `--text-muted` | #C9BFD6 | Secondary text (9.7:1 on `--bg`) |
| `--pumpkin` | #C2610A | Pumpkin icon and large headings only. Never small text (4.1:1). |
| `--ghost` | #FEFEFE | Ghost icon |
| `--glow` | #FFB547 | Lit pumpkin face, ghost glow, SOS lantern (9.7:1 on `--bg`) |

Person 3's icon colors: pumpkin #C2610A, #892402, #A23B04; mouth #BA5A33; outline #1A1400; stem #576855. Ghost cloth #FEFEFE (or #FFFFFF, to be confirmed), shadow #C7CDCE, streaks #DEE1E2, outline #202020.

### Calm mode
| Token | Value | Use |
|---|---|---|
| `--bg` | #F4EFE6 | Background |
| `--panel` | #F4EFE6 | Panels |
| `--text` | #2B2433 | Text and dot/dash marks (13.1:1) |
| `--accent` | #1F5F5B | Focus outline and selected item (6.4:1) |

## Icons
- Pumpkin = dot, ghost = dash. Every icon in the Morse chart shows a small dot or dash mark underneath.
- Person 3's files are in `src/assets/icons/`:
  - `pumpkin-body.png`: the pumpkin with its carved face painted on (the unlit look).
  - `pumpkin-face-lit.svg`: only the lit eyes and mouth (yellow), on the same canvas size as the pumpkin PNG.
  - `ghost-body.png`: the ghost with no face.
  - `ghost-face.svg`: the ghost's dark eyes and mouth, on the same canvas size as the ghost PNG.
  - `calm-dot.svg` and `calm-dash.svg`: a plain circle and a rounded bar for calm mode.
  - `pumpkin-halo-wings-top.svg`: the angel halo and wings as one piece, drawn at its start position above the pumpkin's head. Code slides it down over the pumpkin while the switch is held. `pumpkin-halo-wings-middle.svg` and `pumpkin-halo-wings-bottom.svg` (planned) show the same piece at the middle and bottom positions, for a later animation upgrade.
- Each icon is a React component that draws one SVG with two layers at the same width and height, so they line up exactly:
  - **Body:** the PNG, placed with an `<image>` element. Never auto-trace or convert the PNG to vector shapes; that loses detail.
  - **Face:** the face SVG file, placed with a second `<image>` element on top.
- Pumpkin lighting is done in code: **off** = only the painted face shows (the lit face layer is fully transparent); **lit** = the lit face layer fades in to full opacity and a soft `--glow` glow appears around the pumpkin (CSS `drop-shadow`). It fades in and out and never flashes. The pumpkin is lit while the switch is pressed.
- The ghost's face always shows. When the ghost is active (a press has become a dash), it gets the same soft `--glow` glow.
- If the two layers do not line up, fix it with one offset value in code. Never edit Person 3's files.
- Never show a PNG larger than its real size allows (a 256 × 256 PNG is shown at most 128 pixels wide), so it stays sharp on high-resolution screens.
- If an icon's face can't be read at chart size, the chart uses the simple dot and dash marks instead.
- Dot and dash marks use the shapes from `calm-dot.svg` and `calm-dash.svg`, but are always colored with CSS tokens (for example as a CSS mask filled with `var(--text)`), never with the files' fixed black. Calm mode uses only these marks.
- Art that is still missing uses placeholder shapes marked `PLACEHOLDER(design):`.
- The ghost always keeps its dark outline so it stays visible on any background.

## Hold halo
- While the switch is held in 1-switch mode, a ring (the halo) around the pumpkin fills clockwise from 0 to 100 percent, using the hold progress from `src/core/morse/` (never its own timer math).
- The ring is drawn in `--glow` in Halloween mode and `--accent` in calm mode, on a faint track so the empty part is visible.
- At exactly 100 percent (the dash limit), the pumpkin fades into the ghost, to show that releasing now gives a dash. Releasing before 100 percent gives a dot.
- In calm mode, the dot mark changes to the dash mark at 100 percent instead.
- Screen readers are not told every change in the ring; they hear the result ("dot" or "dash") when the press ends.
- With reduced motion, the ring still fills (it is information, not decoration), but the pumpkin-to-ghost change and the glow happen instantly, without fading.

## Telegraph tape
- A strip near the top of the screen shows the dots and dashes entered so far, drawn as small pumpkins and ghosts, with a thin divider between letters.
- In calm mode it shows plain `·` and `−` marks.
- Screen readers read the decoded letters, not every pumpkin and ghost.
- The tape sits on a solid `--panel` area, like all other content.

## Backgrounds (scenes)
- The MVP Halloween scene uses Person 3's painted `src/assets/scenes/halloween-background.png` as the base layer. It fills the whole screen behind everything (`object-fit: cover`) and is decorative (empty `alt` text).
- Subtle animated layers (fog, a few bats, twinkling stars) can sit on top as React components with SVG and CSS in `src/components/scenes/`. Each layer is separate, so it can be removed or swapped later.
- Never copy outside images, characters, or logos. All scene art is Person 3's or coded by us.
- Calm mode shows no background image, only `--bg`.
- Text and controls always sit on solid `--panel` areas, never directly on scene art.

## Animation
- Only subtle motion: drifting fog, slow bats, twinkling stars, glowing that fades in and out.
- Nothing flashes more than 3 times per second.
- Animate only `transform` and `opacity` (they are smooth and light on slower computers).
- If the device asks for reduced motion (`prefers-reduced-motion`), all scene animation stops and glows switch on and off without fading.

## Placeholders for custom art
- Until Person 3's art is ready, use simple placeholder shapes.
- Mark every placeholder with the comment `PLACEHOLDER(design):` followed by what should go there, e.g. `// PLACEHOLDER(design): replace with Person 3's pumpkin SVG (off and lit states)`.
- To find every spot that still needs custom art, search the code for `PLACEHOLDER(design)`.

## Sizes
- Every clickable item is at least 24 × 24 pixels (WCAG 2.2 AA); the main press button is much larger.
- Text is large by default.

## After the MVP
- More scenes (graveyard, haunted house at sunset, pumpkin patch)
- More icon themes and themed buttons
- A theme picker in settings
