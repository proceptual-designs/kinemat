# Real-device test checklist

Browser emulation cannot reproduce codecs, storage, touch or sharing. These checks need real hardware.
Reference devices (SRS section 9): a low-end school Chromebook, an iPhone, an iPad and an Android phone.

Use the app over HTTPS at **https://main.kinemat.pages.dev** (the latest `main`; `kinemat.pages.dev` is the released version). Each address is a separate site to the browser, with its own install, offline cache and projects, so stick to one address while testing. Offline use,
video storage (OPFS) and exact frame decoding (WebCodecs) all need a secure context, so opening
`npm run preview -- --host` from a phone by the computer's network address (http://192.168...) will not work;
only `localhost` on the computer itself counts as secure. Add `?diag=1` to the address to show the performance
readout in the bottom-left corner.

Use a real class video for most checks: a phone video of a thrown ball, 5 to 20 seconds, filmed at the
phone's normal settings. Also try one 1080p 60-second clip (NFR-PERF-03) and, on iPhone, a slow-motion clip.

## 1. Install and offline (AT-01, NFR-OFF, FR-SET-04)

1. Open the app online. Wait for the "Ready offline" badge on Home.
2. Install it (Add to Home Screen on iPhone and iPad; Install on Chromebook and Android).
3. Turn on airplane mode. Close the app completely and open it again.
4. Run the whole workflow on a new video: Clip, Scale, Axes, Track, Analyse (quadratic fit), Export (CSV and
   Whole project).

Expected: everything works; no "offline" errors; the CSV opens in a spreadsheet with the units row.

## 2. Performance (AT-12, NFR-PERF-01 to -05), with `?diag=1`

| Readout line | Target | How to measure |
|---|---|---|
| start | 3000 ms or less | Close the installed app, open it again, read "start" on Home |
| first frame | 5000 ms or less | Open a saved project; read "first frame" |
| step p95 | 100 ms or less | On a 1080p30 video, hold the Next frame button for 5 s, then tap through 30 single steps; read p95 |
| mark p95 | 50 ms or less | In Track, tap to place 20 marks; read p95 |
| JS heap | (Chromebook and Android only) | Note the value while stepping a 60-second 1080p clip; the decoded-frame cache adds up to 192 MB of GPU or image memory on top |

Please note the device model, browser version and each number.

## 3. Touch (UX-01, UX-02, FR-TRK-03, NFR-CMP-05)

- Track: touch and hold on the object. The 4x loupe appears beside or above the finger, never under it.
  Slide, lift: the mark lands at the crosshair, and the video moves on one step.
- Pinch to zoom on the video in every step; two-finger pan; the Hand button for one-finger pan. A pinch
  never leaves a stray mark. The zoom stays when changing steps.
- Drag a stick end and the axes handles: the loupe shows; the page does not scroll or zoom.
- Rotate the device mid-task: the frame, selection and marks are kept.
- Pull-to-refresh and back-swipe do not fire while marking.
- On a short phone (or with Larger text), Track with the autotracker on scrolls: swipe below the video to
  reach the Tracker size slider and back. The video stays the same size and place on every step.

## 4. Video formats (FR-MED, AT-11, AT-13)

- iPhone: a normal video (HEVC on most iPhones). Expected: opens with exact times, or a clear message
  naming HEVC and how to fix it (Settings, Camera, Formats, Most Compatible).
- iPhone slow motion (240 fps): Clip shows the recorded rate; set the real frame rate to 240.
- AT-13: on Safari (iPhone or iPad), open an H.264 video with B-frames (most cameras and editors make them;
  an iPhone video in "Most Compatible" usually has them). Step slowly through 20 frames of a ball in motion.
  Expected: the ball moves smoothly forward, never jumping back and forth. If the decoder gets the order
  wrong, Kinemat should open the video with the "Frame timing approximate" badge instead.
- Stale frames (seen on a Pixel 6 with the hardware decoder, now avoided by the software one): autotrack
  the Colliding carts sample. Expected: every mark sits on its cart; none stays put for several frames
  while the cart moves. Repeat with a phone video in HEVC, which usually still uses the hardware decoder.
- A WebM or screen recording: opens with the "Frame timing approximate" badge.
- A non-video file: a plain message with a next step.

## 5. Storage (NFR-REL-01, AT-07, AT-08)

- Mark a few frames and immediately close the tab (or swipe the app away). Reopen: the marks are there.
- Safari: create a project, close Safari fully, reopen: the video still opens (OPFS writes work).
- If a device can be filled up: fill storage, then try to add a video. Expected: the storage-full message with
  Export and Empty the bin, and no lost work.

## 6. Share and files (FR-PRJ-04, -05, AT-05)

- Phone or tablet: Export, Whole project. The share sheet opens (for a long video there may be one extra
  "Share" tap). Send it to another device, open it there with "Open a project file": same marks, same fit.
- Analysis only: open on a second device; it asks for the video; choose the same file: it opens.
- Chromebook (managed): files go to Downloads; Copy table pastes into Sheets one value per cell.

## 7. Accessibility (AT-09, NFR-A11Y)

- Chromebook keyboard only: the whole workflow (the automated test does this in Chromium; please confirm on
  the real device, including the file picker).
- Screen reader (ChromeVox on Chromebook, VoiceOver on iPhone): the stepper, frame buttons, stick ends, mark
  cursor, graph and table are announced with sensible names; the graph's points can be stepped.
- Turn on dark mode, then Increase contrast (iPhone) or High contrast (Chromebook): the app follows; all
  text is readable.
- Reduce motion on: no animations.
- Text size at 200 % (browser zoom): no horizontal scrolling; the Analyse results are still reachable.

## 8. Classroom (AT-10)

Five students, unaided, on phones, with a thrown-ball video: each should reach a first graph within 10
minutes. Note where anyone gets stuck.

Report anything odd with the device, browser version, what you did and (if possible) a screenshot.

## Results so far

### Pixel 6, Android 17, Chrome 158, installed beta app 0.3.0 (2026-12-01)

Driven over USB (adb touches, which are real Android touch events; the page read with Chrome DevTools),
on the samples, whose truth files give the true positions.

| Check | Result |
|---|---|
| Decoding (section 4) | Exact frame times on every sample (WebCodecs, software decoder) |
| Stale frames (section 4) | Colliding carts autotracked: cart 1, 140 marks, mean error 0.29 px; cart 2, 147 marks, mean 0.35 px; none stuck while a cart moved. Only the last mark of each run, where the cart leaves the view, was over 3 px |
| Stick ends, axes (section 3) | A stick end follows the finger exactly (40 px moved gives 40.0 px). Scale 299.9 px per m against 300. Origin within 0.3 px; the turn handle stays where it is dropped (0, 11.1 and 0 degrees as expected). The page never scrolled |
| Tracker box corner (FR-TRK-09) | Near the bottom-right corner the handle sits fully on the video and resizes the box by touch; low in the frame it moves to a top corner |
| Loupe and marking (section 3) | Touch and hold: the 4x loupe shows beside the finger, never under it; marks land within 0.4 px of the truth and the video moves on one frame |
| Pull to refresh, Hand, rotation (section 3) | A swipe down on the video does not refresh; one-finger pan with Hand moves the zoomed view and leaves no mark; landscape and back keeps the frame and the marks (landscape works but the controls sit below the fold) |
| Offline (section 1, AT-01) | Airplane mode and Wi-Fi off: the app reloads, a project and a sample open with exact frame times, changes save, Export opens |
| Performance (section 2) | start 423 to 1455 ms; first frame 155 to 314 ms; step p95 19 ms (59 held steps and 30 single steps); mark p95 29 ms (20 marks). On the 960 x 540 samples, not yet a 1080p phone video |

Not checked on this phone: pinch (adb has one finger), a real HEVC or 1080p phone video, the share
sheet, TalkBack, and a cold start of the installed app from closed.

### Pixel 6, Chrome 159, installed beta app, commit 213a32b (2026-12-23)

The autotracker and feedback changes released in 0.4.0. Driven over USB as above (adb touches, the page read with
Chrome DevTools), on the samples, against their truth files.

| Check | Result |
|---|---|
| Tap a ball off its centre (FR-TRK-09) | Tapped 5 px off: the tracker moved to within 0.7 px of the centre; Undo took it back to the tapped spot |
| Tap the background after the ball, then Undo (FR-TRK-09) | The mark and the tracker size both went back to the ball's |
| Thrown ball, All, out of the view (FR-TRK-06) | Frames 0 to 89 marked in about 5 s, mean error 0.64 px, then stopped; no jump to anything else. Only the last mark, with the ball partly out of view, was over 3 px (8 px), and it was listed to check |
| Colliding carts, All for each (FR-TRK-06) | Cart 1, 139 marks, mean 0.37 px; cart 2, 147 marks, mean 0.29 px. Only cart 2's last mark was over 3 px (4 px), and it was listed to check |
| Tap the ball during All (FR-TRK-09) | The run stopped and the tracker centred within 0.1 px |
| Send feedback (FR-SET-06) | Android offered the mail apps; the link holds the address, version and starter message. Cancelled there: the draft was not seen in a mail app |

Not checked: filmed clips, look-alikes near the edge, and pinch.

### ZTE P501, Android 11 Go, Chrome 131, 0.3.1 and the fixes after it (2026-12-02)

A low-end phone: Unisoc SC9832E, 1 GB (Chrome reports 1), 480 x 960 screen (320 x 544 CSS px in Chrome).
Its Chrome cannot update without a Google account, and has **no software H.264 decoder**, so every video
uses the hardware one. Driven over wireless adb (real touches) with Chrome DevTools, on the samples and on a
generated 1080p30 H.264 High clip with B-frames (15 s; a 60 s one too).

| Check | 0.3.1 | After the 2026-12-02 fixes |
|---|---|---|
| Stale frames (section 4) | About one frame in ten showed an earlier picture with the right frame number (Colliding carts 41 to 47, 90 to 95, ...); autotracked marks froze there (cart 2 up to 32 px off) | None while stepping 0 to 150; autotrack cart 1, 139 marks, constant 1.4 px (the first tap's offset); cart 2, 147 marks, mean 0.08 px; only the last mark of each run, as the cart leaves the view, over 3 px |
| start | 6.1 s on the first visit (download); 0.47 to 0.96 s after | not re-measured |
| first frame | sample 0.8 s; 1080p 15 s clip 9.5 s from choosing the file (1.8 s by the readout) | 1080p 9.2 s (2.0 s) |
| step p95, samples | single 43 ms; held 183 ms | single 39 ms; held 82 ms |
| step p95, 1080p | single 50 ms; an 8 s hold made 18 steps, one of 11.6 s | single 37 ms; an 8 s hold makes 38 steps, p95 0.9 s, none over 1.1 s |
| mark p95 | 67 ms (20 taps; every mark landed and moved on one frame) | not re-measured |
| Memory while holding at 1080p | free memory down to 126 MB | about 250 MB (cache 96 MB at 1 GB) |
| Autotrack speed | about 5 frames a second (Colliding carts, 24 and 29 s) | the same |

Also seen: a 60 s 1080p clip (90 MB) loaded through the page's memory stalled at about 45 % of Reading your
video, with Chrome's "To save memory, Chrome removed some content" (a picked file is not held in memory, so this
is not yet a verdict on a real 60 s clip; the phone's file picker stopped responding before one could be
picked). Chrome asks for media permission the first time, and its picker is titled "Select an image" and lists
no videos until Browse. At 320 px the project name truncates and "All changes saved" wraps. Not checked: offline,
install, Analyse, export, HEVC, and stale frames on the 1080p clip.
