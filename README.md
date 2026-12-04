# Ghost Key 🎃👻

Ghost Key brings Morse code back from the dead so people who can't speak or type can talk again: tap for a 🎃 dot, hold for a 👻 dash, and Ghost Key spells out your words and speaks them aloud.

**Try it live:** https://ghost-key-three.vercel.app/ (no login, works with a keyboard)

Built with Kiro for Kiroween 2026, in the Resurrection category.

## Why Morse code
ALS can take away speech and most hand movement, but one reliable movement often remains: a finger, a foot, an eyebrow. Morse code needs only one switch. Ghost Key makes it usable on day one: the full Morse chart is always on screen, and it highlights the letters that still match what you have pressed, so nobody has to memorize anything.

## How it works
- Tap the switch (the spacebar) for a 🎃 **dot**, or hold it for a 👻 **dash**.
- While you hold, a **ring** fills around the 🎃 and an angel **halo** drops down it. After 0.8 seconds the ring is full and the 🎃 turns into a 👻: let go now for a dash, or sooner for a dot.
- Pause to finish a letter. The **telegraph tape** shows the 🎃 and 👻 you entered, and the chart highlights the letters that still match.
- Special codes:

| Code | In Ghost Key | What it does |
|---|---|---|
| `..--` | 🎃🎃👻👻 | Space |
| `.-.-` | 🎃👻🎃👻 | Confirm (speak the message) |
| `----` | 👻👻👻👻 | Undo (twice in a row deletes the last word) |
| `...---...` | 🎃🎃🎃👻👻👻🎃🎃🎃 | SOS (asks for one confirming press and never sends by itself) |

- **More switches:** in 2-switch mode, F is a dot and J is a dash. 3-switch mode adds Space to end the letter, so no pause is needed.
- **Calm mode:** a quiet, paper-like theme with no animation, where 🎃 and 👻 become plain dot and dash marks.

## Accessibility
- One switch does everything, and the whole app works with a keyboard alone.
- Forgiving timing: a press shorter than 0.8 seconds is a dot, and a 1.5-second pause ends the letter. Calibrating these limits to each person, and adjusting them slowly as the person tires, are built and tested in the Morse core but not yet switched on in the app.
- Nothing is spoken or sent without the user's confirmation.
- Calm mode is a plain, high-contrast theme: every text color has at least 4.5:1 contrast with its paper background (body text 13:1).
- Nothing flashes more than 3 times per second, and the app respects the device's reduced-motion setting.

## Run it locally
You need Node.js and npm. We used Node 26.12.1 and npm 11.20.0.

```
git clone https://github.com/Orniepay/GhostKey.git
cd GhostKey
npm install
npm run dev
```

Then open http://localhost:5173/.

- `npm test` runs all tests (Vitest, with fast-check property-based tests)
- `npm run lint` checks the code style
- `npm run build` type-checks and builds the site

## How we built it with Kiro
- **Steering** (`.kiro/steering/`): 9 files that teach Kiro our product, stack, folder layout, accessibility rules, Morse rules, testing standards, design system, and how we deploy, using all four inclusion modes: always, fileMatch, auto, and manual.
- **Specs** (`.kiro/specs/`): each feature went through requirements (EARS format), a design with correctness properties, and a task list. Our reviews caught real problems before any code existed, such as keyboard key repeat typing extra 🎃 and an adaptive-timing loop that could make dots impossible.
- **Hooks** (`.kiro/hooks/`): when Kiro saves a file in `src/core/`, a hook runs the whole test suite, so a broken Morse or timing rule shows up right away.
  - **Accessibility check:** When Kiro creates or saves a non-test `.tsx` or `.css` file in `src/`, Kiro checks that file against our accessibility and design steering and reports any problems without changing files.
  - **README update:** After each spec task, Kiro updates `README.md` if the task changed what a user can see or do.
- **Property-based testing:** every correctness property has a fast-check test that runs at least 100 random cases.
- The full record, with screenshots, is in `docs/kiro-log.md` and `docs/screenshots/`.

## Project layout
- `src/core/morse/`: pure TypeScript Morse and timing logic, with no browser code, and a test file next to each source file
- `src/assets/`: original 🎃 and 👻 art by our designer
- `.kiro/`: steering files and specs
- `docs/`: Kiro usage log and screenshots

## Credits
- All art is original, made by our team.
- This project started from the official Vite `react-ts` template.
- Ghost Key is a communication aid, not a medical device.

## License
MIT. See `LICENSE`.
