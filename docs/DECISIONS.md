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

- Source: github.com/proceptual-designs/kinemat, in the `proceptual-designs` organisation (the `kinemat` org name on GitHub was already taken; a `kinemat-app` org was created and then renamed). Created private on 2026-11-27 because the licence was not chosen. The licence is now MIT (2026-11-28); making the repo public is Simon's call and has not been done.
- Hosting: Cloudflare Pages through its Git integration (connected in the Cloudflare dashboard): build `npm run build`, output `dist`, production branch `main`, other branches get preview deployments. Node 22 is pinned by `.node-version` (Vite 8 needs 20.19 or 22.12 and later). `public/_headers` sets the CSP and caching (hashed `/assets/*` cached for a year; `index.html`, `sw.js`, `theme.js` and the manifest always revalidated). GitHub Pages was considered on 2026-11-28 and set aside: the organisation's free plan has no Pages for private repos, and Pages ignores `_headers`. Project name `kinemat`.
- Releases (2026-11-28): Cloudflare's production branch is `release`, so `kinemat.pages.dev` changes only when Simon asks to deploy. All work lands on `main`; every push to `main` is a preview deployment at its own hash address and at the stable `main.kinemat.pages.dev`. To deploy: `git push origin main:release` (a fast-forward of `release` to `main`). To roll back: promote an earlier deployment in the Cloudflare dashboard, or move `release` back. Each address is a separate site to the browser (its own install, offline cache and stored projects), so device testing uses `main.kinemat.pages.dev`.

## Decisions log

- 2026-11-27: `AGENTS.md` is the single agent guide for all coding agents; `CLAUDE.md` only imports it.
- 2026-11-27: Velocity and acceleration are NaN at any step without its own mark, as well as across a gap (FR-ANL-02, FR-TRK-06).
- 2026-11-27: `schema.ts` follows the SRS section 5 entity table (created, modified, track colour and overlays, graph view, cached fit results).
- 2026-11-27: Sample clips are supplied by Simon, released as CC0, and committed directly (no Git LFS). The CC0 notice sits with the clips; it does not choose the app's licence. No student video is ever stored in this repo.
- 2026-11-28: Licence: MIT, for the app and the generated sample clips (`LICENSE`, copyright Simon Tyler). The temporary dataset clips in `public/samples/` are MIT too, so they are licence-compatible; they stay gitignored until Simon decides whether to ship them (they would need their attribution notice from `public/samples/SOURCES.md`).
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

### Build step 5 (Track), 2026-11-28

- Marking: one finger or pen shows the loupe (4x what is on screen) and places the mark where it lifts; a second finger cancels it, because that is a pinch. The loupe sits above the finger, else below, else beside it (a phone's 240 px video often has no room above or below). A mouse click places at once, and hovering shows the magnifier in the video's top-right corner. Keyboard: Tab to the mark cursor (it starts at the previous step's mark), move it with the arrow keys (Shift: 10 px), Enter places (UX-07).
- After a mark, the playhead moves one clip step on (FR-TRK-02); the switch is in Track options, not saved. In Track the scrubber, arrow keys and frame buttons move by the clip's step size, and the playhead rests on a clip step.
- The first tap with no track makes "Object 1". Up to 8 tracks, each an Okabe-Ito colour with its own marker shape (white replaces black so it shows on dark video). Icons on light panels use a darker shade of the same hue (3:1 or more).
- The current step's mark of the selected track drags, or nudges 1 px with the arrow keys (FR-TRK-04). Other tracks' marks are drawn but not draggable until their track is selected.
- Overlays: trail (on by default), velocity and acceleration, per track (FR-TRK-07). Vectors are drawn at the current step only, from image-pixel estimates, scaled to 0.1 s of velocity and 0.02 s squared of acceleration; acceleration is dashed so the two differ by more than colour. A trail never bridges a gap.
- Gaps: Go to gap jumps to the next unmarked step between the first and last mark. Fill gaps (in Track options) interpolates linearly in time between the marks either side (FR-TRK-06); the filled marks are ordinary marks, and the action is undoable.
- Undo and redo (FR-PRJ-03, UX-06): 100 steps of snapshots of clip, calibration, axes and tracks, for the session only. One drag or held button is one step (same-key changes within 1.5 s merge). The header buttons say what they would undo or redo; a toast names what was undone. Z undoes and Shift+Z (or Ctrl+Y) redoes, except while typing. Deleting a mark or track, and filling gaps, show a toast with Undo, which only acts if nothing was edited since.
- Zoom and pan (FR-CLP-06, UX-02): pinch with two fingers, mouse wheel, + and - on the focused video (0 resets), and a Hand toggle on the video for one-finger pan; a "2.0x" button shows the zoom and resets it. Up to 8x; the frame always covers the stage. The view is kept for the visit, across steps; it is not saved. Space-drag panning is not built (Space already plays).
- The loupe also shows while dragging the stick and axes handles by touch.
- Autosave fix: the autosaver now saves at most 500 ms after the first unsaved change, rather than 500 ms after the last one, which could postpone saving forever while a student marked steadily (found by the AT-07 test).
- Rescue copy (NFR-REL-01, AT-07): when the page is hidden or closed with unsaved changes, the project JSON is also written synchronously to localStorage (`src/lib/storage/rescue.ts`), because an IndexedDB write started during unload may not finish. On the next start the library saves any rescue copy newer than the stored project, then removes it; if that save fails (storage still full) the rescue is kept and the workspace opens from it. "Newer" compares `modified`, which the workspace now stamps when it captures each change (not when a write finishes), so a slow save of older content cannot hide a newer rescue. Rescues of deleted projects are removed. Media is never put there; if localStorage is full or blocked the rescue is skipped.
- A failed save is retried on its own after 2, 4, 8 ... up to 30 s; retries do not reopen the storage-full dialog, and a new change cuts the wait short.
- Temporary sample clips (MIT, from a public physics dataset; see `public/samples/SOURCES.md`) sit in `public/samples/`, which is gitignored. Production builds delete `dist/samples`; `KINEMAT_SAMPLES=1` keeps them for local testing. The service worker never precaches `samples/**`. They are replaced by Simon's CC0 clips before release.

### Build step 6 (Analyse), 2026-11-28

- Columns (FR-ANL-02, `src/lib/analysis/columns.ts`): t, x, y, vx, vy, speed, ax, ay, size of acceleration, and path length, per clip step, in metres (or pixels on the student's axes before the stick is set). Path length adds the straight segments between consecutive marked steps from the first mark; after a gap the path is unknown, so later path lengths are left empty rather than guessed.
- Estimators (FR-ANL-03): "3-point" (the SRS central differences, the default) and "5-point" (local quadratic least squares over five steps, works for uneven times). The SRS lists "none, 3-point, or 5-point"; the simplest reading is that the plain central difference is the unsmoothed option, so two choices are offered and the active one is always stated. The choice is a working setting for the visit, not saved (no schema field).
- Fits (FR-ANL-05): linear to quartic. Parameter uncertainties are one standard error from the scaled covariance matrix, s^2 (A^T A)^-1 with s^2 = SS_res / (n - m), mapped back to powers of x. The solver now centres and scales x (closing the conditioning gap noted in step 0), so degree 4 on pixel coordinates is fine. A fit needs at least degree + 2 points, so there is at least one degree of freedom for the uncertainties; otherwise the card says how many more points are needed.
- Fit display: parameters named A, B, C... from the highest power (as in the mockup), each with "value ± uncertainty" rounded to the uncertainty's decimal place (uncertainty to 2 significant figures by default; 1 to 3 selectable), and units built from the axes (for example px/s² or 1/m). R squared sits beside the equation so fit quality is always visible (hard rule 7). For a quadratic of a position against time, 2A is shown as the acceleration. A residual plot and a runs test on the residual signs (one-sided, 5 %) warn when the model may be missing part of the motion.
- Graph (FR-ANL-04, UX-04, UX-05): hand-written SVG, not uPlot (simpler touch range selection, no dependency in the bundle). Tap a point to seek the video and open a "Selected point" card (Adjust this mark goes to Track at that frame; Delete mark); drag across the plot or move the two range handles to choose the fit range; arrow keys step between points. Other tracks can be added as extra series; the fit always applies to the selected track.
- Saved: the graph's axes and extra series in `project.graphs[0]`, and the fit's model and range in `project.fits` (graph 0; family "none" keeps a range without a model). Cached fit results are not stored yet; they are recomputed on screen (export will compute them).
- The fit range is stored in the horizontal column's values (as the schema says). Anything that changes what those values mean resets it to all the plotted points: a new axis column, a clip, stick or axes change (and their undo or redo), or a new estimator when the horizontal axis is a velocity or acceleration. Adding or moving marks keeps the student's range unless it ends up covering no points.
- Phone layout: the page never scrolls; the Graph and Table panels scroll inside (the results panel keeps at least 196 px; on a window too short for that, the workspace scrolls instead). The Table tab folds the graph away to give the table the room. The table is the text alternative to the graph (NFR-A11Y-05); each row's frame button seeks the video.
- Not built (gaps): graph pan and zoom (FR-ANL-04 asks for it; the range handles and auto-scaling cover the common need), the table rounding setting (Settings, FR-ANL-10), and saving the estimator choice.

### Build step 7 (Export), 2026-11-28

- `.kinemat` file (DM-04): a ZIP with project.json, the video under media/<original name>, and thumbnail.jpg, every entry STORED. Written by a small hand-written writer (`src/lib/export/zip.ts`) that builds the ZIP as a Blob referencing the stored video, so a whole video is never copied into memory (hard rule 6); the CRC is streamed. No ZIP64, so a project file must stay under 4 GB. fflate is used only to read DEFLATE entries made by other tools, and is loaded only then (it is not in the main bundle).
- Analysis-only file: the same ZIP without media/. The project already records the video's name, size, duration and SHA-256. On import, if this device has a video with that hash it opens at once; otherwise the workspace asks for the video and accepts only the identical file (same SHA-256), so frame numbers and times keep their meaning. A re-encoded copy is refused with a plain message; allowing it (re-timing the marks) is a later decision.
- Import (FR-PRJ-04, NFR-SEC-03): "Open a project file" on Home. Files over 4 GB, non-ZIPs, encrypted entries, more than 64 entries, unsafe paths (absolute, `..`, backslashes, drive letters, control characters), more than one video, a compressed video, and project.json over 20 MB are refused; project.json is validated by `migrateProject`. A project whose id is already on the device is imported as a copy named "(imported)", never overwriting.
- Sharing (FR-PRJ-05): files go to the Web Share sheet where the browser can share files, otherwise they download. A cancelled share does nothing.
- CSV (FR-EXP-01): a header row and a units row; one row per clip step; frame, t, then the chosen columns for each chosen track (named "x ball" when there are several); empty cells for missing values; up to 10 significant figures; UTF-8 with a byte-order mark so spreadsheets read "m/s²"; comma or tab. Default columns x, y, vx, vy, ax, ay for every track, changeable in a sheet (a working setting, not saved). Copy table (FR-EXP-02) puts the same rows on the clipboard as tab-separated text.
- Graph image (FR-EXP-03): an SVG document built from the same graph model as the Analyse screen (`src/lib/analysis/graphModel.ts`, now shared), with title, axis labels and units, every series with its marker shape, the fit, and the equation, parameters with uncertainties, 2A where it applies, R squared and range written underneath; PNG is that SVG drawn at twice the size. Always light colours, for printing.
- Frame image (FR-EXP-04): the current frame at full resolution with the axes, the stick and its length, trails and the current marks.
- Import checks: project.json and the thumbnail are checked against their ZIP checksums, so a file changed in transit is refused even if it still parses. A whole-project file's video must match the SHA-256 the project records, or the import is refused (and the copy removed). Where video storage cannot open, a whole-project file still imports its analysis. Attaching a video checks the size first, then stores and compares the hash in one pass.
- Errors: `readBundle` throws a `BundleError` inside `src/lib/export/`; `library.importFile` turns it into a typed `{ ok: false, message }` for the screen (AGENTS.md section 8). The export screen catches `ZipTooLargeError` and explains it.
- Sharing a large file can outlast the tap that started it; the browser then refuses the share sheet. The prepared file is kept and a "Share" button asks for one more tap; if that is refused too, the file downloads.
- Fit fix found by the new tests: `polyfit` now refuses x values that differ only by rounding (a constant column such as vx for a steady throw), which scaling would otherwise turn into a confident-looking nonsense fit.
- Not done: sample projects (FR-PRJ-06) need Simon's CC0 clips; the temporary MIT clips must not ship. Exports do not yet store cached fit results in `project.fits`.

### Build step 8 (hardening), 2026-11-28

- AT-01 is automated in Chromium (`e2e/hardening.spec.ts`): load once, let the service worker take control, go offline, reload, and run the whole workflow through to CSV and whole-project export. The same test fails if any request leaves the app's origin (NFR-OFF-02).
- AT-09: a keyboard-only run of the whole workflow (Tab to each control, keys only), and an accessibility check on every screen and sheet, in light and dark themes. axe-core is MPL-2.0, which the licence rule does not allow, so the check is a small test-only script (`e2e/support/a11y.ts`): page language, accessible names on every control, text alternatives, table headers, unique ids, and 24 px minimum targets (WCAG 2.5.8). Colour contrast is a unit test over the theme tokens in `app.css` (`src/lib/ui/contrast.test.ts`): text 4.5:1, control borders, focus ring and selected states 3:1, in all three themes. Headless browsers do not open the file picker from a key press, so that one step sets the file after checking the input is reachable by Tab.
- Contrast fixes: control borders (`--line-strong`) darkened to reach 3:1 (light #7f909c, dark #61798a). In dark mode the brand colour is now a light blue (#5aa9e0) with dark text on brand buttons, because it is also used for text and borders; the top bar has its own `--bar` and `--on-bar` tokens so the focus ring stays visible on it. Tick boxes are 24 px.
- Themes (FR-SET-02): until Settings exists, the app follows the device: "increase contrast" or forced colours pick high contrast, otherwise dark or light, changing live. A stored choice (`kinemat.theme`, for Settings later) wins.
- CSP: an automated run applies the production Content-Security-Policy from `public/_headers` to every response and fails on any violation, through graph PNG and frame export. `style-src 'unsafe-inline'` stays: Svelte's `style:` directives write style attributes.
- AT-13: when a video has B-frames, the video worker decodes its first 30 frames once while opening and checks that the decoder returns them in presentation order with timestamps from the frame table. If not (as reported for Safari), the video opens through the element fallback with the "Frame timing approximate" badge instead of showing the wrong picture for a frame number.
- AT-12: `?diag=1` shows a small performance readout (cold start, first frame, frame-step p50 and p95, mark p95, JS heap) for checks on real devices; tests read the same numbers from `window.kinematDiag`. Nothing is sent anywhere. In Chromium on the development PC: start about 120 ms and mark p95 about 17 ms; see the step figures below. Real-device figures are still to be measured (`docs/DEVICE-TESTING.md`).
- The `?diag=1` readout is a developer tool, not student UI: its few English words and fixed light-on-dark colours are exempt from the i18n table and theme tokens (it must stay readable over any theme and is never translated).
- Step timing counts from the earliest step not yet shown (held buttons replace requests) to the frame painted; playback and the first draw after mounting are not steps. Prefetch now follows the direction of travel (mostly ahead going forwards, mostly behind going backwards). The emulated AT-12 test steps at a held button's pace (one step per 80 ms), 40 frames each way through a 1080p clip with a keyframe every 30 frames. On the development PC, decoding in software with nothing else running: p95 about 56 ms forwards and about 122 ms backwards; under parallel test load both can pass 130 ms. The cause: every decode request starts again at the keyframe before it, because WebCodecs needs a keyframe after each flush, so backwards steps through long groups of pictures cost the most. The test only guards against regressions (250 ms); the 100 ms target is for real hardware decoders and is measured with `?diag=1` (`docs/DEVICE-TESTING.md`). If a reference device misses it, the next change is a decoder that stays open across requests (avoiding the re-decode from the keyframe).
- The theme is set before the first paint by `public/theme.js` (a same-origin script, so the CSP allows it), and the browser's own bar colour (meta theme-color) follows the theme.
- AT-13 check: the first 30 frames, read in one block. If the check itself fails (a decoder error), the video opens normally; only a confirmed wrong order switches to the fallback. The check reads timestamps only: a decoder that returned pictures in the wrong order but restamped them in rising order would pass it, so AT-13 still needs the real-Safari check. Only the video's own stepping steers the prefetch direction (thumbnails and exports do not).

### Changes after Simon's first live look, 2026-11-28

- Notices (toasts) close with a button or a sideways swipe (finger, pen or mouse); a short swipe springs back.
- No context menu over the video: a long press there (touch laptops, phones) is for lining up a mark.
- The loupe goes to the corner of the video farthest from the finger or pointer when a gesture starts and stays there, moving only if the finger reaches it. Placing it above the finger made it jump near the edges of the image.
- 2A (acceleration from a quadratic) is no longer shown on the fit card or in graph exports.
- "RMS" is now labelled "RMS residual" and explained in the fit details: the typical distance of the points from the fitted curve.
- Residuals: off by default. A "Residuals" toggle on the fit card shows them in a strip under the graph, on the graph's own x axis; the table has an optional "residual" column (points in the fit range only).
- Undo and redo (buttons and keys) are not offered on the Export step.
- The emulated AT-12 performance test runs only on request (`KINEMAT_PERF=1`, one worker): its timing depends on machine load and made the full suite flaky.
- Animated sample clips (FR-PRJ-06; at first meant as placeholders for filmed samples, now the shipped samples): projectile, constant velocity, free fall, pendulum and colliding carts, generated by `npm run samples:make` (`scripts/sample-clips/`): the physics is computed in Node (the pendulum by RK4 on the full equation), each frame is drawn in Chromium and encoded to H.264 with WebCodecs, and written as a plain MP4 with the test writer. 960 x 540 at 300 px per metre with a 1 m ruler; 30 or 60 fps; five clips, about 0.6 MB in all. Each clip has a JSON file of true values and per-frame positions; `e2e/samples.spec.ts` marks the projectile at its true positions in the real decoded video and checks the fit gives -g/2 (AT-03 on video). Committed in `public/sample-clips/` (MIT). They are the shipped samples (see below).

### Sample projects (FR-PRJ-06), 2026-11-28

- New project screen (S2, `#/new`, from the mockup): Choose a video, Open a project file, and "Or start from a sample". Home's New project button opens it; Open a project file stays on Home too.
- Five samples, all animated (Simon is considering shipping these rather than filmed clips: clean, small, known answers): Thrown ball (rests 0.5 s, thrown at 5 m/s and 55 degrees, bounces once with e = 0.75 and leaves the frame), Trolley (rests 0.5 s, then 0.6 m/s out of the frame), Dropped ball (bounces with e = 0.75), Pendulum (a solid 4 cm ball on a light string, L = 0.60 m labelled from pivot to centre, a physical pendulum with the full equation, no friction), Colliding carts (0.50 kg at 0.8 m/s hits 1.00 kg at rest, perfectly elastic; A rests 0.5 s first and both carts leave the frame). All 960 x 540 (16:9, like landscape phone video), 300 px per metre, a 1 m ruler, about 0.6 MB in all.
- Opening a sample fetches its clip and truth file (precached by the service worker, so it works offline), makes an editable copy named after the sample, and starts it with the scale set from the ruler and the axes origin on the floor line. Students can change both.
- Encoding: 4 Mbps target, quality latency mode, a keyframe every second. A frame-by-frame check found the decoded ball within 0.25 px of its true position, so the earlier "jiggle" was compression shimmer at the old 1.2 Mbps rather than the motion.
- `e2e/samples.spec.ts` opens every sample from the New project screen, marks it at its true positions by clicking the decoded video, and checks: g (thrown and dropped ball), 0.6 m/s (trolley), the pendulum's period from the exported CSV, momentum conservation from two tracks (carts), and opening a sample offline.
- 2026-11-28: The trolley and colliding-carts samples, like the thrown ball, rest for 0.5 s and then run out of the frame (Simon's request), so students choose the clip start and see a whole motion.
- 2026-11-28: User guide in `docs/wiki/` (wiki-style pages, linked from the README). GitHub wikis need a public repository or a paid plan, as Pages does; the pages can be copied into the wiki later unchanged apart from links. It points to Physclips (UNSW) and the Morpheus real-world dataset (MIT) for filmed experiments; neither is redistributed.
