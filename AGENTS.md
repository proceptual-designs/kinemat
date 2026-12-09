# AGENTS.md: Kinemat

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) and for human contributors.
This is the canonical agent guide. `CLAUDE.md` only imports it; edit this file, not that one.

Kinemat (pronounced kin-e-mate) is a free, open-source, offline-first video motion analysis app for high school
physics and maths. It is a web-first, mobile-first, responsive PWA for phones, tablets and Chromebooks. It
re-specifies the most useful parts of Tracker (Open Source Physics) as a native web app. It does not port Tracker.
Owner: Simon Tyler (maths teacher). Australian English in UI text, docs and comments.

## 1. Sources of truth, in order of precedence

1. **`docs/SRS.md`**: the requirements. IDs such as FR-TRK-03, NFR-OFF-01, UX-01, DM-04 and AT-05 refer to it.
   It is the only copy: update it in the same commit as any change to a requirement.
2. **`docs/DECISIONS.md`**: the agreed stack and every later technical decision. Do not change the stack without asking.
   UI work follows the phone-first mockups (kept privately by Simon); where a mockup and the SRS differ, the SRS wins.
3. **This file**: how to work in the repo.

If this file and the SRS disagree, the SRS wins. Tell Simon about the conflict instead of silently picking one.
The project JSON in SRS section 5 is abridged; the entity table above it is the full field list, and `schema.ts`
follows the table.

## 2. Hard rules (never break these)

1. **Clean-room.** Never copy or adapt code from Tracker, TrackLab, jsTrack or trackTS (GPL or AGPL). Ideas and
   published formulas are fine. Do not look up their source to "check how they did it". Kinemat itself is
   MIT-licensed (`LICENSE`); the generated sample clips are CC0 1.0 (`public/sample-clips/LICENSE`). Everything
   added to the repo (code, dependencies) must be compatible.
2. **Mobile first.** Base CSS targets a 360 px portrait phone; add `min-width` queries at 600 px and 1024 px only.
   A container query is fine where a component must fit its own width (Home's title bar hides its centre icon
   on the narrowest phones).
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
KINEMAT_URL=https://main.kinemat.pages.dev npm run test:e2e   # the same tests against a deployment
KINEMAT_PERF=1 npx playwright test -g AT-12 --workers=1        # emulated performance run (alone; timing-sensitive)
npm run samples:make # regenerate the animated sample clips in public/sample-clips/ (after npm run build)
npm run readme:gif   # regenerate docs/images/six-steps.gif (after npm run build; needs Python with Pillow)
npm run icons:beta   # remake public/beta/ (the testing build's icons) from public/ (needs Python with Pillow)
npm run wiki:publish # publish docs/wiki/ to the GitHub wiki (commit docs/wiki first)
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
src/App.svelte            app shell and hash router (Home, New project, Recently deleted, Workspace)
src/app.css               global tokens (--tap, --brand, theme colours) and base mobile-first styles
src/lib/analysis/         pure maths: calibration, kinematics (estimators), fit (polyfit), columns; with tests
src/lib/project/          schema.ts (SCHEMA_VERSION = 1), migration, clip, tracks, undo history
src/lib/storage/          IndexedDB projects, OPFS media, bin rules, autosave, rescue copy
src/lib/video/            FrameSource: demux, frame table, frame cache, WebCodecs worker, element fallback
src/lib/export/           CSV, graph and frame images, .kinemat ZIP files
src/lib/app/              library state, samples, PWA status
src/lib/ui/               routing, view (zoom and pan), loupe placement, theme
src/lib/i18n/             en-AU string table and t()
src/screens/, src/steps/, src/components/   Svelte UI
public/sample-clips/      the shipped animated samples and their truth files (CC0 1.0)
scripts/sample-clips/     the sample-clip generator (npm run samples:make)
public/beta/              icons for testing builds, with a BETA band (npm run icons:beta; favicon.svg by hand)
e2e/                      Playwright tests
public/_headers           Cloudflare Pages CSP and cache headers
docs/SRS.md               requirements (source of truth)
docs/DECISIONS.md         stack and decisions log
docs/DEVICE-TESTING.md    real-device checklist
docs/wiki/                user guide, the source of the GitHub wiki (`npm run wiki:publish`); keep it true to the app
```

Planned homes for new code: `src/lib/storage/` (IndexedDB, OPFS), `src/lib/video/` (FrameSource, workers),
`src/lib/i18n/` (strings), `src/components/` (Svelte UI), `src/screens/` (Home, Workspace, Settings).
Workers live next to their module as `*.worker.ts` and are loaded with
`new Worker(new URL('./x.worker.ts', import.meta.url), { type: 'module' })`.

## 6. Current state (updated 2026-12-01)

**Build steps 1 to 8 are done** (storage and project list, video layer, Clip, Scale and Axes, Track, Analyse,
Export, hardening), including the sample projects (FR-PRJ-06: five animated samples on the New project screen),
except the real-device checks in `docs/DEVICE-TESTING.md`. Released as 0.2.0, 0.3.0, 0.3.1, 0.3.2 and 0.3.3 (`release` branch, tags
`v<version>`). On 2026-12-01 `check` (0 errors, 0 warnings), `test` (all passed), `build` and `test:e2e` (the
rest skipped by design) were green; the e2e suite runs about 120 tests in about 3 minutes.

| Area | State |
|---|---|
| Calibration and axes maths | `src/lib/analysis/calibration.ts`: pixels per unit (m, cm, mm, in, ft or a named unit; results stay in the stick's unit, not converted to metres), image to world and back, angles, snap, grid spacing; tested, including AT-04 |
| Velocity and acceleration estimators | Done, tested (quadratic, uneven times, gaps, pendulum) |
| Polynomial least squares | Coefficients, parameter uncertainties (scaled covariance), R squared, residuals, residual runs test and ± formatting, tested (`src/lib/analysis/fit.ts`). Table columns and 5-point estimator in `columns.ts` and `kinematics.ts`; AT-03 tested |
| Project schema | Matches the SRS section 5 entity table plus media identity (name, bytes, type, duration, sha256). `migrateProject` keeps unknown fields (DM-03) and validates (NFR-SEC-03); tested |
| Storage | IndexedDB project store (`src/lib/storage/projectStore.ts`), OPFS media store by SHA-256 (`mediaStore.ts`, streaming hash in `sha256.ts`), bin and shared-media rules (`rules.ts`), autosave debouncer (`autosave.ts`), persistence and quota (`persist.ts`). Pure parts unit tested; IndexedDB and OPFS covered by `e2e/library.spec.ts` in Chromium |
| Screens | Home (project list, menu: open, rename, duplicate, delete with Undo; storage meter; iOS hint; offline badge), Recently deleted (restore, delete now, empty with confirm), storage-full dialog. Hash router (`src/lib/ui/route.ts`) |
| New project | The S2 New project screen (`src/screens/NewProject.svelte`, `#/new`): choose a video (or drop a video or `.kinemat` file anywhere on the screen, UX-11, `src/lib/app/dropped.ts`) (probed with an HTMLVideoElement in `src/lib/video/probe.ts`: size, duration, thumbnail; stored and opened after Create project, with an optional name whose placeholder is the video's name), open a project file, or start from one of five samples (`src/lib/app/samples.ts`) |
| i18n | Typed en-AU string table (`src/lib/i18n/`); all new UI text goes through `t()` |
| Themes and Settings | Colour tokens for light, dark and high contrast in `src/app.css`. Settings (`src/screens/Settings.svelte`, `#/settings`, from the Kinemat menu): appearance (System, Light, Dark, High contrast), video decoder (Default, Software, Hardware; `chooseDecoder`) Show the autotracker, text size (Standard, Large, Larger: the root font size; every font size is in rem), table values (automatic, decimal places or significant figures; `src/lib/analysis/format.ts`) and Show hints again, kept in localStorage (`src/lib/app/settings.ts`, `src/lib/ui/theme.ts`; `public/theme.js` applies theme and text size before the first paint). Use rem, not px, for any new font size |
| PWA and app menu | The Kinemat menu (`src/components/AppMenu.svelte`: About, Help and guides on the wiki, Send feedback (a `mailto:` link to hello@kinemat.app, `src/lib/app/feedback.ts`), Check for updates, Install where the browser offers it, and Your projects off Home) is Home's title button and a hamburger in the centre of every other screen's top bar (global `.topbar` grid in `app.css`, UX-10); the Ready offline chip opens the same update and install items and turns into Update now when a version is waiting; no banners. Version on Home. About screen (credits, licence, privacy, disclaimers, third-party notices built by `scripts/thirdPartyNotices.ts`). Updates (`src/lib/app/pwa.svelte.ts`, rules in `updatePolicy.ts`, manual check in `manualCheck.ts`): checks only on Home, installs at a launch. Install: `install.svelte.ts`. `e2e/update.spec.ts` serves a changing, slow or failing sw.js from a test server. First visit: the chip shows the offline download's percentage (`firstLoad.ts`) |
| Video layer | `src/lib/video/`: demux (`demux.ts`, mp4box, reads only ftyp and moov), frame table with B-frame reordering (`frameTable.ts`), byte-capped LRU cache (`frameCache.ts`), WebCodecs worker (`video.worker.ts`, `webcodecsSource.ts`), element fallback with approximate timing (`elementSource.ts`), chooser with plain-English errors (`open.ts`). Pure parts unit tested; `e2e/video.spec.ts` checks every frame of a burned-in-counter H.264 clip in Chromium (AT-02 style), the WebM fallback badge and a non-video file (AT-11) |
| Workspace | Header with save status, six-step `Stepper`, `VideoCanvas` (upright frame, timing badge, arrow keys, Space plays), autosave via `createAutosaver` (flushes on pagehide and when hidden). **Clip step** (`src/steps/ClipStep.svelte`): playhead plus start and end handles, hold-to-repeat stepping, playback 0.1x to 1x, clip settings sheet (nudge, type or use the current frame for each end, step size, real frame rate, t = 0, speed). Time model in `src/lib/project/clip.ts`, tested. **Scale step** (`ScaleStep.svelte`, `ScaleOverlay.svelte`): draggable stick ends, length and unit (m, cm, mm, in, ft, Other… for a named unit), scale readout, plane-of-motion reminder. **Axes step** (`AxesStep.svelte`, `AxesOverlay.svelte`): draggable origin, round turn handle that stays where it is dropped along +x (so the axis can run through two points of a line in the frame), typed or nudged angle, snap to 5 degrees, grid. Handles (`Handle.svelte`) drag and move by keyboard. **Track step** (`TrackStep.svelte`, `TrackOverlay.svelte`, `Loupe.svelte`): tap with loupe, click, or keyboard cursor to mark; auto-advance; drag or nudge a mark; up to 8 tracks with colour and shape; trail, velocity and acceleration overlays; mark strip; Delete mark, Go to gap, Fill gaps. Track logic in `src/lib/project/tracks.ts`, tested. **Undo and redo** (`src/lib/project/history.ts`, AT-06 tested) for clip, stick, axes and marks; header buttons and Z / Shift+Z. **Zoom and pan** (`src/lib/ui/view.ts`): pinch, wheel, keys, Hand toggle. **Rescue copy** on page hide (`src/lib/storage/rescue.ts`, AT-07). **Analyse step** (`AnalyseStep.svelte`, `Graph.svelte`, `FrameThumb.svelte`): status line (pixels warning, approximate timing) only when needed; Show chips (which tracks the graph draws and fits); Analyse row (object, y vs x shared by the graph, a model per object, Residuals); one graph with every shown track and its fit in its colour, one shared fit range (drag or handles), pan and zoom (pinch, wheel, Shift-drag, buttons, + - 0; saved as `graph.view`; `src/lib/analysis/graphView.ts`, tested); fit card with uncertainties, R squared and residuals for the analysed object, and a comparison of every shown fit; tap any point to seek and see its frame (thumbnail, values, Adjust, Delete); table with columns and estimator. Model in `src/lib/analysis/graphModel.ts` (tested), shared with the graph exports. **Export step** (`ExportStep.svelte`, `src/lib/export/`): CSV and clipboard, graph PNG and SVG, frame PNG, whole-project and analysis-only `.kinemat` files via share or download. **Import** on Home ("Open a project file") and attaching the video to an analysis-only project (AT-05 tested end to end) |
| Autotracker (P2) | `src/lib/tracking/`: colour ZNCC template tracker with prediction, wider and colour re-search, gaps not guesses (`autotrack.ts`), the run loop (`run.ts`), frames read from the video (`frames.ts`); unit tested on synthetic scenes (`testing/scene.ts`). Autotrack and Check buttons on the Track step; the dashed tracker box is sized by the Tracker size slider or its corner handle, which moves to a corner on the video near the right or bottom edge (`src/lib/ui/trackerCorner.ts`); near an edge the box is drawn smaller than the chosen size and the slider says so; e2e on the Thrown ball and both Colliding carts. Research and the comparison with learned trackers: branch `spike/autotracking` |
| Git | `main` tracks `origin` (github.com/proceptual-designs/kinemat, public; its wiki is the user guide). `release` is Cloudflare's production branch (see Working style) |

**Not verified:** real iPhone, iPad and Chromebook behaviour; Safari's OPFS writable streams (Playwright's
WebKit on Windows cannot open OPFS at all, so the app shows its "cannot store videos" message there); quota
errors on a genuinely full device; persistent-storage prompts; WebCodecs on Safari and Firefox (including the
B-frame order bug in AT-13); HEVC phone video; real 1080p and 240 fps clips against NFR-PERF-01 and -03; the
fallback path's frame accuracy on real devices. Checked on a Pixel 6 (Chrome 158, 2026-11-29): its hardware H.264
decoder returned stale frames, so WebCodecs now prefers the software decoder up to 1080p (DECISIONS); HEVC and
4K still use the hardware decoder and are not checked for stale frames. On 2026-12-01 the same Pixel 6 passed the
touch, loupe, autotrack (no stale frames) and offline checks, and met the step and mark targets on the samples (results in
`docs/DEVICE-TESTING.md`). On 2026-12-02 a ZTE P501 (Android 11 Go, 1 GB, Chrome 131 with no software H.264
decoder) showed stale frames from the hardware decoder; the worker now copies each frame synchronously and
waits for the copy (one-pixel read) before closing it, which fixed them there (DECISIONS). Held frame steps
wait for the shown frame, and the frame cache follows `navigator.deviceMemory`. Whether the copy fix also
cures the Pixel 6's hardware decoder is not checked.

### Known gaps to fix in the step that touches them

- **Video layer gaps:** WebM and fragmented MP4 use the approximate fallback (a WebM demuxer, or Mediabunny, could
  give them exact times); edit lists are ignored; wide layouts are not built.
- **Step 4 leftovers:** grid opacity is fixed (FR-CAL-04 asks for adjustable; needs a schema field, ask first).
- **Step 5 leftovers:** Space-drag panning (UX-02) is not built. The Table and Graph tabs on the phone Track
  screen come with Analyse (step 6). The loupe, touch dragging and Hand panning passed on a Pixel 6 (2026-12-01);
  pinch is tested only with emulated pointer events, and none of it on an iPhone or iPad yet. A drag that turns into a pinch keeps moving the dragged handle.
- **Animated sample clips** (`public/sample-clips/`, CC0 1.0, `npm run samples:make`) are the shipped samples (New project
  screen, precached for offline use).
- **Thumbnails** come from about 0.1 s into the video, not yet from the clip's start frame (needs the clip, step 3).
- **Safari OPFS writes:** `mediaStore.put` needs `createWritable`. If an older Safari lacks it, add a worker that
  writes with `createSyncAccessHandle`.
- **Step 8 leftovers:** everything in `docs/DEVICE-TESTING.md` (real-device AT-01, AT-09 with screen readers,
  AT-10, AT-12 numbers, AT-13 on Safari, touch, sharing, storage), except what its Results section records for
  the Pixel 6 (touch except pinch, and offline; its AT-12 numbers are partial: 960 x 540 samples, no 1080p clip, memory or cold start).
- **Step 7 leftovers:** Allowing a re-encoded copy of the video
  for an analysis-only file (it would need re-timing the marks) is not built. No ZIP64, so project files stay under 4 GB.
- **Step 6 leftovers:** storing cached fit results in `project.fits` (export should compute them).
- **Cloudflare Web Analytics on kinemat.app.** Cloudflare adds its analytics beacon to pages served at kinemat.app
  (not at kinemat.pages.dev). The CSP blocks it, so nothing is collected, but the console shows an error and
  `e2e/csp.spec.ts` fails against kinemat.app. Turn it off in the dashboard when the setting can be found (Simon, 2026-12-03).
- **CSP.** `style-src 'self'` with no `'unsafe-inline'` (checked 2026-11-30, `e2e/csp.spec.ts`): never set a
  style with a `style="..."` attribute in markup or `setAttribute('style')`; use `style:` directives or classes.
  Add `'wasm-unsafe-eval'` to `script-src` only if WASM ships.
- **`npm audit`.** 4 moderate findings, all in build-time `workbox-build` (glob, minimatch). Nothing ships to users.
  Do not run `npm audit fix --force`, because it downgrades vite-plugin-pwa.

## 7. Build order

P1 first. Do **one step per session** and commit after each. Plan first: list the SRS IDs and files, then build.

1. **Storage and project list.** IndexedDB project store, OPFS media store, `navigator.storage.persist()`, quota
   handling, Home screen with New project and an empty state, autosave (FR-PRJ-01, -02, FR-MED-06, DM-01..03, S1, S2).
   Also add i18n, DM-03 migrations and unknown-field preservation. Follow the step 1 decisions in
   `docs/DECISIONS.md` (recently deleted bin, media shared by content hash, samples open as copies).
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
7. **Export.** CSV and clipboard, graph image, frame image, project bundle and analysis-only export, both as
   `.kinemat` files (FR-EXP-*, FR-PRJ-04, -05, DM-04), import on another device (AT-05), three offline sample projects (FR-PRJ-06).
8. **Hardening.** Airplane-mode test (AT-01), WCAG 2.2 AA pass (AT-09), NFR-PERF checks on a low-end Chromebook and
   an iPhone (AT-12), Safari B-frame order (AT-13).

**P2 and later: do not start without asking.** The autotracker (FR-TRK-09) was started at Simon's request on
2026-11-29. The rest covers image sequences, sinusoidal and
exponential fits, custom columns, model overlays, camera capture, mass and momentum, TRZ import, and video
stabilisation (automatic or from user-marked fixed points).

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
- No claude.ai links (session links, private artifacts) in commits, PR descriptions or repository files: they are
  private and look like leaks in a public repository. Keep the `Co-Authored-By` trailer.
- **Deploying.** Every push to `main` is a preview at `main.kinemat.pages.dev` (and a hash address). Production
  (`kinemat.app`, also served at `kinemat.pages.dev`) is the `release` branch: deploy only when Simon asks. Bump `version` in `package.json`
  (semver) on `main` first, then `git push origin main:release` (fast-forward only; never force) and tag
  `v<version>`. Roll back in the Cloudflare dashboard or by moving `release` back. Builds from any other branch, and
  local builds, are testing builds: BETA icons and a note in About (`KINEMAT_CHANNEL=release` builds one without).
  **Beta** (`beta.kinemat.app`) serves the `beta` branch (a Pages custom domain whose proxied CNAME points at
  `beta.kinemat.pages.dev`), so it always shows the latest push there. To put a branch or commit on beta, even an
  unmerged one: `git push -f origin <branch-or-commit>:beta`. Force pushes are fine here, never to `release`.
- **Every commit Claude makes is reviewed first.** A PreToolUse hook (`.claude/settings.json`,
  `.claude/hooks/require-review.mjs`) blocks `git commit` until a review is recorded for the exact pending changes:
  run `/code-review` on the diff (use `git add -N` on new files so the reviewer sees them), fix real findings (or say
  why not), run the checks, then, as a separate command,
  `node .claude/hooks/require-review.mjs --mark "<what was reviewed, findings, fixes>"`, and commit without editing
  in between. Staging after the review is fine; editing is not. One commit per command; no `cd ~`, `GIT_DIR` or
  `--git-dir` around a commit (use `git -C`). The hook fails closed when unsure. Review notes are kept in
  `.git/claude-reviews/` (not in the repository). Commits made by hand are not gated.
- When a requirement is ambiguous, pick the simplest reading, state it, and flag it in the summary. Ask first if it
  is costly to undo (schema shape, storage layout, dependencies, anything user-visible in a file format).
- Record new decisions in `docs/DECISIONS.md` (one line per decision, with the date and the reason).
- Update section 6 of this file when a build step finishes or a known gap is fixed.
- Test on real devices when you can. When you cannot, say exactly what was not verified.
- Keep private material out of the repo, commits and PRs: personal notes, email addresses and student data. No student
  video is ever stored in this repo. Sample clips are committed directly (no Git LFS) with their licence
  notice beside them: the generated clips in `public/sample-clips/` are CC0 1.0. Kinemat ships no filmed clips
  (Simon, 2026-11-28): the wiki links to free sources of filmed experiments instead.
