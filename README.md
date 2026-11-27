# Kinemat

Free, open-source video motion analysis for the classroom. Web and mobile first, works offline
on phones, tablets and Chromebooks. Pronounced "kin-e-mate".

Status: scaffold. The app shell, the kinematics estimators and polynomial fitting exist with tests;
video decoding, calibration, tracking and storage are not built yet.

## Develop

```
npm install
npm run dev        # local dev server
npm run check      # type check
npm test           # unit tests
npm run build      # production build into dist/
npm run test:e2e   # needs: npx playwright install, then npm run build first
```

## Layout

```
src/lib/analysis   velocity, acceleration and polynomial fitting (tested)
src/lib/project    project file types (schema version 1)
src/lib/video      video-layer contract (not implemented)
public/_headers    Cloudflare Pages security headers and cache rules
e2e/               Playwright smoke test
docs/              decisions summary
```

## Deploy

Cloudflare Pages: build command `npm run build`, output directory `dist`.

## Licence

Not chosen yet (proposed: MIT or Apache-2.0). Add a LICENSE file before publishing.

## Home

Source: https://github.com/proceptual-designs/kinemat
