# Kiro usage log: Ghost Key

How we used Kiro while building Ghost Key for Kiroween 2026. Newest entries at the bottom.

## Entry format
- **Date**
- **Kiro feature** (steering, spec, hook, MCP, custom agent, power, checkpoint, IDE / Web / CLI)
- **What we did**
- **What worked / what didn't**
- **Credits used** (if shown)
- **Screenshot** (file in `docs/screenshots/`, if any)

---

## 2026-11-06 to 2026-11-07: Setting up steering
- **Kiro feature:** Steering (workspace scope)
- **What we did:** Wrote steering by hand instead of using "Generate Steering Docs," because the repo was empty and there was nothing for Kiro to analyze. Planned our steering files around Kiro's inclusion modes (always, fileMatch, auto, manual), so Kiro only loads what is relevant to the task.
- **What worked / what didn't:** Kiro showed our files under "Workspace," separate from "Global." We first named the folder `Steering` with a capital S. It worked on Windows, but Linux (Kiro Web's cloud sandbox and our hosting) treats capitals as different names, so we renamed everything to lowercase.

## 2026-11-07 to 2026-11-18: Steering content
- **Kiro feature:** Steering
- **What we did:** Added `product.md`, `tech.md`, `structure.md`, and `accessibility.md` (always loaded), `morse-rules.md` and `testing-standards.md` (fileMatch), and `ai-expansion.md` (auto). `structure.md` uses a file reference (`#[[file:package.json]]`) so Kiro always sees our current scripts and packages.
- **What worked / what didn't:** Copying markdown from a chat added an extra wrapper line above the front matter in one file, which would have stopped Kiro from reading the inclusion setting. Front matter must be the very first line. We now check the first line of every steering file.

## 2026-11-18 to 2026-11-20: Finishing steering
- **Kiro feature:** Steering
- **What we did:** Added `design-system.md` (fileMatch on `.tsx` and `.css`): colors as CSS variables with checked contrast, Halloween and calm modes, layered coded scenes, and a `PLACEHOLDER(design):` comment convention so we can find every spot that still needs custom art.
- **What worked / what didn't:** Dropped a submission-checklist steering file, because steering should guide how Kiro writes code, not hold our to-do list.
- **Screenshot:** `docs/screenshots/2026-11-20-steering-panel.png`, `docs/screenshots/2026-11-20-steering-filematch.png`, `docs/screenshots/2026-11-20-steering-auto.png`

## 2026-11-21: Steering test
- **Kiro feature:** Steering
- **What we did:** Asked Kiro, in a new session and without reading any files, to list the rules it follows for this project.
- **What worked / what didn't:** Kiro loaded exactly our four "always" files (accessibility, product, structure, tech). It did not load the fileMatch files, and it knew ai-expansion existed but didn't load it, so the auto mode worked as designed. The test also exposed a gap: Kiro said it would not add tests unless asked, because testing-standards.md only loads for test files. We fixed it by adding an always-loaded rule to tech.md that makes tests required for all core logic.
- **Credits used:** 0.26
- **Screenshot:** `docs/screenshots/2026-11-21-steering-test.png`

## 2026-11-22: morse-core spec, requirements
- **Kiro feature:** Feature spec (Requirements-First), Analyze Requirements
- **What we did:** Started the morse-core spec from a one-line prompt that pointed Kiro at morse-rules.md and testing-standards.md. Kiro read our always-on steering, wrote requirements.md in EARS format, then refined it with a detailing pass that added exact, testable counts (39 characters, 43 chart entries, 9 matches for ".-"). It asked before installing vitest and fast-check, as our tech.md rule requires.
- **What worked / what didn't:** Our own review caught a product problem: the refined rule let "space" add a space to an empty message or after another space, which wastes presses for a 1-switch user. We changed it and added a property that the message never starts with a space or has two spaces in a row. Kiro caught a glossary gap itself (the invalid event). Analyze Requirements then found 0 issues: it checks logic, not what is best for our users, so human review is still needed.
- **Credits used:** 5.52 (requirements) + 0.92 (glossary fix) + 0.69 (analysis), plus the 3-change round
- **Screenshot:** `docs/screenshots/2026-11-22-analyze-requirements.png`

## 2026-11-22: morse-core spec, design
- **Kiro feature:** Feature spec (design phase), Correctness (property-based testing)
- **What we did:** Kiro wrote design.md: seven small pure TypeScript modules, errors returned as values instead of thrown, and 18 correctness properties, each linked to the requirements it validates, plus a coverage map for every requirement. We reviewed it and asked for 3 changes.
- **What worked / what didn't:** Our review found 3 issues. (1) The character type was a plain string, so a wrong character would only be caught by tests; we asked for a strict type built from one list, so mistakes fail while coding. (2) The "no browser code" scan could fail on words in comments; it now strips comments, matches whole words, and checks itself. (3) The build could not type-check test files that read files with Node; Kiro added a separate TypeScript config for tests instead of weakening strict mode, and noticed our app config never stated strict mode explicitly.
- **Credits used:** 4.29 (design) + 6.69 (changes)
- **Screenshot:** `docs/screenshots/2026-11-22-design-properties.png`

## 2026-11-23: morse-core spec, running the tasks
- **Kiro feature:** Spec task execution (Run All Tasks with parallel waves), sub-agents, property-based testing, Autopilot
- **What we did:** Ran all 53 required tasks with Run All Tasks. Kiro grouped independent tasks into parallel waves and ran each task in its own sub-agent. It wrote seven pure TypeScript modules in src/core/morse/, a separate TypeScript config so the build type-checks tests, and 111 tests: unit tests, a purity test, and 20 property-based tests covering all 18 design properties, each with at least 100 runs. All four checkpoints passed, and the final check ran npm test, npm run lint, and npm run build.
- **What worked / what didn't:** No test failed during the run, and no property test found a bug in this module. We credit that to reviewing and fixing the requirements and design before any code was written. Kiro's final check confirmed each property test exists, is tagged, and runs 100+ times, but said it did not compare each test's assertions with its property, so we ran a separate check for that.
- **Credits used:** 51.14 (about 1 hour 11 minutes)
- **Screenshot:** `docs/screenshots/2026-11-23-tests-passing.png`, `docs/screenshots/2026-11-23-design-properties-implemented.png`

## 2026-11-23: Checking property tests against their properties
- **Kiro feature:** #spec context in chat, property-based testing
- **What we did:** Started a new session with #spec:morse-core and asked Kiro to compare each of the 18 property tests with its property in design.md, without changing files. Then had it fix the gaps, changing only test files.
- **What worked / what didn't:** 14 tests matched. 4 differed, even though all passed: Property 8 only generated printable ASCII, so it tested less than it claimed; Property 4 never guaranteed its random inputs hit real Morse patterns; Property 5 ran outside its stated 0 to 100 range and rarely tried tricky letters like "ı" and "ſ"; Property 7 had one redundant check. We fixed the first three and left the fourth. The stronger tests still passed, so no source bug was found. Lesson: a passing property test is only as good as its input generator. A spec session only runs work through tasks, so Kiro reopened the final checkpoint task to run this fix; small fixes outside the task list fit better in a regular chat.
- **Credits used:** 1.74 (review) + 4.03 (fixes)

## 2026-11-25: switch-input spec, requirements
- **Kiro feature:** Feature spec (Requirements-First), Analyze Requirements, focused review in a regular chat
- **What we did:** Started the switch-input spec: 1-, 2- and 3-switch timing, hold progress for the halo, calibration, and adaptive timing, all as pure logic with no clock inside (the app passes in timestamps). Kiro wrote the requirements in EARS form and listed the choices it made where our prompt was silent.
- **What worked / what didn't:** Our review caught a real-world bug before any code: in 2- and 3-switch mode, holding a keyboard key repeats the key-down event, which would have typed several dots per press. Every mode now counts a press once, on release, with a minimum press length. We also found that recalibrating kept old presses that would pull the new timing back. Analyze Requirements skipped the adaptive timing section in both runs ("Section 8 could not be fully analyzed and was skipped"), so we did not treat its results as a full pass. The second run did find a real contradiction elsewhere: a press that ended before it started was treated as 0 ms, which would count as a dot if the minimum press was set to 0; it is now always ignored. A focused review of the skipped section in a regular chat (0.94 credits) found 16 issues, including a runaway loop where one misread press lowers the dash limit and causes more misreads. We fixed it with a drift band around the calibrated value, a midpoint sanity check, seeding from calibration samples, outlier rejection, a rule that dots always stay possible, a recalibration hint, and stronger properties. Kiro's first edit script failed because it named a helper function R, which PowerShell already uses to re-run commands; it renamed the function and retried. One later edit rebuilt half the file, so we re-read the full file before committing to confirm nothing was lost.
- **Credits used:** 21.86 total (requirements 6.58, changes 3.08 and 5.85, analyses 0.79 and 3.17, calibration fix 1.45, focused review 0.94)
- **Screenshot:** `docs/screenshots/2026-11-25-switch-input-analyze.png`

## 2026-11-29: switch-input spec, design, tasks, and run
- **Kiro feature:** Feature spec (design and tasks), Run All Tasks with parallel waves, sub-agents, property-based testing, Autopilot
- **What we did:** Kiro wrote the design with 20 correctness properties. Before running, Kiro reported that the design disagreed with our final requirements in 4 places (for example, calibration lowering the minimum press). We had it update the design first, because every task re-reads design.md. It also merged a property that was split across two tasks, so each of the 20 properties has exactly one test task. Run All then built 5 new modules (timing settings, hold progress, adaptive timing, calibration, switch input) across 51 tasks.
- **What worked / what didn't:** 14 test files and 325 tests passed, along with lint and build. No property test found a bug in the code. One hand-written unit test had a wrong expected value; Kiro worked through the math, found the code was right, and replaced the test with a real clamping case. One sub-agent said it wrote calibration without reading Requirement 7; the calibration property tests (17, 18 and 19) pass against it. Parallel runs sometimes reported test counts from before a file was saved, so we re-ran the suite ourselves. We skipped the separate test-versus-property review this time because of the deadline.
- **Credits used:** 6.82 (tasks) + 16.54 (design alignment) + 90.67 (Run All, 1 hour 53 minutes)
- **Screenshot:** `docs/screenshots/2026-11-29-switch-input-tests-passing.png`

## 2026-11-29: Hook that runs core tests on save
- **Kiro feature:** Agent hooks (File Saved trigger, Run Command action)
- **What we did:** Created a hook with Kiro's guided form. Whenever a TypeScript file in src/core is saved, it runs npm test, and the output is added to Kiro's context, so a broken Morse or timing rule shows up right away.
- **What worked / what didn't:** We chose "Run Command" instead of "Ask Kiro", so each save runs the tests directly instead of spending AI credits on a prompt. The file path pattern is a regular expression, and Windows paths use backslashes, so we wrote src[\\/]core[\\/].*\.ts$ to match both kinds of slash. Our first test failed: we saved the file ourselves and nothing happened. Kiro's docs explain that file hooks fire only when the agent changes a file, not on manual saves. When we asked Kiro to edit the file instead, its chat showed "1 hook triggered" after each save, although Kiro said the test output did not reach it. Our manual tests had also left a stray line in the file, which git diff caught, so we restored it. The hook only watches src/core, so it stays quiet while Kiro builds the UI.
- **Screenshot:** `docs/screenshots/2026-11-29-hooks-panel.png`, `docs/screenshots/2026-11-29-hook-firing.png`

## 2026-11-29: main-screen spec, requirements, design, and tasks
- **Kiro feature:** Feature spec (Requirements-First), requirement-detailer sub-agents, design with correctness properties
- **What we did:** Kiro wrote 19 requirements for the first real screen: keyboard and on-screen switches, the hold animation (progress ring, an angel halo-and-wings piece sliding down, the pumpkin turning into a ghost), telegraph tape, Morse chart, message area, speech, an SOS prompt with a local lantern alert, settings, accessibility, and tests. It ran 19 detailer sub-agents in parallel, one per requirement. The design has 25 correctness properties, and the task list has 23 top-level tasks with one required test task per property.
- **What worked / what didn't:** Kiro caught its own mistake: a detailer invented an SOS "sending" flow with a network call and a timeout, which contradicted our local-only alert, so Kiro removed it. We settled 9 decisions it raised, for example that a dot press confirms SOS while the undo code cancels, because one switch cannot do both with a single press. We relaxed three rules to protect quality and the deadline: the progress ring may update its stroke every frame, the full chart only has to fit without scrolling on screens of 1280 by 720 or larger, and tests cover every requirement's main behavior plus all properties and the keyboard-only and one-switch flows, instead of one test per criterion. When our designer drew the halo and wings as one piece, we changed the spec to match and renamed the file to follow our naming rules. The first design attempt hit a load error, so we had Kiro re-read the whole file to confirm nothing was cut off; while fixing it, Kiro also found and fixed a contradiction between two failure rules. We skipped Analyze Requirements this time because of the deadline.
- **Credits used:** 15.86 + 3.52 (requirements), 15.18 + 13.15 + 5.75 + 2.15 (design and fixes), 6.82 (tasks)

## 2026-11-29: main-screen spec, running the tasks
- **Kiro feature:** Run All Tasks (87 tasks in parallel waves), sub-agents, property-based testing, Autopilot, agent hook
- **What we did:** Kiro built the first real screen: keyboard and on-screen switches, the hold animation (progress ring, angel piece, pumpkin turning into a ghost), telegraph tape, Morse chart, message area, speech, the SOS prompt and lantern alert, settings, and the removal of the Vite starter. It asked before installing exactly the three approved test packages. 62 test files and 770 tests passed, along with lint and build.
- **What worked / what didn't:** Running many tasks in parallel meant agents sometimes saw each other's half-finished files, so a task's test run could fail for reasons outside its own work; later tasks and the checkpoints cleaned these up. Two property tests timed out under full-suite load and got longer timeouts with unchanged assertions. A new code check flagged the word "any" inside test names and regex strings, and was fixed to skip strings instead of being weakened. Our core-tests hook fired whenever Kiro edited a file in src/core. Kiro reported one change from the design (an unused function parameter removed). Kiro never ran the app in a real browser, so we tested it by hand.
- **Credits used:** 162.47 (1 hour 46 minutes)

## 2026-11-30: v2 Halloween redesign
- **Kiro feature:** Chat session, checkpoint, steering (always files at the start; design-system.md, testing-standards.md and morse-rules.md loaded on their own as Kiro opened matching files)
- **What we did:** One prompt asked Kiro to rebuild the main screen's look to follow "Visual direction (v2)" in design-system.md and the visual override in accessibility.md, while keeping every behavior, the keyboard and one-switch flows, and all core logic unchanged. Kiro added the v2 color tokens and two fonts (Space Grotesk and Inter), fixed a bug where solid page backgrounds hid the painted scene, and built a glass top bar, drifting fog, twinkling stars, film grain, a custom cursor, magnetic buttons, a pointer spotlight on glass cards, a three-column Morse chart with dot and dash marks, a glass SOS prompt, and a breathing lantern alert. It updated the main-screen requirements and design to match, and removed the contrast-ratio, minimum-size, large-text and solid-panel rules and Property 25, as we asked, because the new glass look replaces them.
- **What worked / what didn't:** Kiro checked its own work with a headless Edge screenshot, saw the chart's third column wrapping under the other two, and fixed the grid. It noticed that PowerShell 5.1 could garble characters like · and −, and scanned every changed file for broken text. The first test run had one failure: Calm mode defined two tokens that Halloween mode didn't, so Kiro changed the test to check that every Halloween token also exists in Calm mode. In the end 63 test files and 778 tests passed, along with lint and build. Kiro only checked the Halloween layout at 1440 px. It did not check Calm mode, the SOS prompt, the lantern alert, or narrow screens, and a screenshot cannot show the cursor or magnetic effects.
- **Credits used:** 50.87 (31 minutes 45 seconds)

## 2026-12-02 to 2026-12-03: Deploy steering and Vercel deploy
- **Kiro feature:** Steering (manual inclusion, our 4th mode), #steering context in chat, sub-agent (context-gatherer), web search
- **What we did:** Asked Kiro to create .kiro/steering/deploy-vercel.md with inclusion: manual. In a new chat we attached it with # and asked Kiro to check the project was ready to deploy. A context-gatherer sub-agent read the config, then Kiro ran npm test (64 files, 821 tests), lint, build, a test of the built site, npm ci --dry-run, a secrets scan and npm audit, and looked up Vercel's supported Node versions. We imported the repo on Vercel with the Vite preset, and it deployed in 19 seconds: https://ghost-key-three.vercel.app/
- **What worked / what didn't:** Kiro's "Included Steering" list still showed only our 4 always files, because a manual file is attached through the # menu instead. One of Kiro's commands failed because PowerShell 5.1 does not accept &&, so it re-ran it with ;. npm audit found 0 problems in the app's own packages and 10 in our lint tools only, which we left until after the deadline instead of changing packages right before it.
- **Credits used:** 2.85 (steering file, 17 seconds) + 24.36 (readiness check, 18 minutes 59 seconds)
- **Screenshot:** `docs/screenshots/2026-12-03-vercel-deployed.png`, `docs/screenshots/2026-12-03-live-site.png

## 2026-12-03: Hooks 2 and 3
- **Kiro feature:** Agent hooks (Ask Kiro actions)
- **What we did:** Hook 2, "Accessibility check on UI save" (`.kiro/hooks/accessibility-check.json`), uses the File Save trigger (`PostFileSave`), the Ask Kiro action (agent prompt), and the pattern `^(?!.*\.test\.tsx$).*src[\\/].*\.(tsx|css)$` for UI files in `src`, not test files. It reports only and never edits files. Hook 3, "Update README after spec task" (`.kiro/hooks/readme-update.json`), uses the Post Task Execution trigger (`PostTaskExec`) and the Ask Kiro action (agent prompt). After each spec task, it updates `README.md` only if the task changed what a user can see or do. Its first real run is in the typing-less spec.
- **What worked / what didn't:** We tested Hook 2 in a separate chat. Saving `SettingsPanel.test.tsx` did not fire the hook. Adding an `<img>` with no alt text to `SettingsPanel.tsx` fired it, and it reported the missing alt text. Creating a new file with an empty button fired it, and it reported that the button had no name. Creating a file fires both File Create and File Save, so the first version's separate File Create hook gave duplicate reports; we removed it. The pattern is matched against the full Windows path, and it works. All test edits were undone with git.
- **Credits used:** Hook 2 was created with "Ask Kiro to create a hook": 15.68 credits, 13 min 27 s. Testing cost 2.37 + 7.03 credits. Removing the separate File Create hook cost 3.94 credits. Hook 3 was created with "Ask Kiro to create a hook": 2.69 credits, 19 s.
- **Screenshot:** `docs/screenshots/2026-12-03-a11y-hook-firing.png`