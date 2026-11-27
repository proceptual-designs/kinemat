# Technical decisions

Source of truth: the Kinemat SRS, section 8. Summary of the agreed stack:

| Concern | Choice |
|---|---|
| Language, build | TypeScript, Vite |
| UI | Svelte 5 (Preact is the fallback), plain mobile-first CSS |
| PWA | vite-plugin-pwa (Workbox), prompt-to-update |
| Video | mp4box.js demux in a worker, WebCodecs decode; HTMLVideoElement + requestVideoFrameCallback fallback |
| Rendering, graphs | Canvas 2D; uPlot as a candidate |
| Maths | TypeScript, unit-tested against known motion |
| Storage | IndexedDB (idb) for analysis, OPFS for media, fflate for the project ZIP |
| Testing | Vitest; Playwright (Chromium, Firefox, WebKit, phone sizes); manual runs on real devices |
| Hosting | Cloudflare Pages, static, no backend |

Rules: no WebAssembly threads (they need COOP/COEP headers); no third-party origins at runtime;
clean-room implementation, so do not copy code from GPL or AGPL projects such as Tracker, TrackLab or jsTrack.

## Repository and hosting

- Source: github.com/kinemat-app/kinemat, in the `kinemat-app` organisation (the `kinemat` name on GitHub was already taken). Created private on 2026-11-27 because the licence is not chosen; make it public once a licence is added.
- Hosting: Cloudflare Pages, build `npm run build`, output `dist`. Project name `kinemat` if available.
