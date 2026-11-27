# AGENTS.md: Kinemat

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) and for human contributors.
This is the canonical agent guide. `CLAUDE.md` currently holds an older copy of the same rules; where they differ,
this file is the more up to date (reviewed 2026-11-27).

Kinemat (pronounced kin-e-mate) is a free, open-source, offline-first video motion analysis app for high school
physics and maths. It is a web-first, mobile-first, responsive PWA for phones, tablets and Chromebooks. It
re-specifies the most useful parts of Tracker (Open Source Physics) as a native web app. It does not port Tracker.
Owner: Simon Tyler (maths teacher). Australian English in UI text, docs and comments.

## 1. Sources of truth, in order of precedence

1. **`docs/SRS.md`**: the requirements. IDs such as FR-TRK-03, NFR-OFF-01, UX-01, DM-04 and AT-05 refer to it.
   The live copy is the claude.ai artifact `XWs32rm8S1yyZJmEy7oBic`. If the two differ, ask Simon to re-export it.
2. **`docs/DECISIONS.md`**: the agreed stack and every later technical decision. Do not change the stack without asking.
3. **This file**: how to work in the repo.

If this file and the SRS disagree, the SRS wins. Tell Simon about the conflict instead of silently picking one.
Known SRS inconsistency: the abridged project JSON in SRS section 5 leaves out fields that the entity table names
(created, modified, track colour, overlay switches, graph view window, fit parameters). Follow the entity table.

## 2. Hard rules (never break these)

1. **Clean-room.** Never copy or adapt code from Tracker, TrackLab, jsTrack or trackTS (GPL or AGPL). Ideas and
   published formulas are fine. Do not look up their source to "check how they did it". Do not add a LICENSE file;
   the licence is not chosen yet.
2. **Mobile first.** Base CSS targets a 360 px portrait phone; add `min-width` queries at 600 px and 1024 px only.
   Primary touch targets are at least 44 px (`--tap`); frame-step buttons are at least 56 px (UX-03). Nothing
   depends on hover, right-click or a physical keyboard. No horizontal page scroll from 320 px.
3. **Keyboard complete, WCAG 2.2 AA.** Every action, including placing a mark, also works by keyboard (NFR-A11Y-03).
   Label every control. Never use colour alone (NFR-A11Y-04). Honour `prefers-reduced-motion`.
4. **Offline and private.** After the first load every P1 feature works with the network off. No runtime network
   requests except the service worker update check. No third-party scripts, fonts, analytics, CDNs or accounts.
   Video never leaves the device.
5. **No WebAssembly threads**, because they need COOP/COEP headers. Any WASM is single-threaded in a worker.
6. **Never hold a whole video in memory.** Decode a sliding window of frames, cap the cache by bytes rather than by
   frame count, and `close()` every `VideoFrame` and `ImageBitmap` promptly.
7. **Honest measurement.** Marks are stored in image pixels as floats (DM-01, FR-TRK-05). World coordinates are
   derived, never stored. Frame times come from stored PTS; a frame-rate override is stored separately so it can be
   undone (DM-02). The UI always shows units, the timing source (badge in fallback mode) and fit quality.
8. **Maths is tested.** Every estimator or fit has unit tests against known motion (free fall, uniform velocity,
   pendulum). If a test fails, fix the code, not the test, unless the test's expectation is wrong. If it is, say so
   explicitly and explain why.
9. **Small shell.** 5 MB or less compressed, excluding sample clips (NFR-OFF-04). Watch the `vite build` output.
10. **No `eval`, `new Function` or `innerHTML` with user data.** Formulas (P2) use a safe parser (NFR-SEC-02).
    Imported projects are validated, size-limited and checked for unsafe ZIP paths (NFR-SEC-03).

## 3. Stack

TypeScript (strict), Vite 8, Svelte 5 with runes (`$state`, `$derived`, `$effect`, `$props`; no legacy `export let`
or stores for new code), plain CSS. vite-plugin-pwa (Workbox, `registerType: 'prompt'`). mp4box.js demux plus
WebCodecs decode in a worker, with an `HTMLVideoElement` plus `requestVideoFrameCallback` fallback that shows a
"frame timing approximate" badge. Canvas 2D for video, overlays and graphs (uPlot is a candidate, already installed).
IndexedDB via `idb` for analysis, OPFS for media, `fflate` for the project ZIP. Vitest and Playwright.
Hosting: Cloudflare Pages, static, no backend (`public/_headers` holds the CSP and cache rules).

**Dependencies.** Do not add one without saying why in the summary and in `docs/DECISIONS.md`. Check its
compressed size and licence first: MIT, Apache-2.0, BSD or ISC only. Prefer a small hand-written function in
`src/lib/` to a dependency.

## 4. Commands

```
npm install
npm run dev        # Vite dev server
npm run check      # svelte-check; must report 0 errors and 0 warnings
npm test           # Vitest unit tests (src/**/*.test.ts, node environment)
npm run build      # production build into dist/; must succeed
npm run test:e2e   # Playwright on 5 projects (Chromium, Firefox, WebKit, Pixel 7, iPhone 14)
```

`test:e2e` serves the **built** app with `vite preview` on port 4173, so run `npm run build` first. After any
Playwright upgrade, run `npx playwright install` again; a stale browser cache fails with "Executable doesn't exist".

The dev machine is Windows (PowerShell and Git Bash). Use forward slashes in code and config. Line endings are LF
(`.gitattributes`, `.editorconfig`).

### Definition of done

Before finishing any task:

1. `npm run check`, `npm test` and `npm run build` all pass. Run `npm run test:e2e` when UI changed.
2. New logic in `src/lib/` has unit tests; new UI has at least one Playwright check at phone size.
3. The summary lists what you ran and the result, the SRS IDs covered, any ambiguity you resolved and how, and
   **what you could not verify** (real devices, codecs, storage quotas, touch). Browser emulation does not reproduce
   codec, storage or touch quirks.

## 5. Repository layout

```
src/main.ts               mounts App
src/App.svelte            app shell: header and the six-step stepper (placeholder content)
src/app.css               global tokens (--tap, --brand, ...) and base mobile-first styles
src/lib/analysis/         pure maths: kinematics.ts (velocity, acceleration), fit.ts (polyfit), with tests
src/lib/project/schema.ts project types, SCHEMA_VERSION = 1
src/lib/video/types.ts    FrameSource interface (no implementation yet)
e2e/smoke.spec.ts         Playwright smoke test: six steps, no horizontal scroll
public/_headers           Cloudflare Pages CSP and cache headers
public/*.png, *.svg       PWA icons
docs/SRS.md               requirements (source of truth)
docs/DECISIONS.md         stack and decisions log
docs/KICKOFF.md           the first-session prompt
```

Planned homes for new code: `src/lib/storage/` (IndexedDB, OPFS), `src/lib/video/` (FrameSource, workers),
`src/lib/i18n/` (strings), `src/components/` (Svelte UI), `src/screens/` (Home, Workspace, Settings).
Workers live next to their module as `*.worker.ts` and are loaded with
`new Worker(new URL('./x.worker.ts', import.meta.url), { type: 'module' })`.

## 6. Current state (reviewed 2026-11-27)

**Scaffold only.** On 2026-11-27 `check` (0 errors), `test` (8 passed), `build` (45 kB JS, 17.8 kB gzip; 53 KiB
precache) and `test:e2e` (5 of 5 passed) were all green. Build step 1 has not started.

| Area | State |
|---|---|
| Velocity and acceleration estimators | Done, tested (quadratic, uneven times, NaN propagation) |
| Polynomial least squares | Coefficients, R squared and residuals done and tested. **No parameter uncertainties yet** (FR-ANL-05, needed in step 6) |
| App shell | Six step chips, placeholder panels. No Home screen, no routing |
| PWA | Manifest, icons and precache configured. No update banner yet (FR-SET-05), no offline-ready indicator (FR-SET-04) |
| Project schema | Types only. No migration, validation or storage |
| Video layer | Interface only |
| i18n | **None.** Strings are hard-coded in `App.svelte` |
| Git | **Not a git repository yet.** Run `git init` (with Simon's OK) before the first commit |

### Known gaps to fix in the step that touches them

- **Gap handling in `velocity`/`acceleration`.** The test "propagates missing marks" expects `v[1] = 1` when
  `x[1]` is NaN: it reports a velocity at a step that has no mark. FR-ANL-02 computes values only "for every marked
  step", and FR-TRK-06 forbids computing across a gap, so the expected value is arguably wrong and should be NaN.
  Confirm with Simon, then fix the code and the test together, saying which was wrong.
- **No pendulum test** yet (hard rule 8). Add one when smoothing (FR-ANL-03) or sinusoidal fits arrive.
- **`schema.ts` is behind SRS section 5.** It is missing `created`, `modified`, track `colour` and overlay
  switches, graph view window, and fit parameters, uncertainties and R squared. DM-03 needs migrations and
  preservation of unknown fields. Fix this in step 1.
- **i18n (FR-SET-01, Must, P1).** All UI text must come from translation files, English (Australia) first. Add a
  minimal typed string table in `src/lib/i18n/` in step 1 and route every new string through it. Do not add an i18n
  library without asking.
- **Fit conditioning.** `polyfit` centres x but does not scale it, and it solves the normal equations. That is fine
  for degree 4 or less on t in seconds. If a test shows poor conditioning, scale too or switch to QR.
- **CSP.** `style-src 'unsafe-inline'` may be removable, because Svelte emits component CSS to a file. Check this
  before release. Add `'wasm-unsafe-eval'` to `script-src` only if WASM ships.
- **`npm audit`.** 4 moderate findings, all in build-time `workbox-build` (glob, minimatch). Nothing ships to users.
  Do not run `npm audit fix --force`, because it downgrades vite-plugin-pwa.

## 7. Build order

P1 first. Do **one step per session** and commit after each. Plan first: list the SRS IDs and files, then build.

1. **Storage and project list.** IndexedDB project store, OPFS media store, `navigator.storage.persist()`, quota
   handling, Home screen with New project and an empty state, autosave (FR-PRJ-01, -02, FR-MED-06, DM-01..03, S1, S2).
   Also add i18n and bring `schema.ts` up to date.
2. **Video layer.** `FrameSource` over WebCodecs in a worker, byte-capped frame cache, codec check with
   `VideoDecoder.isConfigSupported()`, a plain-English error for unsupported video (FR-MED-02, AT-11), rotation
   (FR-MED-04), PTS timing (FR-MED-05), and the fallback path with the timing badge.
3. **Clip step.** Scrubber, frame stepping (buttons at least 56 px, repeat on hold), start and end frames, step size,
   true frame-rate override stored separately, t = 0, zoom and pan (FR-CLP-*).
4. **Scale and axes.** Calibration stick, origin and angle handles, unit entry, +y 90 degrees anticlockwise from +x
   (FR-CAL-*). Pure transform functions in `src/lib/analysis/` with an AT-04 test (scale by k).
5. **Track.** Tap to mark with the loupe (UX-01), keyboard placement (UX-07), auto-advance, undo and redo of at
   least 50 steps (FR-PRJ-03, AT-06), track list, overlays (FR-TRK-01..07).
6. **Analyse.** Table, graphs linked to the video (UX-04), range selection (UX-05), polynomial fits with parameter
   uncertainties from the scaled covariance matrix, R squared and a residual plot (FR-ANL-*). AT-03 test.
7. **Export.** CSV and clipboard, graph image, frame image, project bundle and analysis-only export (FR-EXP-*,
   FR-PRJ-04, -05, DM-04), import on another device (AT-05), three offline sample projects (FR-PRJ-06).
8. **Hardening.** Airplane-mode test (AT-01), WCAG 2.2 AA pass (AT-09), NFR-PERF checks on a low-end Chromebook and
   an iPhone (AT-12), Safari B-frame order (AT-13).

**P2 and later: do not start without asking.** That covers image sequences, the autotracker, sinusoidal and
exponential fits, custom columns, model overlays, camera capture, mass and momentum, and TRZ import.

## 8. Conventions

**Code.** Small, typed, pure functions in `src/lib/`; Svelte components stay thin and call into `src/lib/`. No
`any`. Use `import type` for types (`verbatimModuleSyntax` is on). The maths uses `!` on array indexing as if
`noUncheckedIndexedAccess` were on (it is not, yet); keep that style local and obvious.
Throw `Error` with a plain-English message for programmer errors; return typed results for user-facing failures.
Comments explain why and cite SRS IDs where relevant.

**Maths.** Units are SI internally (m, s, kg). Time is integer microseconds in storage, seconds in analysis. Missing
marks are `NaN` in analysis arrays; never invent values across a gap (FR-TRK-06). Test exact recovery for
polynomial motion with `toBeCloseTo(value, 9)`, and noisy cases with explicit tolerances.

**CSS.** Plain CSS, mobile first, using the tokens in `src/app.css`. Component styles go in the Svelte `<style>`
block. Use the system font stack and `tabular-nums` for numbers. The video surround stays neutral dark in every
theme. Icons are inline SVG.

**Accessibility.** Prefer native elements (`button`, `input type=range`, `dialog`). Show a visible focus ring
(already global). Every canvas interaction needs a keyboard path and an accessible text alternative (the table for
graphs, NFR-A11Y-05).

**Storage and reliability.** No loss of work on tab close, crash, update or full storage (NFR-REL-01). Every error
path offers an export. Apply updates on next launch only, never mid-session (FR-SET-05).

**Tests.** Unit tests sit beside the code as `*.test.ts`. If a unit test needs browser APIs (IndexedDB, OPFS), say so
and choose between `fake-indexeddb` (a dev dependency; ask first) and a Playwright test.

## 9. Working style

- Small commits with clear imperative messages that reference SRS IDs. Do not push or deploy unless asked.
- When a requirement is ambiguous, pick the simplest reading, state it, and flag it in the summary. Ask first if it
  is costly to undo (schema shape, storage layout, dependencies, anything user-visible in a file format).
- Record new decisions in `docs/DECISIONS.md` (one line per decision, with the date and the reason).
- Update section 6 of this file when a build step finishes or a known gap is fixed.
- Test on real devices when you can. When you cannot, say exactly what was not verified.
- Keep private material out of the repo, commits and PRs: personal notes, email addresses, student data, and real
  classroom videos.
