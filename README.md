# Kinemat

Free, open-source video motion analysis for the classroom. Web and mobile first, works offline
on phones, tablets and Chromebooks. Pronounced "kin-e-mate".

Status: build step 1 done (storage and project list). Video decoding, calibration, tracking and analysis
are not built yet.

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
src/lib/project    project file types, migration and validation (schema version 1)
src/lib/storage    IndexedDB projects, OPFS media by SHA-256, bin rules, autosave
src/lib/i18n       UI strings (en-AU)
src/lib/app        app state (project library, service worker status)
src/lib/video      video probe now; WebCodecs video layer next
src/screens        Home, Recently deleted, workspace
src/components     shared UI (sheet, toast, project card, storage meter)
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
