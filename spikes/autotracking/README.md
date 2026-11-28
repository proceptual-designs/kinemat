# Autotracking spike (2026-11-29)

An investigation for FR-TRK-09 (the P2 autotracker). This branch, `spike/autotracking`, is **not merged into
`main`**: it keeps the test harness and the results so the comparison can be re-run. The decision it led to is in
`docs/DECISIONS.md` on `main`.

Question: which way of following an object from one tapped start point gives the most usable marks for school
physics video, and what would each cost the app in dependencies and download size?

## What was tested

Ten methods, all started from the same point on the same frame:

| Method | Kind | Where it runs here |
|---|---|---|
| `ncc` | Template matching, zero-mean normalised cross-correlation, coarse to fine, sub-pixel parabola peak | `trackers.mjs` |
| `ncc-update` | The same, blending the template forward (drifts; dropped) | `trackers.mjs` |
| `colour` | Colour blob: pixels close to the start colour, centroid | `trackers.mjs` |
| `motion` | Background subtraction against a median of 31 frames | `trackers.mjs` |
| `hybrid` | `ncc` with `motion` as a fallback (dropped) | `trackers.mjs` |
| **`v2`** | Fixed colour template (RGB planes) ZNCC, search radius at least 3r, wide re-search when the score drops below 0.75, colour re-centring and a template rebuild below 0.6, a gap rather than a guess | `trackers.mjs` |
| `v2-gray` | `v2` on grey only | `trackers.mjs` |
| `csrt`, `kcf`, `mil` | OpenCV's classical trackers | `cv_run.py` |
| `nanotrack`, `vittrack` | OpenCV's small learned trackers (NanoTrack v2, VitTrack; ONNX) | `cv_run.py` |

CoTracker3 (a large point tracker) was planned as a reference (`cot_run.py`) but not run: it downloads and runs
code from GitHub through `torch.hub`, which the session's permission check refused. Its row below is from its
published size and licence.

`run.mjs` predicts each next position with a quadratic through the last four marks (constant acceleration) and
searches a radius of `min(300, (1.5r + 0.6·speed + 6)(1 + 0.5·lost))`. A track ends after 15 missed frames or
when it leaves the frame.

Clips (`clips.json`, 20 clips, 25 tracks): the five animated samples (exact truth from their JSON files), 11
Morpheus clips (MIT) and 4 Physclips clips (UNSW), from Simon's local `kinemat-videos` collection. The videos are
not in this repository.

Scoring (`eval_all.py`):

- Samples: within 5 px of the exact truth; RMS error of those marks.
- Real clips: there is no hand truth, so the reference on each frame is the position at least four methods agree on
  within max(3 px, r/3), checked by eye on overlays. A mark is on target within max(3 px, r/2) of it.
- Jitter: RMS distance from a local quadratic through 7 consecutive marks.
- g: a quadratic fit to the flight of the dropped and thrown samples.

## Results

| Method | Real clips on target (tracks ≥95%) | Samples on target | RMS vs exact truth | g from drop / throw (true 9.8) |
|---|---|---|---|---|
| **v2** | **98%** (9/10) | 99% | 0.42 px | 9.807 / 9.807 |
| v2-gray | 89% (8/10) | 99% | **0.29 px** | 9.801 / 9.810 |
| ncc | 81% (7/10) | 88% | 0.29 px | 9.799 / lost at launch |
| colour | 86% (7/10) | 50% | 0.74 px | 9.808 / 9.803 |
| motion | 48% (2/10) | 55% | 2.4 px | 9.813 / lost |
| csrt | 96% (8/10) | 100% | 1.02 px | 9.745 / 9.797 |
| kcf | 54% (4/10) | 73% | 1.02 px | lost / lost |
| mil | 88% (5/10) | 73% | 2.63 px | 9.755 / 9.811 |
| **nanotrack** | **99%** (9/10) | 98% | 1.36 px | 9.937 / 9.815 |
| **vittrack** | 97% (8/10) | 99% | 1.53 px | 9.826 / 9.811 |

Real-clip averages are over 10 Morpheus tracks. Left out: the equal-mass collision (identical balls, identity after
impact is ambiguous), the double pendulum and Physclips (too few frames with a consensus to score).

Median jitter on real clips (px): colour 0.23, v2-gray 0.36, ncc 0.38, csrt 0.43, v2 0.46, vittrack 0.62,
nanotrack 0.95, motion 0.95. The learned trackers report a box centre, so their marks are 3 to 5 times noisier;
that is why NanoTrack's g is 1.4% high on a clean drop.

### Size, dependencies, speed

| Option | Dependencies | Extra download (gzip) | Licence | ms per frame per object (one thread, desktop) |
|---|---|---|---|---|
| v2 | none | a few kB | MIT (ours) | 8 to 40 (prototype: whole-frame conversion every frame) |
| CSRT / KCF | opencv.js, custom build (the prebuilt one has only MIL and matchTemplate) | about 3.8 MB | Apache-2.0 | CSRT 38 to 70, KCF 7 to 20 |
| NanoTrack v2 | onnxruntime-web, 2 models | about 5.1 MB | no licence in its repository: not redistributable | 6 to 9 native |
| VitTrack | onnxruntime-web, 1 model | about 4.5 MB | Apache-2.0 | 6 to 8 native |
| CoTracker3 | PyTorch or a hard conversion | about 100 MB | CC-BY-NC 4.0: not shippable | not run |

onnxruntime-web 1.31 ships only its threaded WASM build (14.8 MB, 3.8 MB gzip); running it single-threaded without
COOP/COEP (hard rule 5) would need checking, and it needs `'wasm-unsafe-eval'` in the CSP. Either ONNX option is
about the whole 5 MB shell budget (NFR-OFF-04), so it could only be an optional download. Browser WASM would
probably be 2 to 4 times slower than the native times above (not measured).

### Where everything struggles

- Objects that rest and then leap (bounce, launch): `ncc` and KCF lose them; v2's wide re-search fixes it.
- Identical objects colliding: identity after contact is ambiguous for every method.
- Fast, spinning, blurred parts (the double pendulum's tip): nothing is reliable.
- Physclips (572 x 434, 25 fps, 5 to 10 px blurred balls, interlaced, repeated frames in the half-speed clips):
  nothing tracks reliably.
- Background subtraction leaves ghosts where an object started at rest.
- Point trackers follow a surface point, not the centre, so they give the wrong path for rolling objects.

## Conclusion

Build v2 in TypeScript in a worker: no dependency, a few kB, sub-pixel marks, nearly the learned trackers'
robustness. Show uncertain marks for review and leave gaps rather than guesses. Keep VitTrack (Apache-2.0) in
reserve as an optional download if real classroom videos defeat v2.

Caveats: the real-clip reference is a consensus of the methods tested, not hand marks; only 10 real tracks were
scorable; nothing was measured in a browser or on a phone.

## Re-running

Needs Node 22+, ffmpeg and ffprobe on the path, Python 3 with NumPy, and for `cv_run.py` `opencv-contrib-python`
(4.10 or later) with the ONNX models in `../models/` (NanoTrack v2 backbone and head from the OpenCV tracker
model zoo, `object_tracking_vittrack_2023sep.onnx` from OpenCV Zoo). Edit the `file` paths in `clips.json`.

```
node run.mjs                     # ncc, ncc-update, colour, motion, hybrid into results/
ONLY=v2,v2-gray node run.mjs     # into results_v2,v2-gray/
python cv_run.py                 # OpenCV trackers into results_cv/
python eval_all.py               # consensus/, summary.json and the tables
python eval_samples.py results   # per-sample errors against truth
python overlay.py; python grid.py; python strip.py   # contact sheets for checking by eye
```
