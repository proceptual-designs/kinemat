# Kinemat user guide

Kinemat (pronounced kin-e-mate) is a free video motion analysis app for high school physics and maths. Film something
moving, mark where it is frame by frame, and get position, velocity and acceleration tables, graphs and fitted
equations. It runs in the browser on phones, tablets, Chromebooks and laptops, and works offline after the first
visit. Your videos never leave your device.

- **Open it:** https://kinemat.app
- **The Kinemat menu:** the ☰ button at the top of every screen (with the word *Kinemat* on Home). It holds
  Settings, About, this guide, *Send feedback* and *Check for updates*.
- **Install it (optional):** choose *Install Kinemat as an app* in the **Kinemat** menu, or use your browser's *Add to
  Home Screen*. It then opens like an app.
- **About, privacy and licence:** open the **Kinemat** menu, then *About Kinemat*.
- **Questions, problems or ideas:** email [hello@kinemat.app](mailto:hello@kinemat.app) (or choose *Send feedback* in the
  **Kinemat** menu), or [report a problem on GitHub](https://github.com/proceptual-designs/kinemat/issues). Please do not
  send student videos or students' names.

## Pages

| Page | What it covers |
|---|---|
| [Quick start](Quick-start.md) | Analyse a built-in sample in about five minutes |
| [The six steps](The-six-steps.md) | Clip, Scale, Axes, Track, Analyse and Export in detail |
| [Filming your own experiments](Filming-your-own-experiments.md) | Getting a video that gives good data |
| [Sample videos and datasets](Sample-videos-and-datasets.md) | The built-in samples, ready-converted real experiments (kinemat-videos), and other free sources |
| [Sharing and export](Sharing-and-export.md) | CSV, graph images, project files, and handing work between devices |
| [For teachers](For-teachers.md) | Classroom set-up, privacy, and activity ideas |
| [Troubleshooting](Troubleshooting.md) | Videos that will not open, the timing badge, storage, updates |
| [Roadmap](Roadmap.md) | What is done, what comes next, and what is planned later |
| [Video tracking software](Video-tracking-software.md) | Other video analysis software (Tracker, Vernier, Coach and more): platforms, price, licence and features |
| [Open-source software](Open-source-software.md) | The libraries Kinemat is built on, with versions and licences |

## What Kinemat is not

- **Not a port** of [Tracker (OSP)](https://opensourcephysics.github.io/tracker-website/) or any other
  [video tracking software](Video-tracking-software.md), and shares no code with them. It re-does the core of video
  analysis (clip, scale, axes, marking, graphs, fits and export) as a web app for phones, tablets and Chromebooks that
  works offline and keeps video on the device.
- **Not everything Tracker does.** Kinemat covers a typical school motion lab. Tracker is still the right tool for:
  - **models:** kinematic and dynamic particle models drawn over the video and compared with the data;
  - **Data Tool:** fits to your own formula, more fit families (sinusoidal, exponential and others), formula columns
    and Fourier analysis;
  - **mass, momentum and energy,** centre of mass, and drawn vectors and vector sums;
  - **video filters:** perspective correction (straightening a video filmed at an angle, sometimes called deskewing),
    lens distortion correction, brightness and contrast, strobe and ghost-trail pictures, deinterlacing;
  - **moving cameras:** steadying a shaky video, scale and axes that change during the clip, and moving reference
    frames (seeing the motion from a moving object);
  - **measuring tools:** tape measure, protractor, circle fitter, and brightness (RGB) line profiles for spectra and
    interference patterns;
  - **other inputs and outputs:** image sequences and GIFs, exporting a video with the marks drawn on it, opening
    Tracker files (.trk, .trz), and Tracker's online library of experiment videos.

  Some of these are planned for Kinemat (see the [Roadmap](Roadmap.md)); others are left to Tracker on purpose.
- **Not 3D.** Kinemat measures motion in one flat plane facing the camera. Motion towards or away from the camera is
  not measured, and distances are only right in the plane of the scale stick.
- **Not a cloud service.** There are no accounts and no server: projects stay on the device that made them. To hand
  work on, export a project file (see [Sharing and export](Sharing-and-export.md)).
- **Not a laboratory instrument.** Results are only as good as the video: frame rate, blur, lens distortion and how
  carefully the marks are placed all matter. Kinemat shows the timing source and the fit uncertainties so you can
  judge.
