# Sample videos and datasets

## Built-in samples

Five animated samples come with Kinemat (*New project*, *Or start from a sample*). They are generated from exact
physics, so the right answers are known. Each opens as your own copy with nothing set: students set the scale from the
1 m ruler and choose the axes, as they would with their own video. They work offline.

| Sample | What happens | What to find |
|---|---|---|
| Thrown ball | Rests 0.5 s, then is thrown at 5 m/s, 55° above horizontal; bounces once and leaves the frame | g ≈ 9.8 m/s² from a quadratic fit of y against t; constant vx ≈ 2.87 m/s; the coefficient of restitution from the vertical speeds before and after the bounce (0.75) |
| Trolley | Rests 0.5 s, then runs at a steady 0.6 m/s out of the frame | the slope of x against t; a ≈ 0 |
| Dropped ball | Dropped from 1.3 m, bounces with coefficient of restitution 0.75 | g from the fall; the ratio of successive bounce heights (0.75² ≈ 0.56) |
| Pendulum | A 4 cm ball on a light string, L = 0.60 m (pivot to centre of the ball), released from 25° | the period (1.575 s); compare with 2π√(L/g) = 1.555 s and explain the difference (amplitude and the ball's size) |
| Colliding carts | A 0.50 kg cart at 0.8 m/s hits a 1.00 kg cart at rest; perfectly elastic; both then leave the frame | two tracks; momentum before and after (0.40 kg m/s); kinetic energy before and after (0.16 J) |

The samples are 960 × 540 pixels, the same 16:9 shape as landscape phone video. Each has a truth file next to it
(`public/sample-clips/*.json`) with the exact values used.

Because they are animations, the samples are clean: no blur, noise or lens distortion. Real video is never this tidy.
That is a good discussion point. Compare a sample with your own filmed experiment, or with the collections below.

The samples are dedicated to the public domain (CC0 1.0): use them for anything, no credit needed.

## Free sources of filmed experiments

Kinemat ships only the animated samples. For real experiments, film your own (see
[Filming your own experiments](Filming-your-own-experiments.md)) or use one of these free collections. Each has its own
terms: check them before sharing videos with a class, and keep their credits with the videos.

### kinemat-videos: ready to open in Kinemat

[**kinemat-videos**](https://github.com/proceptual-designs/kinemat-videos) is a companion collection of filmed
experiments already converted to MP4 (H.264), so they open in Kinemat with exact frame times: no unzipping or converting.
Select a clip's name in its list to download it, then in Kinemat tap **New project** and **Choose a video** (on a
computer you can also drop the file on that screen). Each source keeps its own licence and credit in its folder, and more sources will be added over time.

It starts with 32 clips from the Morpheus dataset (below): two of each experiment, from falling and bouncing balls and
a thrown ball to collisions on a 30 cm ruler, pendulums, rolling and sliding on a ramp, and a spring and mass.

### Physclips (UNSW)

[Physclips](https://www.animations.physics.unsw.edu.au/mechanics/) is a set of multimedia mechanics lessons by Joe
Wolfe and George Hatsidimitris at UNSW Sydney, with filmed demonstrations of projectiles, falling objects, collisions,
pendulums and more. Each chapter page offers its film clips as zipped MP4 files: for example the
[projectiles chapter](https://www.animations.physics.unsw.edu.au/mechanics/chapter2_projectiles.html) has a thrown apple,
balls, billiard balls, a hammer and lead weights. Unzip a clip, then open the MP4 in Kinemat.

- The clips are free for educational use. Keep the Physclips credit and link with them, and read the site's terms
  before using them with a class. They are **not** part of Kinemat and are not redistributed with it.
- Many clips were made for the web of the 2000s and may be small or in older formats. If one will not open, convert it
  to MP4 (see below).
- Check whether the clip shows a scale (a ruler, a grid, or an object of known size) before you rely on it for
  measurements.

### Morpheus real-world dataset

The [Morpheus dataset](https://huggingface.co/datasets/physics-from-video/morpheus-real-world) holds 123 filmed physics
experiments (falling, bouncing and thrown balls, pendulums, collisions, rolling and sliding on ramps, a mass on a
spring), recorded by researchers to test whether AI video generators obey Newton's laws. The project page is
[physics-from-video.github.io/morpheus-bench](https://physics-from-video.github.io/morpheus-bench/).

- **Easiest:** use the converted clips in
  [kinemat-videos](https://github.com/proceptual-designs/kinemat-videos/tree/main/sources/morpheus), which also lists
  which clips show a scale.
- **Licence and credit:** MIT, as stated on the dataset card. Credit the authors: Tragoudaras et al., "Evaluating
  Newtonian Mechanics in Video Generative Models with Real Physical Systems", ICML 2026.
- **From the original dataset:** use the `real-world-cropped` folder only. The dataset also contains AI-generated
  videos, there to be compared with the real ones (finding out whether an AI video obeys g = 9.8 m/s² is itself a good
  activity). The originals are an older MPEG-4 format that browsers cannot decode, so convert them first (below).
- **Scale:** only the collision clips show one (a 30 cm ruler). For the others, analyse in pixels and use ratios (a
  pendulum's period, the ratio of bounce heights), or set the scale from an object of known size.

### Tracker's sample videos (Open Source Physics)

The [Tracker website](https://opensourcephysics.github.io/tracker-website/) offers a free
[zip of mechanics videos](https://opensourcephysics.github.io/tracker-website/download/mechanics_videos.zip) made for
video analysis (falling, rolling, colliding and swinging objects, many with a scale in the frame). Older clips may need
converting to MP4 first (below).

## Converting a video to MP4 (H.264)

With [ffmpeg](https://ffmpeg.org), this keeps every frame and gives exact frame times in Kinemat:

```
ffmpeg -i original.mp4 -c:v libx264 -pix_fmt yuv420p -bf 0 -g 30 -crf 20 -an -fps_mode passthrough converted.mp4
```

`-fps_mode passthrough` keeps every original frame and its time (nothing is dropped or duplicated). `-an` removes the
sound, which Kinemat does not use. HandBrake also works; choose H.264 and *Constant Framerate* at the original rate.
