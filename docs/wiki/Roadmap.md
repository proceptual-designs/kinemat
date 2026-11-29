# Roadmap

Kinemat is built in small steps against a written requirements specification (`docs/SRS.md` in the repository). This
page is a plain summary. Plans change; nothing here is a promise of dates.

## Done

- Projects kept on the device, autosave, undo and redo, recently deleted, project files to move work between devices
- Frame-accurate video (exact frame times where the browser can decode the video, a clear badge where it cannot)
- The six steps: Clip, Scale, Axes, Track (up to 8 objects), Analyse (graphs, tables, polynomial fits with
  uncertainties, residuals) and Export (CSV, clipboard, graph and frame images)
- Five animated sample projects with known answers
- Works offline after the first visit; installs as an app; checks for updates on the Home screen
- Keyboard access throughout, light, dark and high-contrast colours
- Settings (Kinemat menu): appearance, text size, rounding in tables, how very large and small numbers are written,
  the video decoder, hints, and hiding the autotracker

## Next

- Graphs: pan and zoom
- A progress screen on the very first visit
- Exact frame times for more video types (WebM, fragmented MP4)

## Later (planned, not started)

- Image sequences (a folder of photos instead of a video)
- More fits: sinusoidal, exponential, power, and your own formula
- Custom table columns from formulas, and model curves drawn over the video
- Mass for each object, with momentum and kinetic energy
- Recording video inside the app
- Two graphs side by side on tablets and computers
- Opening Tracker (.trz) files, and steadying a shaky video
