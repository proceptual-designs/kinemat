# Kinemat: instructions for Claude Code

Kinemat (kin-e-mate) is a free, open-source, offline-first video motion analysis app for the classroom.
It is a web-first, mobile-first, responsive PWA for phones, tablets and Chromebooks. It re-specifies the
most useful parts of Tracker (Open Source Physics) for high school. Owner: Simon Tyler (maths teacher).

## Source of truth

- The SRS: https://claude.ai/artifact/XWs32rm8S1yyZJmEy7oBic . Requirement IDs (FR-*, NFR-*, UX-*, DM-*, AT-*) refer to it.
  If `docs/SRS.md` exists, read that. Ask Simon to export the SRS to `docs/SRS.md` if it does not.
- `docs/DECISIONS.md` summarises the agreed stack. Do not change the stack without asking.
- Where the SRS and these notes disagree, the SRS wins. Tell Simon about the conflict.

## Hard rules

1. **Clean-room.** Never copy or adapt code from Tracker, TrackLab, jsTrack or trackTS (GPL or AGPL). Ideas and published
   formulas are fine. Do not add a LICENSE file; the licence is not chosen yet.
2. **Mobile first.** Write base CSS for a 360 px portrait phone, then add `min-width` queries (600 px, 1024 px).
   Primary touch targets are at least 44 px. Nothing depends on hover, right-click or a physical keyboard.
   No horizontal page scroll from 320 px. Every action must also work by keyboard (WCAG 2.2 AA).
3. **Offline and private.** After first load every P1 feature works with the network off. No runtime network
   requests except the update check. No third-party scripts, fonts, analytics or CDNs. No accounts.
4. **No WebAssembly threads** (they need COOP/COEP headers). WASM, if used, is single-threaded in a worker.
5. **Never hold a whole video in memory.** Decode a sliding window of frames, capped by bytes, and release frames promptly.
6. **Honest measurement.** Marks are stored in image pixels (DM-01). World coordinates are derived, never stored.
   Frame times come from stored timestamps. Show units, timing source and fit quality.
7. **Maths is tested.** Any estimator or fit has unit tests against known motion (free fall, uniform velocity, pendulum).
   Fix the code, not the test, unless the test's expectation is wrong. Say which.
8. Keep the shell small (NFR-OFF-04: 5 MB or less compressed, excluding sample clips).

## Stack

TypeScript, Vite, Svelte 5 (runes), plain CSS. vite-plugin-pwa (Workbox). mp4box.js demux and WebCodecs decode
in a worker, with an HTMLVideoElement plus `requestVideoFrameCallback` fallback (show a "frame timing approximate"
badge). Canvas 2D for video, overlays and graphs (uPlot is a candidate). IndexedDB via `idb` for analysis, OPFS for media,
`fflate` for the project ZIP. Vitest and Playwright. Hosting: Cloudflare Pages (static, no backend).

## Commands

```
npm install
npm run dev
npm run check      # svelte-check, must report 0 errors
npm test           # vitest
npm run build      # must succeed; dist/ is the deploy output
npm run test:e2e   # Playwright; run `npx playwright install` once, build first
```

Before finishing any task run `npm run check`, `npm test` and `npm run build`. Report what you ran and the result.

## Current state

Scaffold only. Exists and tested: velocity and acceleration estimators (`src/lib/analysis/kinematics.ts`) and polynomial
least squares (`src/lib/analysis/fit.ts`). Exists, untested in a browser: app shell with the six steps
(`src/App.svelte`), PWA config, project types (`src/lib/project/schema.ts`), video contract (`src/lib/video/types.ts`).
Not built: everything else.

## Build order (P1 first; do one step per session, commit after each)

1. **Storage and project list.** IndexedDB project store, OPFS media store, request persistent storage, Home screen
   with New project and empty state (FR-PRJ-*, DM-*, S1, S2).
2. **Video layer.** `FrameSource` over WebCodecs in a worker, byte-capped frame cache, codec check with
   `VideoDecoder.isConfigSupported()` and a plain-English error for unsupported video, fallback path with the timing badge.
3. **Clip step.** Scrubber, frame stepping (buttons at least 56 px, repeat on hold), start and end frames, step size,
   true frame-rate override (stored separately so it can be undone).
4. **Scale and axes.** Calibration stick, origin and angle handles, unit entry.
5. **Track.** Tap to mark with a loupe (UX-01), auto-advance, undo and redo, track list, overlays.
6. **Analyse.** Table, graphs linked to the video (UX-04), range selection, polynomial fits with parameter
   uncertainties from the scaled covariance matrix, R squared, residual plot.
7. **Export.** CSV, graph image, project bundle and analysis-only export (FR-PRJ-04, DM-04), import on another device.
8. **Hardening.** Airplane-mode test, WCAG 2.2 AA pass, NFR-PERF checks on a low-end Chromebook and an iPhone.

P2 and later, do not start without asking: image sequences, autotracker, sinusoidal and exponential fits, custom
columns, dynamic models, TRZ import.

## Working style

- Small commits with clear messages. Do not push or deploy unless asked.
- Prefer small, typed, pure functions in `src/lib/`; keep Svelte components thin.
- When a requirement is ambiguous, pick the simplest reading, state it, and flag it in the summary. Ask first if it is
  costly to undo.
- Do not add dependencies without saying why, and check size and licence (MIT, Apache-2.0, BSD or ISC only).
- Record new decisions in `docs/DECISIONS.md`.
- Test on real devices when you can; browser emulation does not reproduce codec, storage or touch quirks. If you cannot,
  say what was not verified.
