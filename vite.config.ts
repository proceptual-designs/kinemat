import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { defineConfig, type Plugin } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { thirdPartyNotices } from './scripts/thirdPartyNotices.ts';

const notices = thirdPartyNotices();

/**
 * Temporary sample clips live in public/samples/ and are gitignored (see public/samples/SOURCES.md).
 * Leave them out of production builds so a deploy of dist/ never ships them.
 * For local production testing, build with KINEMAT_SAMPLES=1 to keep them.
 */
function excludeSamples(): Plugin {
  let outDir = 'dist';
  return {
    name: 'kinemat-exclude-samples',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (process.env.KINEMAT_SAMPLES === '1') {
        console.warn('\n[kinemat] KINEMAT_SAMPLES=1: dist/samples kept. Do not deploy this build.');
        return;
      }
      rmSync(resolve(outDir, 'samples'), { recursive: true, force: true });
    },
  };
}

/** The version shown on Home: build date and short commit (Cloudflare gives the commit; locally, git). */
function appVersion(): string {
  let commit = process.env.CF_PAGES_COMMIT_SHA?.slice(0, 7) ?? '';
  if (!commit) {
    try {
      commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      commit = 'dev';
    }
  }
  return `${new Date().toISOString().slice(0, 10)} · ${commit}`;
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  worker: { format: 'es', plugins: () => [notices.worker()] },
  plugins: [
    svelte(),
    excludeSamples(),
    notices.app,
    VitePWA({
      // 'prompt' lets the app show an "update ready" banner instead of reloading mid-lesson.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Kinemat',
        short_name: 'Kinemat',
        description: 'Free video motion analysis that works offline on phones, tablets and Chromebooks.',
        theme_color: '#0b3d5c',
        background_color: '#f6f8fa',
        // A stable id and scope, so the installed app keeps its identity across updates.
        id: '/',
        scope: '/',
        lang: 'en-AU',
        categories: ['education'],
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        // Shown in Chrome's richer install dialog. Kept out of the offline download (globIgnores).
        screenshots: [
          { src: 'screenshots/phone.png', sizes: '720x1560', type: 'image/png', form_factor: 'narrow', label: 'Marking a thrown ball, frame by frame' },
          { src: 'screenshots/wide.png', sizes: '2560x1600', type: 'image/png', form_factor: 'wide', label: 'Fitting a curve to the motion' },
        ],
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache the app shell and the shipped sample clips, so samples open offline (NFR-OFF-01,
        // FR-PRJ-06). NFR-OFF-04's 5 MB shell limit excludes the samples.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,webmanifest}', 'third-party-licences.txt', 'sample-clips/*.mp4'],
        // Temporary sample clips and their previews are never precached, even in a KINEMAT_SAMPLES=1
        // build; nor are the store screenshots (only the install dialog shows them).
        globIgnores: ['samples/**', 'screenshots/**'],
        navigateFallback: '/index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
