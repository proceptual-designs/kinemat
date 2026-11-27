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

### Build step 1 (storage and project list), agreed 2026-11-27

- Delete: deleted projects go to a "Recently deleted" bin for 30 days, then are removed for good. Restore and "Delete now" are available from the bin. Binned projects still use storage; the storage-full message offers to empty the bin.
- Media is stored once and shared: OPFS files are named by the SHA-256 of their bytes. Duplicating a project, or opening a sample, adds a reference, not a copy. A media file is removed only when no project (including binned ones) refers to it. References are worked out from the project records, not kept as a separate counter.
- Opening a sample creates an editable copy in Your projects; the sample itself never changes.
- Undo history is not saved. After a reload or crash the project comes back exactly, with empty undo and redo.
- Defaults taken (simplest reading, change on request):
  - Persistent storage (`navigator.storage.persist()`) is requested when the first project is created, not on first load.
  - Autosave writes to IndexedDB about 500 ms after a change and flushes on `visibilitychange` and `pagehide` (FR-PRJ-02: within 2 s).
  - A new project is named after the video file, without its extension, and can be renamed.
  - The thumbnail is the clip's start frame, stored as a small JPEG with the project and redrawn when the clip changes.
  - "Open project file" (a `.kinemat` file) sits on Home and on New project. Imports are validated against the schema, size-limited, and checked for unsafe paths (NFR-SEC-03).
  - Storage full (`QuotaExceededError`): keep the work in memory, show a message offering "Export this project" and "Empty the bin". The storage meter turns to a warning at 80 % of the quota.
  - UI text goes through a small typed string table in `src/lib/i18n/` (en-AU).
- 2026-11-27: Clip start and end are set with two handles on a row just under the frame scrubber (same time scale, clip shaded between them), matching the Analyse fit-range slider. A "Clip 12–96" chip beside the frame readout opens a sheet for exact setting: −/+ one frame, a typable frame number, and "Use frame N" (the current frame) for each end. No always-visible Start/End fields.
- 2026-11-27: Step prompts are dropped where the design is self-explanatory (first: Clip). This departs from SRS UX-08 ("each step shows a one-sentence prompt"); the SRS needs updating to match. Open: whether prompts move into the six-step guide (FR-SET-03) instead.
- 2026-11-27: Every workspace step fits a 360 x 670 CSS px viewport (a phone browser with its bars showing) without scrolling. Home may scroll once the project list is long. To fit: no Next buttons (the stepper moves between steps); rarely used settings live in sheets (Clip: step size and real frame rate; Track: overlays and auto-advance); step guidance is a short hint over the video, not a paragraph; Analyse folds residuals and significant figures into a Residuals section; Export has no video.
- 2026-11-27: Expanded layout (1024 px and up), drawn for a Chromebook at 1366 x 650 visible: header, a left step rail (with a keyboard shortcut card), the video in the centre with frame controls and a track bar under it, and a right panel with a live graph above the table. The table is the text alternative to the graph (NFR-A11Y-05); the current frame's row is highlighted and gap rows are shown. With a mouse, the loupe becomes a fixed 4x magnifier in the corner of the video and the cursor is a crosshair.
- 2026-11-27: Medium layout (600 to 1023 px), drawn for Analyse on a tablet in portrait (820 x 1180): the stepper stays on top; the graph, fit-range slider and full fit card (residuals and significant figures open) take the left 60 %; the video with frame buttons and the table take the right 40 %. This swaps SRS section 7's "video on the left" for Analyse only, because the graph is the main view in that step.
- 2026-11-27: Settings (S7): theme (light, dark, high contrast), text size (4 steps), language, length unit, table rounding (2 dp, 3 dp, 3 sf), storage with persistence status and Recently deleted, version, update status and Check now. An update is announced in Settings and installs on the next launch (FR-SET-05). Credits Open Source Physics (SRS Q1).
- 2026-11-27: Step guidance: short hints over the video where the step needs an action on the video (Scale, Axes, Track), plus the dismissible six-step guide (FR-SET-03), which shows each step's sentence to first-time users. No prompt paragraphs in the step panels.
- 2026-11-27: Themes: step 1 sets up colour tokens (CSS custom properties) for light, dark and high contrast, so no colour is hard-coded. Dark and high-contrast screens are checked in step 8 (hardening).

### SRS changes to make (agreed in design, not yet in the SRS)

- Future feature (not P1; phase to be decided, likely P2 or P3 alongside the SRS's "time-varying origin and other reference frames" for moving cameras): **video stabilisation**, either automatic or from fixed points the user marks in the background (reusing the autotracker's template matching to follow them). Marks would stay in image pixels (DM-01), with a per-frame transform from the fixed points applied when deriving world coordinates.

- UX-08: replace "each step shows a one-sentence prompt" with the video hints plus the six-step guide.
- Section 7, Medium layout: in Analyse the graph is on the left and the video on the right; in Analyse on phones the graph is the main view with a video thumbnail.
- Section 7, Step prompts table: the sentences now live in the six-step guide.
- Section 7 and UX-03: workspace steps have no Next buttons; steps fit 360 x 670 without scrolling.
- FR-PRJ-01: deleting moves a project to Recently deleted for 30 days.
- DM-04: the project bundle uses the `.kinemat` extension.

### Build step 2 (video layer), 2026-11-28

- MP4 and MOV: the top-level boxes are walked by their headers and only `ftyp` and `moov` are read and given to mp4box.js, so opening a video never reads the media data, whether `moov` is first or last. Samples are then read one span at a time by offset and decoded with WebCodecs in a worker.
- Frames are numbered by composition time (B-frames reordered); times are integer microseconds from the first frame. Edit lists are ignored for now.
- Each decode request starts at the keyframe before a window of frames and runs to the window's last needed sample, then flushes. Only the window's frames come back, as transferred ImageBitmaps; every VideoFrame is closed straight away.
- Frame cache: 192 MB by default, least recently used first, the frame on screen pinned. The window is sized to half the cap (about 11 frames at 1080p, up to 60 for small video), mostly ahead of the current frame.
- Fallback (HTMLVideoElement plus requestVideoFrameCallback) for WebM, fragmented MP4, codecs WebCodecs cannot decode but the browser can play, and browsers without WebCodecs. The frame interval is measured from about 15 presented frames; the "Frame timing approximate" badge is always shown. Approximate times are never stored in the project.
- Exact frame times, size and rotation are stored with the project the first time its video opens (DM-02), and the clip is set to the whole video.
- When nothing can show the video, the message names the codec (for example HEVC) and the next step (FR-MED-02).
- A small non-fragmented MP4 writer (`src/lib/video/testing/mp4Writer.ts`) builds test fixtures; it is not in the app bundle.

### Build step 3 (Clip), 2026-11-28

- Time model (`src/lib/project/clip.ts`): times come from the stored timestamps, measured from the t = 0 step (default: the clip's first step). A real-frame-rate override scales them by recorded fps / real fps and is stored separately in `clip.fps`, so clearing it undoes it (DM-02). Recorded fps is the mean rate over the whole video, which averages away the rounding of timestamps to whole microseconds.
- A clip is always at least 3 frames, so velocity and acceleration exist; start, end, step and t = 0 are kept valid by `normaliseClip`.
- Home and End on the video go to the first and last frame of the video (not the clip), so students can look outside the clip while choosing it; the transport's outer buttons go to the clip's start and end.
- Playback runs at 0.1x, 0.25x, 0.5x or 1x (default 0.5x) by showing the frame due at the elapsed time; frames the decoder cannot keep up with are skipped.
- Held step buttons repeat after 400 ms, every 80 ms.
- Deferred: pinch and wheel zoom (FR-CLP-06) moves to the Track step, where it matters most; undo and redo of clip changes come with the undo stack in step 5. The wide layouts (step rail, side panels) are not built yet: on larger screens the workspace is centred (max 760 px) and the video grows while always leaving room for the controls.

### Build step 4 (Scale and Axes), 2026-11-28

- Calibration points, axes origins and (from step 5) marks are in upright image pixels: the frame as shown, after the video's rotation is applied. The default origin is moved to the upright frame's centre the first time a rotated video opens.
- World coordinates (`src/lib/analysis/calibration.ts`): +x at the axes angle, anticlockwise on screen from the image's rightward direction; +y 90 degrees anticlockwise from +x (FR-CAL-03). Square pixels are assumed. Until a stick is set, world values are in pixels on the student's axes.
- Stick units: m, cm and mm; the scale readout is always in pixels per metre (FR-CAL-01). Lengths are SI (metres) inside the maths.
- A new project shows a draft stick (level, across the middle 40 % of the frame, 1 m). It becomes the calibration only once the student moves an end; a length or unit typed before that is kept as an unsaved draft, so an untouched stick never sets the scale. Scale is done only when the saved stick gives a usable scale.
- Axes count as done once the step has been opened (the centred, level default is a fine choice) or the axes differ from the default.
- Handles keep a 44 screen-pixel hit area at any video size and keep the grab offset. Arrow keys move a handle 1 image pixel (Shift: 10). On the angle handle, arrow keys turn 1 degree (Shift: 10), or with snap on to the next multiple of 5 (Shift: 15) in that direction. The turn knob sits on +x, or on -x or a shorter arm when +x would leave the frame, and keeps its side for the whole drag.
- Snap to 5 degrees applies to dragging and the − and + buttons, not to a typed angle. It is a working setting, off by default (FR-CAL-02: "on request") and not saved.
- The grid is spaced in round world units (1, 2 or 5 times a power of ten), at least 40 screen pixels apart, aligned with the axes. Its opacity is fixed at 25 % for now: adjustable opacity (FR-CAL-04) needs a new schema field and is deferred (ask before adding it).
- The frame buttons and playback moved to a shared `Transport` component. Scale and Axes show a plain scrubber with the frame buttons (`FrameBar`). The video's focusable slider is now a child of the stage, so overlay handles sit beside it rather than inside it.
