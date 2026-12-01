---
inclusion: fileMatch
fileMatchPattern: ["**/*.tsx", "**/*.css"]
---

# Design system: Ghost Key

## Visual direction (v2)
- **Idea:** lantern light over the pumpkin field. The painted night scene fills the screen. The app floats over it on dark glass. Light marks what matters: the message, the pumpkin while you press, the chart rows that still match, and a soft lantern that follows the mouse. Nothing else glows.
- **Inspiration:** Linear (dark, precise glass and hairlines), Cuberto (big type, magnetic buttons, pointer effects), Stripe (depth and polish), all in a Halloween theme.
- The old rules about contrast ratios, minimum text sizes, and solid panels no longer apply (see the note at the top of `accessibility.md`). Behavior rules still apply.

## Two modes
- **Halloween mode (default):** Person 3's painted scene, glass surfaces, glows, the lantern light, slow fog, pumpkin and ghost icons.
- **Calm mode:** warm paper. No scene, no glass blur, no glow, no lantern, no motion. Pumpkins and ghosts become plain dot and dash marks.
- Switching modes must work with one switch (accessibility rule 1).

## Colors
All colors are CSS variables in `src/styles/tokens.css`. Never write a color anywhere else. The Halloween palette comes from the painting: the teal night sky, the plum tree, and the candle light inside the jack-o'-lanterns.

### Halloween mode
| Token | Value | Use |
|---|---|---|
| `--bg` | #06141A | Night: page color under the scene |
| `--panel` | rgba(9, 27, 33, 0.56) | Glass surfaces |
| `--panel-strong` | rgba(7, 20, 25, 0.86) | Dialogs (SOS prompt) |
| `--inset` | rgba(2, 9, 12, 0.42) | Sunken wells: key caps, tracks, chips |
| `--text` | #F1F6F3 | Bone white text |
| `--text-muted` | #A6BCB9 | Secondary text |
| `--glow` | #FFB45C | Candle: lit pumpkin, hold ring, dots, matches |
| `--glow-deep` | #FF7A2F | The hot end of candle gradients |
| `--spirit` | #CDB2EC | Plum light: dashes and the ghost glow |
| `--lantern` | rgba(255, 190, 110, 0.24) | The light that follows the mouse |
| `--border` | rgba(255, 255, 255, 0.10) | Hairline around glass |
| `--focus` | #FFC983 | Focus ring |
| `--sos` | #FF5E57 | SOS prompt and alarm |

### Calm mode
| Token | Value | Use |
|---|---|---|
| `--bg` | #F4EFE6 | Paper |
| `--panel` | #FBF8F2 | Cards |
| `--text` | #2B2433 | Ink: text and marks |
| `--accent` | #1F5F5B | Hold ring, selected items, focus |

Every color token the app uses must be defined in `tokens.css` (checked by `tokens.test.ts`, Property 25). Keep `tokens.css` flat (no `@media` blocks).

## Type
- One family: **DM Sans**, self-hosted from `src/assets/fonts/dm-sans-latin.woff` (variable weight and optical size; SIL Open Font License in `OFL.txt`). No font is loaded from the internet, so the app works offline.
- Message: 60 px (48 px on short laptop screens, 40 px on phones), weight 600, optical size 40. It is the hero of the screen and sits right on the night sky, with no panel.
- Chart letters: 17 px bold. Labels and buttons: 14 to 16 px, weight 600. Key caps: 13 px.
- Sentence case everywhere. No all-caps labels.

## Surfaces and shapes
- **Glass:** the `.glass` class in `global.css`: `--panel` fill, 1 px `--border` hairline, a light top edge, a soft drop shadow, and `backdrop-filter: blur(18px)`. Used by the top bar, the telegraph tape, and the chart.
- A glass surface under the mouse gets a soft candle spotlight that follows the pointer.
- Radii by size: pills 999 px, top bar 20 px, cards 24 px, chips 10 to 12 px, the one-switch portal is a circle.
- Calm mode: solid paper cards, hairline borders, a 1 px shadow, no blur.

## Layout
- **Top bar (glass):** the ghost mark and "Ghost Key" on the left, the settings on the right: "Switch mode" as a segmented control (1-switch, 2-switch, 3-switch) and the Calm mode toggle.
- **Stage (left):** the message, "Say it again", the telegraph tape, then the press portal with a short hint under it ("Tap for a dot. Hold for a dash." in 1-switch mode).
- **Chart (right):** a glass panel, about 400 to 440 px wide.
- Below 1080 px wide, everything stacks in one column. Short laptop screens (up to 820 px tall) get a smaller portal and message so the whole screen fits.

## Press buttons
- **1-switch:** one round glass portal (300 px; 256 px on short screens; 248 px on phones). The hold icon sits inside it with the "Space" key cap below the pumpkin. The portal breathes slowly while it waits, glows on hover, and presses in slightly while held.
- **2 and 3 switches:** rounded keys labeled "Dot", "Dash", "Next" with their key caps (J, K, L). The hold icon floats above them in its own glass halo.
- Every press button is at least 96 by 96 px.

## Pointer effects (mouse only)
- **Lantern:** a warm light follows the mouse and lifts the painting around it.
- **Spotlight:** glass under the mouse shows a soft candle light at the pointer.
- **Magnetic:** buttons marked `data-magnetic` lean up to 8 px toward the mouse.
- All three come from `src/hooks/use-pointer-effects.ts`. They only change the look. They ignore touch and pen, never touch input or message state, and are off in Calm mode and with reduced motion. The normal mouse cursor always stays visible.

## Icons
- Pumpkin = dot, ghost = dash, in the hold icon and the telegraph tape.
- Person 3's files are in `src/assets/icons/`:
  - `pumpkin-body.png`: the pumpkin with its carved face painted on (the unlit look).
  - `pumpkin-face-lit.svg`: only the lit eyes and mouth, on the same canvas as the pumpkin PNG.
  - `ghost-body.png`: the ghost with no face.
  - `ghost-face.svg`: the ghost's eyes and mouth, on the same canvas as the ghost PNG.
  - `calm-dot.svg` and `calm-dash.svg`: a plain circle and a rounded bar for Calm mode.
  - `pumpkin-halo-wings-top.svg`: the angel halo and wings as one piece, at its start position above the pumpkin's head. Code slides it down over the pumpkin while the switch is held.
- Each icon is one SVG with two layers at the same size: the body PNG (`<image>`) and the face SVG (`<image>`) on top. Never trace or convert the PNG.
- The hold icon draws the 256 px PNGs at 192 px (three quarters of the file size), so they are never stretched past the file.
- If the layers do not line up, fix it with one offset value in code. Never edit Person 3's files.
- The ghost always keeps its dark outline.

## Hold halo
- While the switch is held in 1-switch mode, a thin ring fills clockwise from 0 to 100 percent, using the hold progress from `src/core/morse/` (never its own timer math). `InputArea` redraws on every animation frame while the switch is held, so the ring moves during the press, not after it.
- The ring is `--glow` with a soft static glow in Halloween mode and `--accent` in Calm mode, on a faint track.
- At 100 percent (the dash limit), the pumpkin fades into the glowing ghost. Releasing now gives a dash; releasing earlier gives a dot.
- In Calm mode the dot mark changes to the dash mark at 100 percent.
- With reduced motion, the ring still fills (it is information), but the pumpkin-to-ghost change and the glows switch without fading.

## Telegraph tape
- A glass strip shows the presses so far: small pumpkins and ghosts, a thin hairline between letters, and the decoded letter (or action name) in candle color above each finished letter.
- An invalid pattern gets a dashed red outline and the label "Unknown".
- Calm mode shows plain `·` and `−` marks.
- Screen readers hear the decoded letters, not every pumpkin and ghost.

## Morse chart
- Laid out like the classic international Morse chart: three columns of 13 rows (A to M, N to Z, then 1 to 0 and . , ?), then the four special codes (Space, Confirm, Undo, SOS) as chips below.
- Dots are small candle circles (like the pumpkin). Dashes are plum rounded bars (like the ghost), one dot to three dot-lengths long. No pumpkin or ghost pictures in the chart.
- Punctuation names sit in a small box, so a period never looks like a dot mark.
- While a letter is in progress, matching rows keep full color on a faint candle wash, the marks already pressed glow, and every other row dims to 20 percent. The row you would get if you stopped now gets a candle outline.
- Calm mode: ink marks on paper, teal for the pressed marks and the exact match.

## Backgrounds (scenes)
- Halloween mode shows Person 3's painted `src/assets/scenes/halloween-background.png` behind everything (`object-fit: cover`, decorative, empty `alt`).
- Over it: a shade (lighter at the top, darker at the bottom, with a soft vignette), one slow fog band, and the lantern light. These live in `.app__ambient` in `App.tsx`.
- Only the root element paints `--bg`, so nothing covers the scene.
- Never copy outside images, characters, or logos.
- Calm mode shows no scene, only `--bg`.

## Animation
- One page-load moment: the top bar, message, tape, and chart rise into place once.
- Quiet motion only: the fog drifts (about 42 s), the portal breathes (4.8 s), the pumpkin floats a few pixels (5.6 s), the caret blinks about once a second.
- Hover and press motion: 200 to 400 ms, eased. Press-in is 90 ms.
- Nothing flashes more than 3 times per second.
- The hold animation (`HoldIcon.css`, `PressButton.css`) animates only `transform` and `opacity`. Glows change through the opacity of a separate layer, never an animated `filter`.
- Reduced motion turns off all of it. Calm mode turns off all of it.

## Placeholders for custom art
- Until Person 3's art is ready, use simple placeholder shapes marked `PLACEHOLDER(design):` with what should go there.
- Search the code for `PLACEHOLDER(design)` to find every spot that still needs art.

## After the MVP
- More scenes (graveyard, haunted house at sunset, pumpkin patch)
- More icon themes and themed buttons
- A theme picker in settings
