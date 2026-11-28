import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { defineConfig, type Plugin } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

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

export default defineConfig({
  plugins: [
    svelte(),
    excludeSamples(),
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
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache the app shell and the shipped sample clips, so samples open offline (NFR-OFF-01,
        // FR-PRJ-06). NFR-OFF-04's 5 MB shell limit excludes the samples.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,webmanifest}', 'sample-clips/*.{mp4,json}'],
        // Temporary sample clips and their previews are never precached, even in a KINEMAT_SAMPLES=1 build.
        globIgnores: ['samples/**'],
        navigateFallback: '/index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
