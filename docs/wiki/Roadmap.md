# Roadmap

Kinemat is built in small steps against a written requirements specification (`docs/SRS.md` in the repository). This
page is a plain summary. Plans change; nothing here is a promise of dates.

## Done (version 0.2 and since)

- Projects kept on the device, autosave, undo and redo, recently deleted, project files to move work between devices
- Frame-accurate video (exact frame times where the browser can decode the video, a clear badge where it cannot)
- The six steps: Clip, Scale, Axes, Track (up to 8 objects, each with its own colour and marker), Analyse and Export
- Scale in m, cm, mm, inches, feet or a unit you name (such as tiles); results stay in that unit
- Analyse: one graph of every shown object with its fit, a shared fit range, zoom and pan, polynomial fits with
  uncertainties, R², residuals, a model per object and a comparison of fits, a 3-point or smoothed 5-point
  estimator, and a table
- Export: CSV and clipboard, graph images (PNG and SVG), frame images, whole and analysis-only project files
- An optional autotracker that follows a coloured object (teachers can hide it in Settings)
- Five animated sample projects with known answers, and a companion collection of filmed experiments
  ([kinemat-videos](https://github.com/proceptual-designs/kinemat-videos))
- Works offline after the first visit (the first visit shows how much is downloaded); installs as an app; checks for
  updates on the Home screen and installs them only when Kinemat next opens
- Keyboard access throughout; light, dark and high-contrast colours; three text sizes
- Settings: appearance, text size, rounding in tables, how very large and small numbers are written, the video
  decoder, hints, and hiding the autotracker
- The Kinemat menu on every screen; on a computer, drop a video or project file on *New project*

## Next

- Checking on real iPhones, iPads and Chromebooks (speed, storage, touch, screen readers)
- Exact frame times for more video types (WebM, fragmented MP4)
- Project thumbnails from the clip's first frame
- An adjustable grid opacity on the Axes step

## Later (planned, not started)

- Mass for each object, with momentum and kinetic energy. **Off by default:** switched on in Settings, so classes
  that only need kinematics never see it. Then a centre-of-mass track
- More fits: sinusoidal, exponential, power, and your own formula
- Custom table columns from formulas, and model curves (x(t), y(t) with sliders) drawn over the video
- Image sequences (a folder of photos instead of a video)
- Recording video inside the app
- Calibration points, an origin outside the picture, a tape measure and a protractor
- Brightness and contrast for dim video
- Two graphs side by side on tablets and computers

## Maybe, if teachers ask for them

- Steadying a shaky video, automatically or from points you mark as fixed
- Perspective correction for a video filmed at an angle (deskewing) and lens distortion correction
- Scale and axes that change during the clip, and moving reference frames
- Strobe and ghost-trail pictures, drawn notes on the video, exporting a video with the marks on it
- Opening Tracker (.trz) files, a circle fitter, dynamic models

## Not planned

- Accounts, cloud storage, or anything that sends your video off the device
- 3D motion
- Brightness line profiles (spectra and interference) and deinterlacing old video

For any of these, [Tracker](https://opensourcephysics.github.io/tracker-website/) remains a good choice (see
[What Kinemat is not](Home.md#what-kinemat-is-not)).
