# Technical decisions

Source of truth: the Kinemat SRS, section 8. Summary of the agreed stack:

| Concern | Choice |
|---|---|
| Language, build | TypeScript, Vite |
| UI | Svelte 5 (Preact is the fallback), plain mobile-first CSS |
| PWA | vite-plugin-pwa (Workbox), prompt-to-update |
| Video | mp4box.js demux in a worker, WebCodecs decode; HTMLVideoElement + requestVideoFrameCallback fallback |
| Rendering, graphs | Canvas 2D; uPlot as a candidate |
| Maths | TypeScript, unit-tested against known motion |
| Storage | IndexedDB (idb) for analysis, OPFS for media, fflate for the project ZIP |
| Testing | Vitest; Playwright (Chromium, Firefox, WebKit, phone sizes); manual runs on real devices |
| Hosting | Cloudflare Pages, static, no backend |

Rules: no WebAssembly threads (they need COOP/COEP headers); no third-party origins at runtime;
clean-room implementation, so do not copy code from GPL or AGPL projects such as Tracker, TrackLab or jsTrack.

## Repository and hosting

- Source: github.com/proceptual-designs/kinemat, in the `proceptual-designs` organisation (the `kinemat` org name on GitHub was already taken; a `kinemat-app` org was created and then renamed). Created private on 2026-11-27 because the licence is not chosen; make it public once a licence is added.
- Hosting: Cloudflare Pages, build `npm run build`, output `dist`. Project name `kinemat` if available.

## Decisions log

- 2026-11-27: `AGENTS.md` is the single agent guide for all coding agents; `CLAUDE.md` only imports it.
- 2026-11-27: Velocity and acceleration are NaN at any step without its own mark, as well as across a gap (FR-ANL-02, FR-TRK-06).
- 2026-11-27: `schema.ts` follows the SRS section 5 entity table (created, modified, track colour and overlays, graph view, cached fit results).
- 2026-11-27: Sample clips are supplied by Simon, released as CC0, and committed directly (no Git LFS). The CC0 notice sits with the clips; it does not choose the app's licence. No student video is ever stored in this repo.
- 2026-11-27: Project files use the extension `.kinemat`. The file is the DM-04 ZIP (project.json, media stored uncompressed, thumbnail). The analysis-only export uses the same extension and leaves out the media file.
- 2026-11-27: Frame controls stay under the video, as in SRS section 7, despite UX-09 (thumb reach). Revisit after real-device testing.
- 2026-11-27: Phone-first mockups: https://claude.ai/artifact/UUv3nR81n29oDSeFSXvRw3 (private design canvas).
- 2026-11-27: Changing the clip never deletes marks. Marks outside the clip (or off the step size) are kept, greyed out, and left out of the table, graphs and fits; widening the clip brings them back. The Clip step says how many marks are affected.
- 2026-11-27: Revisiting steps: a mark strip under the scrubber shows marked frames and gaps; Track has Delete mark and Go to gap; tapping a graph point offers Adjust this mark (loupe on that frame, without leaving Analyse); undo names what it undid; Analyse warns when values are in pixels because Scale is not set.
- 2026-11-27: In Analyse the graph replaces the video as the main view. The video shrinks to a thumbnail of the current frame (tap to open it full size), keeping the graph-video link (UX-04). The frame buttons and scrubber become one two-handle fit-range slider under the time axis, whose ticks double as the mark strip. Tapping a graph point changes the frame.
- 2026-11-27: In Analyse the model to fit (No fit, Linear, Quadratic, Cubic, Quartic) is a dropdown, not a row of chips, to save space.
