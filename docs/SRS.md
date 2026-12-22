# SRS: Offline-first Video Motion Analysis App (Kinemat)

Nov 27, 2026 · @Simon Tyler

## 1. Introduction

This SRS specifies a browser-based, offline-first video motion-analysis app for high school physics, with maths modelling built in. It rebuilds the core Tracker workflow as a free, open-source, web-first and mobile-first app: designed for a phone-sized screen first, then scaled up to Chromebooks and laptops with one responsive interface. Name: Kinemat (pronounced kin-e-mate), published on GitHub as proceptual-designs/kinemat and hosted on Cloudflare Pages.

**Purpose.** One source of truth for the product owner, designers (Claude Design) and developers: what to build, in what order, and how to tell it is done.

**Scope.** In scope for v1: load a video or image sequence, choose the frames, calibrate scale and axes, mark an object frame by frame (by hand, then assisted), graph position, velocity and acceleration, fit curves, and export data. Out of scope for v1: accounts or cloud sync, 3D, spectroscopy line profiles, dynamic-model simulation, live collaboration.

**Baseline.** Tracker is a free tool [built on the Open Source Physics Java framework](https://www.linuxlinks.com/Tracker-2/). Its browser edition, [Tracker Onl](https://opensourcephysics.github.io/tracker-online/)[n](https://opensourcephysics.github.io/tracker-online/)[ine](https://opensourcephysics.github.io/tracker-online/), is a Java-to-JavaScript conversion that needs a first online visit, and formats such as MOV and AVI may open but not display. This SRS does not port Tracker. It re-specifies the same teaching workflow as a native web app.

**Positioning.** A market review found that Vernier Video Analysis is a polished but paid PWA, and that the free browser tools (TrackLab, jsTrack) are unproven. This app is the free, open-source option: the most useful Tracker features for high school, in a web-first, mobile-first, responsive interface. Tracker Online is the benchmark to beat: it is slow to start and its interface is poor on phones and tablets. The maths-modelling workflow (fit and overlay) is a strength, not the only audience.

**Conventions.** "Shall" means mandatory. Requirement IDs look like FR-TRK-03. Priority uses MoSCoW (M must, S should, C could). Phase is P1 (MVP), P2 or P3.

| Term | Meaning |
| --- | --- |
| Clip | The frames chosen for analysis: start frame, step size, end frame |
| Step | One analysed frame within a clip |
| Track | A named object with one mark per step, e.g. "ball" |
| Mark | An (x, y) position placed on a step, stored in image pixels |
| World coordinates | Positions in the calibration stick's unit (pixels until it is set), after calibration and axes are applied |
| PTS | Presentation timestamp of a decoded video frame |
| PWA | Installable web app that works offline through a service worker |
| OPFS | Origin Private File System: browser-managed file storage for large media |

## 2. Product overview

A student turns a phone video of a moving object into graphs of position, velocity and acceleration, then fits a model, on a school Chromebook or a phone, with no account and no network after first load.

**Design principles**

1. **Guided flow.** Tracker's own getting-started sequence is open, clip, calibrate, set axes, track, plot ([Tracker help](https://opensourcephysics.github.io/tracker-website/download/tracker_help.pdf)). The app presents these as visible steps, not hidden menus.
2. **Web and mobile first, keyboard complete.** Every action works by finger and by keyboard.
3. **Offline by default.** After the first load, no feature needs the network.
4. **Data stays on the device.** No upload, no accounts, no third-party scripts.
5. **Light on low-end hardware.** Decode only the frames in view; never hold a whole video in memory.
6. **Honest measurement.** Units, frame-timing source and fit quality are always visible.
7. **One responsive interface.** The same app and URL reflow from a 360 px phone to a desktop. Layouts are designed phone-first; larger screens add space and panels, never extra features. Nothing depends on hover or a physical keyboard.
8. **Fast.** The app opens quickly and stays responsive on low-end hardware. Tracker Online's slow start is what this app must not repeat.
9. **Free and open.** No fees, licence keys or accounts for schools or students. Source code is public.

**Users**

| Persona | Typical device | Needs |
| --- | --- | --- |
| Student (high school, Years 9 to 12; first-year university also served) | School Chromebook, \
own phone or tablet | Get from video to graph quickly; see how the graph relates to the motion |
| Physics teacher | Chromebook, laptop, iPad | Prepare a clip, calibrate it, hand out a starter project, collect results as files |
| Maths teacher | Same | Use real motion data to test linear, quadratic and sinusoidal models |

**Primary use cases**

| ID | Scenario | Output |
| --- | --- | --- |
| UC-1 | Thrown ball filmed side-on | Quadratic fit of y(t); estimate of g |
| UC-2 | Trolley at constant speed | Linear fit of x(t); velocity from slope |
| UC-3 | Pendulum | Sinusoidal fit of x(t); period |
| UC-4 | Two-object collision | Two tracks; momentum before and after (P2) |
| UC-5 | Teacher supplies a pre-calibrated clip | Student only marks and analyses |
| UC-6 | 240 fps slow-motion phone video | True frame rate override gives correct time axis |

**How it differs from Tracker.** Tracker is a Java desktop application, and Tracker Online is its Java-to-JavaScript conversion ([source](https://opensourcephysics.github.io/tracker-online/)). This app is written for the web from the start: a mobile-first responsive layout, a fast start, browser-native video decoding, and a smaller, curated feature set aimed at the first ten minutes of use.

**Success measures (proposed, to validate in pilot)**

- A new student reaches a first graph within 10 minutes without teacher help.
- All P1 features pass a full test in airplane mode on a low-end Chromebook and an iPhone.
- Mark placement on a phone reaches a precision of 1 pixel or better using the magnifier loupe.
- Opening a saved project shows its first video frame within 5 seconds on the reference Chromebook and phone (proposed).
- Every P1 step can be done on a phone in portrait with no horizontal scrolling and no page zoom.

## 3. Tracker feature audit

P1 keeps Tracker's six-step core (clip, calibrate, axes, track, plot, export) and defers or drops specialist tools. The left column follows the [Tracker feature list](https://opensourcephysics.github.io/tracker-website/) and the [Tracker 6 help](https://opensourcephysics.github.io/tracker-website/download/tracker_help.pdf).

**Selection rule.** P1 includes a feature only if a typical high-school motion lab uses it. Features aimed at university or research use stay in P2 or P3, even where Tracker offers them.

| Tracker feature | Decision | Phase | Reason in this app |
| --- | --- | --- | --- |
| Video import: mp4, avi, wmv, flv, mov, GIF | Simplify | P1 | Accept what the browser can decode (MP4/H.264, WebM, MOV where decodable). Drop AVI, WMV, FLV. Explain failures plainly. |
| Numbered image sequences, optionally zipped | Keep | P2 | Multi-select images and ZIP, both in P2. |
| Camera capture (offered by Tracker Online) | Add | P2 | Record in-app on phones and Chromebooks. |
| Clip settings: start, step size, end, true frame rate, dt | Keep | P1 | True frame rate is essential for slow-motion video. |
| Calibration stick | Keep | P1 | Primary scale method. |
| Calibration points (one or both axes) | Keep | P2 | Useful for purely vertical motion. |
| Offset origin | Keep | P2 | Origin outside the image. |
| Coordinate axes: origin, angle, grid | Keep | P1 | Angle corrects camera tilt and inclined planes. |
| Time-varying scale, origin, tilt; other reference frames | Defer | P3 | For moving cameras. |
| Manual point-mass tracks with position, velocity, acceleration | Keep | P1 | Core. Several tracks per project. |
| Autotracker (template match, sub-pixel) | Simplify | P2 | One template, search area, auto-mark level. \
Tether and evolve rates sit under Advanced. |
| Center-of-mass track | Defer | P2 | Needs multiple tracks and masses. |
| Velocity and acceleration vector overlays | Keep | P1 | Toggle per track. |
| User-drawn vectors and vector sums | Defer | P3 |  |
| Tape measure, protractor | Keep | P2 |  |
| Circle fitter | Defer | P3 |  |
| RGB line profiles and RGB regions | Drop | n/a | Spectra and interference work; not school-core. Revisit after pilot. |
| Kinematic model builder | Simplify | P2 | Type x(t), y(t) with parameter sliders; overlay on video. Links maths and physics. |
| Dynamic, two-body and external models | Defer | P3 | Needs an ODE editor. External models dropped. |
| Data tool: statistics and curve fitting | Keep | P1 | Linear and quadratic in P1; more families in P2. |
| Custom variables and editable text columns | Keep | P2 | Formula columns; notes column. |
| Units and number formats (SI default) | Keep | P1 | Length and mass units settable. |
| Export data to delimited text or clipboard | Keep | P1 | CSV, TSV, plus copy for spreadsheets. |
| Export video with overlays | Defer | P3 | Needs a browser video encoder. |
| Filters: brightness and contrast | Keep | P2 | Helps marking in dim footage. |
| Filters: strobe, ghost trails, perspective, radial distortion | Defer | P3 | Perspective and lens correction are accuracy features. |
| Filter: deinterlace | Drop | n/a | Legacy video. |
| Library browser and online collections | Drop | n/a | Replaced by a local project list and bundled sample clips. |
| Project files: TRK and TRZ | Replace | P1 | Own single-file bundle. Read-only TRZ import is an open question. |
| Annotation drawings | Defer | P3 |  |
| Undo and redo | Keep | P1 | Multi-step. |
| Searchable help, diagnostics | Replace | P1 | Step-by-step hints and a sample project. |
| Page view for HTML notes | Replace | P2 | Plain project notes. |
| Preferences: language, font size | Simplify | P1 | Translation-ready from day one; English first. |
| Portable USB operation | Replace | P1 | Installable web app. |

## 4. Functional requirements

Each requirement is testable and carries a priority (M must, S should, C could) and a release phase (P1 to P3). P1 is the MVP.

### 4.1 Projects and media

| ID | The app shall | Pri | Phase |
| --- | --- | --- | --- |
| FR-PRJ-01 | List projects on a Home screen with name, thumbnail and last-edited time; allow create, rename, duplicate, delete. | M | P1 |
| FR-PRJ-02 | Autosave within 2 seconds of any change and restore the project after a tab close or crash. | M | P1 |
| FR-PRJ-03 | Provide undo and redo of at least 50 steps covering marks, calibration, axes and clip. | M | P1 |
| FR-PRJ-04 | Export a project: either as one self-contained file (video plus analysis) or as analysis only and user needs to share video separately. Import it on another device. | M | P1 |
| FR-PRJ-05 | Share files through the Web Share API where available, otherwise by download. | S | P1 |
| FR-PRJ-06 | Include at least three sample projects (projectile, constant velocity, pendulum) that work offline. | M | P1 |
| FR-PRJ-07 | Let a teacher lock calibration, axes and clip so a student starter project cannot change them. | S | P2 |
| FR-PRJ-08 | Open files by drag and drop, and by operating-system file association where the browser supports it. | S | P2 |
| FR-MED-01 | Import MP4 (H.264) on every target browser, and WebM or MOV when the browser can decode them. | M | P1 |
| FR-MED-02 | On a decode failure, state the cause (codec or container) and the next step; never show a blank frame. | M | P1 |
| FR-MED-03 | Import a JPEG or PNG image sequence, ordered by natural filename sort; ZIP files are accepted too. | S | P2 |
| FR-MED-04 | Read dimensions, duration, frame count and rotation metadata, and display phone video upright. | M | P1 |
| FR-MED-05 | Take each frame's time from its presentation timestamp, so variable-frame-rate video gives a correct time axis. | M | P1 |
| FR-MED-06 | Store media locally, request persistent storage, and handle a full-storage error with a message and an export prompt. | M | P1 |
| FR-MED-07 | Record video in-app with the device camera. | S | P2 |
| FR-MED-08 | Handle 1080p video of at least 60 seconds, including 240 fps slow-motion, on the reference Chromebook (section 6). | S | P1 |

### 4.2 Playback and clip

| ID | The app shall | Pri | Phase |
| --- | --- | --- | --- |
| FR-CLP-01 | Step exactly one frame forward or back by button, scrubber drag or arrow key. | M | P1 |
| FR-CLP-02 | Show frame number and time on a scrubber; play at 0.1x to 1x; jump to clip start and end. | M | P1 |
| FR-CLP-03 | Define a clip by start frame, end frame and step size of 1 or more. | M | P1 |
| FR-CLP-04 | Let the user override the true capture frame rate; the time axis and dt follow it. | M | P1 |
| FR-CLP-05 | Let the user set t = 0 at any step. | S | P1 |
| FR-CLP-06 | Support pinch and wheel zoom up to 8x with pan; zoom persists across steps. | M | P1 |
| FR-CLP-07 | Show the frame whose index matches the frame counter; the test set (section 9) allows zero mismatches. | M | P1 |

### 4.3 Calibration and axes

| ID | The app shall | Pri | Phase |
| --- | --- | --- | --- |
| FR-CAL-01 | Provide a calibration stick with two draggable ends and a typed length and unit (m, cm, mm, in, ft, or a unit the student names); scale is pixels per unit, and results are in that unit (not converted to metres). | M | P1 |
| FR-CAL-02 | Provide axes with a draggable origin and angle (drag or typed); snap to 5 degree steps on request. | M | P1 |
| FR-CAL-03 | Orient +y 90 degrees counterclockwise from +x, as Tracker does. | M | P1 |
| FR-CAL-04 | Offer an optional grid with adjustable opacity. | S | P1 |
| FR-CAL-05 | Store marks in image pixels so changing calibration or axes updates every derived value live. | M | P1 |
| FR-CAL-06 | Remind the user to calibrate in the plane of motion. | S | P1 |
| FR-CAL-07 | Offer calibration points (one or both axes), offset origin, tape measure and protractor. | S | P2 |

### 4.4 Tracking

| ID | The app shall | Pri | Phase |
| --- | --- | --- | --- |
| FR-TRK-01 | Support at least 8 named, coloured tracks per project. | M | P1 |
| FR-TRK-02 | Place a mark at the tapped point on the current step, then advance to the next step (auto-advance can be switched off). | M | P1 |
| FR-TRK-03 | Show a magnifier loupe of at least 4x, offset from the finger, while placing or adjusting a mark on touch. | M | P1 |
| FR-TRK-04 | Let the user drag a mark, or nudge it by 1 pixel with arrow keys. | M | P1 |
| FR-TRK-05 | Store marks as sub-pixel floating-point positions. | M | P1 |
| FR-TRK-06 | Allow skipped steps; do not compute velocity or acceleration across a gap; offer linear interpolation to fill it. | M | P1 |
| FR-TRK-07 | Draw path trail, velocity vector and acceleration vector overlays, switchable per track. | M | P1 |
| FR-TRK-08 | Hold a mass per track, default 1.0 kg; compute momentum and kinetic energy when set. Off by default: a setting turns mass, momentum and energy on. | S | P2 |
| FR-TRK-09 | Provide an autotracker: choose a template, search area and auto-mark level; search this step, next step or all; queue uncertain matches for review. A tap that places the tracker on a round object (a ball) starts it from the object's centre, as its own undo step. | S | P2 |
| FR-TRK-10 | Provide a center-of-mass track from two or more tracks. | C | P2 |

### 4.5 Analysis

| ID | The app shall | Pri | Phase |
| --- | --- | --- | --- |
| FR-ANL-01 | Show a table with selectable columns per track; tapping a row seeks to that step. | M | P1 |
| FR-ANL-02 | Compute t, x, y, speed, velocity components, acceleration components and distance travelled along the path (d) for every marked step, using the estimators below. | M | P1 |
| FR-ANL-03 | Offer velocity and acceleration from 3-point central differences (no smoothing) or a 5-point local quadratic (smoothed). State the active estimator on screen. | S | P1 |
| FR-ANL-04 | Plot any column against any other, with several series, pan and zoom; tapping a point seeks to its step and highlights the matching frame. | M | P1 |
| FR-ANL-05 | Fit linear, quadratic and higher-degree polynomial models (up to degree 4, proposed) to a dragged range of a graph, showing parameters with uncertainties, R squared and a residual plot. One range applies to every track shown on the graph; each track has its own model. | M | P1 |
| FR-ANL-06 | Fit power, exponential, sinusoidal, polynomial (degree up to 5) and user-typed expressions with named parameters. | S | P2 |
| FR-ANL-07 | Define custom columns from typed formulas, parsed by a safe expression parser (no script evaluation). | S | P2 |
| FR-ANL-08 | Overlay a typed kinematic model x(t), y(t), with parameter sliders, on the video and graphs. | S | P2 |
| FR-ANL-09 | Show two graphs at once on tablet and desktop widths. | S | P2 |
| FR-ANL-10 | Use SI units by default; allow length and mass units to change (lengths stay in the calibration stick's unit); allow decimal places or significant figures to be set, and whether very large and small values show as 1.5 × 10⁻⁷ or 1.5e-7 (exports always use 1.5e-7). | S | P1 |

Default estimators, for step i with times t and positions r (the formulas reduce to the usual central differences when steps are evenly spaced):

```latex
\vec v_i \approx \frac{\vec r_{i+1}-\vec r_{i-1}}{t_{i+1}-t_{i-1}},\qquad
\vec a_i \approx \frac{2}{t_{i+1}-t_{i-1}}\left(\frac{\vec r_{i+1}-\vec r_i}{t_{i+1}-t_i}-\frac{\vec r_i-\vec r_{i-1}}{t_i-t_{i-1}}\right)
```

Tracker documents its own estimators: velocity from a 2-step interval and acceleration from a parabolic fit over 4 steps ([Tracker help](https://opensourcephysics.github.io/tracker-website/download/tracker_help.pdf)). Values from the two tools may differ slightly; whether to offer a Tracker-compatible option is an open question (section 10).

### 4.6 Export, settings and help

| ID | The app shall | Pri | Phase |
| --- | --- | --- | --- |
| FR-EXP-01 | Export selected columns and tracks as CSV (UTF-8) with a units row, and let the user choose comma or tab. | M | P1 |
| FR-EXP-02 | Copy a table to the clipboard in a form that pastes cleanly into a spreadsheet. | M | P1 |
| FR-EXP-03 | Export a graph as PNG or SVG with axis labels, units and fit parameters. | S | P1 |
| FR-EXP-04 | Export the current frame with overlays as PNG. | S | P1 |
| FR-EXP-05 | Export a one-page summary (graph, table excerpt, fit) as PDF through the browser print dialog. | C | P3 |
| FR-EXP-06 | Export a video clip with overlays. | C | P3 |
| FR-SET-01 | Keep all UI text in translation files; ship English (Australia) first. | M | P1 |
| FR-SET-02 | Offer text size, light and dark themes, and a high-contrast theme. | S | P1 |
| FR-SET-03 | Show a dismissible six-step guide (clip, calibrate, axes, track, plot, export) with progress. | S | P1 |
| FR-SET-04 | Show an installed and offline-ready indicator, and offer installation where the browser allows it. | M | P1 |
| FR-SET-05 | Apply app updates on the next launch, never mid-session, without losing work. | M | P1 |
| FR-SET-06 | Offer feedback by email (hello@kinemat.app) from the Kinemat menu and About, through the person's own mail app, with the version and browser filled in and a reminder not to send student videos or names. The app sends nothing itself. | S | P1 |

## 5. Data model and file formats

A project is a small JSON document plus one media file. Raw marks are stored in image pixels and never change when calibration changes; every derived quantity is recomputed.

| Entity | Key fields |
| --- | --- |
| Project | id, name, created, modified, exported (optional: time of the last export, for the Export tick), notes, schemaVersion |
| Media | kind (video or images), file, width, height, rotation, frame timestamps in integer microseconds |
| Clip | start frame, end frame, step size, optional true frame rate, t = 0 step |
| Calibration | two pixel points, real length with unit |
| Axes | origin (pixels), angle (degrees), grid on or off |
| Track | id, name, colour, marker shape, mass, marks by frame index, overlay switches, autotrack the centre (rolling or spinning objects), frames the autotracker flagged to check |
| Graph | x column, y column, tracks shown, fit range (shared by every shown track), view window, the length unit the range and window are in, velocity and acceleration estimator, residuals shown |
| Fit | graph, track, family or expression, parameters, uncertainties, R squared (one per track on a graph; the range is the graph's) |
| Custom column | name, formula, unit (P2) |
| Model | x(t) and y(t) expressions with parameters (P2) |

Abridged project JSON:

```json
{
  "schemaVersion": 1,
  "id": "b6f1c2a0",
  "name": "Ball toss",
  "media": { "kind": "video", "file": "media/ball.mp4", "width": 1920, "height": 1080, "rotation": 0, "ptsUs": [0, 33333, 66667] },
  "clip": { "start": 12, "end": 96, "step": 1, "fps": null, "t0Step": 0 },
  "calibration": { "a": [412.5, 880.0], "b": [1210.0, 883.5], "length": { "value": 1.0, "unit": "m" } },
  "axes": { "origin": [400, 900], "angleDeg": 0, "grid": false },
  "tracks": [{ "id": "t1", "name": "ball", "massKg": 1.0, "marks": { "12": [433.2, 611.8], "13": [441.0, 598.4] } }],
  "graphs": [{ "x": "t", "y": "y", "tracks": ["t1"] }],
  "fits": [{ "graph": 0, "family": "quadratic", "range": [0.2, 1.1] }]
}
```

**Data rules**

| ID | Rule |
| --- | --- |
| DM-01 | Marks are stored in image pixels as floating-point numbers; world coordinates are never stored. |
| DM-02 | Frame times come from stored timestamps; a clip frame-rate override scales them and is stored separately, so it can be undone. |
| DM-03 | Every file carries a schemaVersion. The app opens older versions by migration and preserves fields it does not recognise. |
| DM-04 | The project bundle is one ZIP file: project.json, the media file (stored without compression), and a thumbnail. An analysis-only export (FR-PRJ-04) leaves out the media file and records its name, size and duration, so import can ask for the matching video. |
| DM-05 | Tracker's TRZ project is a self-contained bundle holding the video, a thumbnail and HTML notes, while a TRK file holds only a relative path to the video ([Tracker help](https://opensourcephysics.github.io/tracker-website/download/tracker_help.pdf)). This app follows the TRZ approach so a project never loses its video. |

**On-device storage.** Analysis JSON goes in IndexedDB; video and images go in OPFS, which [web.dev recommends](https://web.dev/articles/storage-for-the-web) for file-based content. Site data is best-effort by default, so the app shall request persistent storage. On Safari, script-writable storage has a seven-day cap that does not apply to installed web apps, and an iOS home-screen app gets its own storage container with a quota Safari does not document officially (same source). Consequence for design: installation is strongly encouraged on iPhone and iPad, and "Export project" doubles as the backup path.

## 6. Non-functional requirements

The app must work with the network off, on a low-end Chromebook and a phone, and meet WCAG 2.2 AA. Numeric targets below are proposals to confirm against real devices in the pilot.

**Reference devices (to be named by the product owner).** One low-end Chromebook (proposed: 4 GB RAM, dual-core Celeron-class processor), one mid-range Android phone, one iPhone and one iPad on iOS or iPadOS 26 or later.

**Browser support.** Frame-accurate decoding relies on WebCodecs. Per [Can I use](https://caniuse.com/webcodecs):

| Browser | WebCodecs | Decode path used |
| --- | --- | --- |
| Chrome and Edge, desktop and ChromeOS | 94 and later | WebCodecs |
| Chrome for Android, Samsung Internet | Supported (Samsung 17 and later) | WebCodecs |
| Firefox desktop | 130 and later | WebCodecs |
| Safari on macOS and iOS | Full from 26.0; partial 16.4 to 18.7 | WebCodecs on 26 and later, fallback below |
| Firefox for Android | Not supported | Fallback |

The fallback uses an HTML video element with [requestVideoFrameCallback](https://web.dev/articles/requestvideoframecallback-rvfc) (Chrome 83, Firefox 132, Safari 15.4). That article warns the element does not guarantee frame-accurate seeking and that callbacks are best effort, so fallback mode shows a visible "frame timing approximate" badge.

| ID | Requirement | Phase |
| --- | --- | --- |
| NFR-OFF-01 | After the first successful load, every P1 feature works with the network disabled. Verified by an airplane-mode test on each reference device. | P1 |
| NFR-OFF-02 | The app makes no runtime network request except an update check, and loads nothing from third-party origins. | P1 |
| NFR-OFF-03 | First load shows progress and a clear "ready for offline use" message. | P1 |
| NFR-OFF-04 | App shell of 5 MB or less compressed, excluding sample clips (proposed). | P1 |
| NFR-PERF-01 | Stepping one frame at 1080p30 completes in 100 ms or less at the 95th percentile on the reference Chromebook (proposed). | P1 |
| NFR-PERF-02 | A placed mark appears within 50 ms of the tap (proposed). | P1 |
| NFR-PERF-03 | Peak memory stays under 400 MB while stepping a 60-second 1080p clip (proposed). Decode a sliding window of frames, never the whole video. | P1 |
| NFR-PERF-04 | Cold start to usable Home screen in 3 s or less after installation (proposed). | P1 |
| NFR-PERF-05 | Waits are reasonable for each interaction on the reference phone and Chromebook (proposed): a saved project shows its first video frame in 5 s or less; a newly loaded video shows progress within 1 s; a curve fit updates the graph in 1 s or less. | P1 |
| NFR-CMP-01 | Mobile-first and responsive: designed at 360 px first, then scaling to 2560 px wide, portrait and landscape, with touch, pen, mouse and keyboard. | P1 |
| NFR-CMP-02 | Work inside managed Chromebooks: no pop-ups, standard file pickers, no required extensions. | P1 |
| NFR-CMP-03 | Layouts are authored mobile-first: base styles target a 360 px portrait phone, and wider layouts add space and panels, not features. Every P1 feature works on a phone. | P1 |
| NFR-CMP-04 | No horizontal page scroll from 320 px wide. Primary touch targets are at least 44 px. No feature depends on hover, right-click or a physical keyboard. | P1 |
| NFR-CMP-05 | Rotating the device or resizing the window keeps the video position, selection and unsaved marks. Browser page zoom, pull-to-refresh and back-swipe never interfere with placing a mark. | P1 |
| NFR-A11Y-01 | Meet WCAG 2.2 AA. | P1 |
| NFR-A11Y-02 | Touch targets of at least 44 by 44 CSS pixels as a design target (the WCAG 2.2 AA minimum is smaller). | P1 |
| NFR-A11Y-03 | Every action, including placing a mark, works by keyboard alone. | P1 |
| NFR-A11Y-04 | Never use colour alone: tracks differ by colour and marker shape, with a colour-blind-safe palette. | P1 |
| NFR-A11Y-05 | Provide the table as a text alternative to each graph; label all controls for screen readers; honour reduced-motion settings. | P1 |
| NFR-SEC-01 | No accounts, no analytics by default, strict content security policy. Video never leaves the device. | P1 |
| NFR-SEC-02 | Parse user formulas with a safe expression parser; never evaluate user text as script. | P2 |
| NFR-SEC-03 | Validate imported project files against the schema, limit their size, and reject unsafe archive paths. | P1 |
| NFR-REL-01 | No loss of work on tab close, crash, update or full storage; every error offers a way to export what exists. | P1 |
| NFR-LIC-01 | Tracker is [GPL-3.0 licensed](https://www.linuxlinks.com/Tracker-2/). Reusing its code makes this app GPL-3.0; otherwise implement clean-room. Q1 chose clean-room, so do not copy code from GPL or AGPL projects such as Tracker, TrackLab or jsTrack. The app is free to use with no fees, keys or accounts, and its source is public under an OSI-approved open-source licence (licence to be chosen). | P1 |

## 7. UI and UX requirements (design handoff)

One workspace screen with six visible steps carries the whole job; the same content reflows across three layouts, designed mobile-first, rather than three separate apps. This section is written to be pasted into Claude Design with sections 4 and 6.

**Design brief.** Calm, utilitarian, school-friendly. The video is the hero; controls stay out of the way of the footage. A person aged 15 should know what to do next without reading help.

**Guided workflow (the stepper, always visible)**

1. **Clip.** Pick start and end frames, set the true frame rate if needed.
2. **Scale.** Drag the calibration stick onto a known length and type it.
3. **Axes.** Place the origin and set the angle.
4. **Track.** Tap the object on each step; the video advances itself.
5. **Analyse.** Read the graph and table, drag a range, fit a curve.
6. **Export.** Share CSV, graph image or the whole project.

**Layouts**

| Layout | Width | Arrangement |
| --- | --- | --- |
| Compact (phones) | under 600 px | Stepper chips on top; video with scrubber and frame buttons below; a bottom sheet with tabs Track, Table, Graph. In landscape: video left, sheet right. |
| Medium (tablets, small Chromebooks) | 600 to 1023 px | Video on the left (about 60%); graph above table on the right; both panels collapsible. |
| Expanded (Chromebooks, laptops) | 1024 px and up | Left step rail, centre video, right graph and table; optional second graph (P2). |

**Screen inventory**

| ID | Screen | Key content | States to design |
| --- | --- | --- | --- |
| S1 | Home | Project grid, New project, sample projects, offline-ready badge, storage meter, install prompt | Empty, many projects, offline, storage nearly full, iOS "add to Home Screen" hint |
| S2 | New project | Optional project name, choose video (held until Create project, its name shown in the name box), choose images, record (P2), sample clips | Decoding, unsupported codec with advice, fallback timing badge |
| S3 | Workspace | Stepper, video canvas with overlays, scrubber, undo and redo, track list, bottom sheet or side panels | Each of the six steps; no marks yet; marks with gaps; locked starter project (P2) |
| S4 | Autotrack setup (P2) | Template and search-area handles, auto-mark level, Search buttons, review queue | Searching, uncertain match, lost object |
| S5 | Fit panel | Family picker, range handles, parameters with uncertainties, R squared, residual plot | No fit, fit failed, several fits |
| S6 | Export sheet | CSV, copy table, graph PNG or SVG, frame PNG, project file | Success toast, share unavailable |
| S7 | Settings | Language, theme, text size, units and decimals, number notation, video decoder, hints, autotracker on or off, storage use, app version, update status | Update ready |

**Interaction specifications**

| ID | Interaction | Behaviour |
| --- | --- | --- |
| UX-01 | Place a mark (touch) | Touch down shows a loupe of at least 4x above the finger (below it near the top edge); drag to adjust; lift to place. Then advance one step. |
| UX-02 | Pan and zoom | Two fingers pan and pinch in Track mode; a Hand toggle enables one-finger pan. Mouse wheel zooms; Space-drag pans. |
| UX-03 | Stepping | Large previous and next frame buttons (at least 56 px) repeat when held; the scrubber snaps to frames. |
| UX-04 | Graph and video link | Scrubbing moves a cursor on the graph; tapping a graph point seeks the video; selected points highlight on both. |
| UX-05 | Range selection | Drag on the graph to choose the fit range; handles are touch-sized. |
| UX-06 | Undo | Undo and redo always visible in the top bar; a toast confirms deletions with an Undo action. |
| UX-07 | Keyboard | Left and right arrows step; Space plays; Z undoes; arrow keys move the mark cursor 1 px; Enter places a mark. |
| UX-08 | Guidance | Each step shows a one-sentence prompt and a done state; a step can be revisited at any time. |
| UX-09 | Phone first | Design and review the compact layout first, in portrait on a 360 px phone. Frequent controls sit in the lower half of the screen, within thumb reach. Wider layouts reuse the same components. |
| UX-10 | Menu everywhere | The Kinemat menu (Settings, About, Help, feedback, updates) opens from a hamburger in the top bar of every screen: at the left of Home, in the centre of the bar elsewhere. |
| UX-11 | Drop a file | On a computer, a video or project file dropped on the New project screen opens as if chosen. |

**Component list.** Stepper; video canvas with overlays; loupe; scrubber with frame buttons; calibration stick handles; axes handle; track list item; bottom sheet; virtualised data table; graph with axis chips; fit card; toast with action; empty state; storage meter; offline badge; update banner.

**Visual direction.**

- System font stack (no web fonts to download), tabular figures for all numbers.
- Neutral dark surround for the video in every theme, so footage colours are not tinted.
- Track colours that are colour-blind-safe, each paired by default with a distinct marker shape; the user can change a track's colour and shape (for example to match the object).
- Icons as inline SVG; nothing loaded from a CDN.
- Light, dark and high-contrast themes; text size adjustable.

**Step prompts (draft microcopy)**

| Step | Prompt |
| --- | --- |
| Clip | Choose the frames to analyse. Slow-motion video? Set the real frames per second. |
| Scale | Drag the stick's ends onto something you know the length of, then type its length. |
| Axes | Drag the origin to where you want zero. Turn the axis to match the motion. |
| Track | Tap the object on each frame. We move to the next frame for you. |
| Analyse | Drag across the graph to choose a range, then fit a curve. |
| Export | Save your data, graph or whole project. |

## 8. Technical constraints and recommended architecture

Build a static, installable web app that decodes video with WebCodecs in a worker and keeps every byte on the device. These are recommendations for the development team, not mandates.

&#91;embedded content: architecture · 1 UI thread, 2 workers, 2 stores\]

Decoding and analysis run in workers so the interface stays responsive; the network is touched only on first load and for update checks.

| Concern | Recommendation | Why |
| --- | --- | --- |
| App type | Installable PWA on static hosting; service worker precaches the shell and sample clips | Offline after first visit, the same rule [Tracker Online](https://opensourcephysics.github.io/tracker-online/) uses; it also lists install on computers, phones and tablets, and Share then Add to Home Screen on iPhone and iPad |
| Build | TypeScript, Vite, Svelte (Preact as the fallback), plain mobile-first CSS with container queries, vite-plugin-pwa (Workbox) for the service worker | Keeps the shell small (NFR-OFF-04) |
| Video decode | Demux MP4 and WebM in a worker (mp4box.js; evaluate Mediabunny), decode with WebCodecs, keep a sliding cache of frames | Frame-accurate timestamps; see browser matrix in section 6 |
| Fallback decode | HTML video element with requestVideoFrameCallback; identify frames by `mediaTime` | Firefox for Android and Safari before 26. The [web.dev article](https://web.dev/articles/requestvideoframecallback-rvfc) recommends `mediaTime` for reproducible frame identity |
| Rendering | Canvas 2D for video and overlays | Simple and fast on weak GPUs |
| Autotracker (P2) | Template matching by sum of squared differences with sub-pixel peak refinement, in typed-array JavaScript or WebAssembly, single-threaded in a worker. Avoid WASM threads: they need cross-origin isolation headers (COOP/COEP), which complicate hosting. This is provisional and should be researched further. | Tracker's autotracker uses sum of squared RGB differences with sub-pixel interpolation ([help](https://opensourcephysics.github.io/tracker-website/download/tracker_help.pdf)); avoids shipping a large vision library |
| Graphs | Canvas plotting with decimation (uPlot is a candidate); SVG export | A 60-second 240 fps clip has 14,400 frames |
| Fitting | Closed-form least squares for polynomials; Levenberg-Marquardt for nonlinear models; parameter uncertainties from the scaled covariance matrix. Written in TypeScript and unit-tested against known motion such as free fall and uniform velocity | Standard, small, testable |
| Expressions | Small custom parser or a maths library; never `eval` | NFR-SEC-02 |
| Storage | IndexedDB (via idb) for analysis; OPFS for media; request persistent storage | See section 5 |
| File I/O | File input and drag and drop everywhere; Chromium save dialog where available; Web Share with files; download link as last resort | The File System Access API needs a user gesture and does not keep permission across sessions ([web.dev](https://web.dev/articles/storage-for-the-web)) |
| Project bundle | ZIP reader and writer (fflate), media stored uncompressed | DM-04 |
| Telemetry | None | NFR-SEC-01 |
| Testing | Vitest for the maths; Playwright for Chromium, Firefox and WebKit at phone, tablet and desktop sizes; manual passes on the reference Chromebook and iPhone | Emulation does not reproduce codec, storage or touch quirks; see section 9 acceptance tests |
| Hosting | Static hosting (for example Cloudflare Pages or GitHub Pages), no backend, on a plain stable domain | School filters can block unusual domains; no server means nothing to secure or pay for |

**Known technical risks**

1. **Codec coverage.** iPhone video is often HEVC (H.265), which some Chromebooks and browsers may not decode. To verify on the reference devices. Mitigation: test support with `VideoDecoder.isConfigSupported()` on import, advise the camera's most-compatible setting, and decide whether to ship an optional in-app converter (large download, P3).
2. **Safari frame order.** A [WebKit bug report](https://bugs.webkit.org/show_bug.cgi?id=287516) describes WebCodecs frames arriving out of order for video with B-frames in Safari. It was resolved as fixed in WebKit trunk on 2026-01-12, but the report does not name the Safari release that carries the fix; include a frame-order test in the Safari test plan and keep the fallback path.
3. **Frame-accuracy in fallback mode.** Seeking is not guaranteed frame-accurate, hence the visible timing badge.
4. **iPhone storage.** Quota and eviction rules differ from desktop browsers (section 5); drive installation and export prompts from `navigator.storage.estimate()`.
5. **Memory on 4 GB Chromebooks.** Release decoded frames promptly and cap the cache by bytes, not by frame count.

## 9. Release phasing and acceptance criteria

P1 delivers the full manual workflow from video to fitted graph, working offline. P2 adds assisted tracking and modelling. P3 holds specialist and polish features. Each phase ends at a gate: the previous phase's acceptance tests pass on the reference devices and a classroom pilot reports back.

| Phase | Contents | Gate |
| --- | --- | --- |
| P1 (MVP) | Import, clip, scale, axes, manual tracking with loupe, table, graph, linear and quadratic fit, CSV and clipboard, project bundle, offline install, samples, accessibility baseline | G1: all P1 tests below pass; one-class pilot |
| P2 | Autotracker, calibration points, offset origin, tape measure, protractor, kinematic model overlay, more fit families, custom columns, camera capture, mass with momentum and energy, center of mass, locked starter projects, brightness and contrast, ZIP image sequences, two graphs | G2: first-graph time of 10 minutes or less in pilot |
| P3 | Time-varying calibration and reference frames, perspective and lens correction, strobe and ghost trails, dynamic models, annotations, video export, TRZ import, PDF summary, circle fitter, optional video converter | G3: driven by pilot demand |

**Acceptance tests for P1.** Numeric thresholds are proposals to confirm.

| ID | Test | Pass condition |
| --- | --- | --- |
| AT-01 | Install, load once online, switch to airplane mode, run the whole workflow on a sample project | Completes; CSV and project export succeed |
| AT-02 | Step through test videos with a burned-in frame counter: 1080p30 constant rate, 1080p 240 fps, variable frame rate | WebCodecs path: shown frame equals counter on every frame. Fallback path: mismatch rate reported and badge shown |
| AT-03 | Synthetic clip of uniform acceleration with known positions; place exact marks by script | Quadratic fit recovers the true acceleration to 0.1% |
| AT-04 | Change the calibration length by a factor k | Positions, velocities and accelerations all scale by k; stored marks unchanged |
| AT-05 | Export a project as a full bundle and as analysis only; import each on a second device (reattaching the video for analysis only) | Every derived column matches the original |
| AT-06 | Make 50 edits, undo all, redo all | State matches at both ends |
| AT-07 | Close the tab right after placing a mark | Mark present on reopen |
| AT-08 | Fill storage to quota | Friendly message, export offered, no data lost |
| AT-09 | Complete the workflow using keyboard only; run an automated accessibility scan | No blocking steps; no serious or critical scan findings |
| AT-10 | Five students, unaided, on phones | Each reaches a first graph in 10 minutes or less |
| AT-11 | Import an unsupported file | Message names the cause and a next step |
| AT-12 | Measure NFR-PERF-01 to 04 on the reference Chromebook | All targets met |
| AT-13 | Play a B-frame test clip on Safari | Frames in correct order, or fallback engaged automatically |

## 10. Assumptions, open questions and risks

**Assumptions.** Motion is planar and filmed by one fixed camera; students have a phone video or use a sample; schools allow installed web apps on managed Chromebooks; Australian English and SI units are the defaults.

| # | Open question | Why it matters | Response |
| --- | --- | --- | --- |
| Q1 | Reuse Tracker code or build clean-room? Which name and branding? | Tracker is GPL-3.0, so reuse makes this app GPL-3.0; the name "Tracker" belongs to the Open Source Physics project. | Clean-room build, own name, credit Open Source Physics |
| Q2 | Import Tracker TRZ projects? Offer Tracker-compatible velocity and acceleration? | Eases migration of existing teaching material; results can differ slightly (section 4.5). | TRZ read-only import in P3; own documented estimators |
| Q3 | Who hosts and maintains the app, and how is it installed on managed Chromebooks? | Decides update flow, privacy statement and support load. | Static hosting; ask school IT about installing web apps by policy |
| Q4 | Which Chromebook models do target schools actually use? | Sets the reference device and every performance target in section 6. | Use the oldest model in common use |
| Q5 | Which curricula should samples and fit families serve (for example VCE Physics, Mathematical Methods, Specialist Mathematics)? | Drives the P1 fit families and sample set. | Linear and quadratic and polynomial in P1; sinusoidal and exponential and logarithmic in P2 |
| Q6 | Ship an optional in-app video converter for HEVC and other unsupported files? | Large download, but removes the commonest import failure. | Probably not. Users can convert using other tools before tracking their video. Decide after the codec test on reference devices |
| Q7 | Do school policies limit recording or storing student video on personal devices? | May change camera capture (P2) and storage warnings. | On-device only; clear in-app wording |
| Q8 | How do students hand work in (for example Google Classroom, email, USB)? | Decides export options and whether a PDF summary moves into P1. | File export only in v1; no platform integration |
| Q9 | Which languages after English? | Translation effort and font coverage. | Defer until pilot |

**Product risks.** Scope creep towards Tracker's full feature set (mitigate with the phase gates in section 9). Touch precision on small screens (mitigate with the loupe and keyboard nudge). Over-trust in numbers (mitigate by always showing units, fit uncertainty and the active estimator).

## Sources

Pages opened on 2026-11-27.

- [Tracker feature list](https://opensourcephysics.github.io/tracker-website/)
- [Tracker Online](https://opensourcephysics.github.io/tracker-online/)
- [Tracker 6 Help (PDF)](https://opensourcephysics.github.io/tracker-website/download/tracker_help.pdf): first 100,000 of about 169,000 characters read
- [LinuxLinks: Tracker](https://www.linuxlinks.com/Tracker-2/): licence and developer
- [Can I use: WebCodecs](https://caniuse.com/webcodecs)
- [web.dev: Storage for the web](https://web.dev/articles/storage-for-the-web)
- [web.dev: requestVideoFrameCallback](https://web.dev/articles/requestvideoframecallback-rvfc)
- [WebKit bug 287516](https://bugs.webkit.org/show_bug.cgi?id=287516)
