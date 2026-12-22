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

`docs/wiki/` is the source of the GitHub wiki (the user guide): keep it true to the app.
`npm run icons:beta` remakes `public/beta/` except `favicon.svg`, which is made by hand.
Workers live next to their module as `*.worker.ts` and are loaded with
`new Worker(new URL('./x.worker.ts', import.meta.url), { type: 'module' })`.

## 6. Current state (updated 2026-12-01)

**Build steps 1 to 8 are done** (storage and project list, video layer, Clip, Scale and Axes, Track, Analyse,
Export, hardening), including the sample projects (FR-PRJ-06: five animated samples on the New project screen),
except the real-device checks in `docs/DEVICE-TESTING.md`. Released as 0.2.0, 0.3.0, 0.3.1, 0.3.2 and 0.3.3 (`release` branch, tags
`v<version>`). On 2026-12-01 `check` (0 errors, 0 warnings), `test` (all passed), `build` and `test:e2e` (the
rest skipped by design) were green; the e2e suite runs about 120 tests in about 3 minutes.

Rules that came out of the finished steps:

- All new UI text goes through `t()` (`src/lib/i18n/`). Use rem, not px, for any new font size.
- Results stay in the calibration stick's unit, not converted to metres.
- App updates are checked only on Home and installed at a launch; no banners.
- `migrateProject` keeps unknown fields (DM-03).
- The autotracker leaves gaps, not guesses. Its research and the comparison with learned trackers are on the branch
  `spike/autotracking`.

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

- **Autotracker gaps** (from review, 2026-12-22; read from the code, not reproduced): (1) with two identical objects
  touching near an edge, about equally far from the prediction, and a third out of reach, it takes one (only the first
  mark is flagged) instead of stopping as ambiguous; (2) a run can end early as left the view when the object is
  hidden for a frame by an edge with weak look-alikes both near and out of reach; (3) tapping a ball, then a different
  object that is not round on the same track, keeps the ball's tracker size; (4) on a slow device, a tap that corrects
  a run still going may not be centred.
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

Steps 1 to 8 (P1) are done; section 6 lists them and what is left over.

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

**Maths.** Marks are stored in image pixels. Analysis works in the calibration stick's unit (pixels until it is set)
and seconds, never converted to metres. Time is integer microseconds in storage, seconds in analysis. Missing marks are `NaN` in analysis arrays; never invent values across a gap (FR-TRK-06). Test exact recovery for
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
