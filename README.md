# Kinemat

Free, open-source video motion analysis for high school physics and maths. Film something moving, mark it frame by
frame, and get tables, graphs and fitted equations with uncertainties. Web and mobile first: it runs in the browser on
phones, tablets, Chromebooks and laptops, works offline after the first visit, and never uploads your video.

![The six steps on the Thrown ball sample: Clip, Scale, Axes, Track, Analyse and Export](docs/images/six-steps.gif)

- **Use it:** https://kinemat.app or at https://kinemat.pages.dev
- **Help:** the [wiki](https://github.com/proceptual-designs/kinemat/wiki) (quick start, the six steps, filming tips,
  sample videos and real-world datasets, export, teacher notes, troubleshooting, roadmap). Its source is
  [docs/wiki/](docs/wiki/Home.md); publish changes with `npm run wiki:publish`.

## Features

- Six steps: **Clip** (frame-accurate stepping, start and end, step size, slow-motion frame rate), **Scale** (a stick
  on something of known length), **Axes** (origin and angle), **Track** (tap with a magnifying loupe, click, or
  keyboard; up to 8 tracks; gaps kept as gaps), **Analyse** (any column against any other, polynomial fits with
  parameter uncertainties, R² and residuals, a table), **Export** (CSV, clipboard, graph PNG or SVG, frame PNG, and
  `.kinemat` project files with or without the video).
- Exact frame times from the file (WebCodecs), with a clearly badged fallback when a browser can only play a video.
- Five animated sample projects with known answers: a thrown ball, a trolley, a dropped ball, a pendulum and
  colliding carts.
- Offline after the first load, installs as an app, checks for updates on the Home screen, autosave, undo and redo,
  recently deleted, keyboard complete, light, dark and high-contrast themes.

## Roadmap

Next: settings (theme, text size, table rounding); graph pan and zoom; a first-visit progress screen; exact frame
times for more video types. Later: image sequences, more fit types and formulas, model overlays, mass
and momentum, in-app recording. Details: the wiki's [Roadmap](docs/wiki/Roadmap.md).

## Develop

```
npm install
npm run dev          # local dev server
npm run check        # svelte-check: 0 errors, 0 warnings
npm test             # Vitest unit tests
npm run build        # production build into dist/
npm run test:e2e     # Playwright (npx playwright install once; npm run build first)
npm run samples:make # regenerate the animated sample clips (npm run build first)
```

`AGENTS.md` is the guide for contributors, human or AI. `docs/SRS.md` holds the requirements and `docs/DECISIONS.md`
the decisions log.

## Layout

```
src/lib/analysis   calibration, velocity and acceleration estimators, polynomial fits (tested)
src/lib/project    project schema, migration and validation; clip, tracks and undo history
src/lib/storage    IndexedDB projects, OPFS media by SHA-256, bin rules, autosave, rescue copy
src/lib/video      MP4 demux, WebCodecs decoding in a worker, frame cache, element fallback
src/lib/export     CSV, graph and frame images, .kinemat project files
src/lib/app        app state: project library, samples, service worker status
src/lib/ui         routing, zoom and pan, loupe placement, themes
src/lib/i18n       UI strings (en-AU)
src/screens        Home, New project, Recently deleted, Workspace
src/steps          the six workspace steps
src/components     shared UI (video canvas, overlays, graph, sheet, toast...)
public/sample-clips  the animated sample clips and their truth files
scripts/sample-clips the generator for those clips
e2e/               Playwright tests
docs/              requirements, decisions, device testing, user guide (docs/wiki)
```

## Deploy

Cloudflare Pages, static, no backend. Every push to `main` deploys a preview at https://main.kinemat.pages.dev.
Production (https://kinemat.app) is the `release` branch, moved forward with `git push origin main:release`.
Build command `npm run build`, output directory `dist`. `public/_headers` holds the security and cache headers.

## Licence and credits

MIT (see `LICENSE`). The animated sample clips are dedicated to the public domain (CC0 1.0,
`public/sample-clips/LICENSE`). Made by Simon Tyler and Claude
Code. Inspired by [Tracker](https://opensourcephysics.github.io/tracker-website/) (Open Source Physics); no code is
shared with it. The licences of bundled libraries ship with the app (`third-party-licences.txt`, linked from About).
