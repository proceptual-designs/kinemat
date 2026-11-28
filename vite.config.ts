import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { thirdPartyNotices } from './scripts/thirdPartyNotices.ts';

const notices = thirdPartyNotices();

/** The version shown on Home and About: release number, build date and short commit (Cloudflare gives the
 * commit; locally, git). The release number is package.json's version. */
function appVersion(): string {
  let commit = process.env.CF_PAGES_COMMIT_SHA?.slice(0, 7) ?? '';
  if (!commit) {
    try {
      commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      commit = 'dev';
    }
  }
  const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string };
  return `${version} · ${new Date().toISOString().slice(0, 10)} · ${commit}`;
}

/**
 * Testing builds carry a beta mark (icons with a BETA band, and a note in About). Cloudflare builds the
 * production site from the `release` branch; every other branch, and any local build, is a testing build.
 * KINEMAT_CHANNEL=release or =beta overrides this.
 */
const BETA = (process.env.KINEMAT_CHANNEL ?? (process.env.CF_PAGES_BRANCH === 'release' ? 'release' : 'beta')) !== 'release';
/** An icon's path for this build: the beta icons live in public/beta/ (made by scripts/icons/beta_icons.py). */
const icon = (file: string): string => (BETA ? `beta/${file}` : file);

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(appVersion()), __APP_BETA__: JSON.stringify(BETA) },
  worker: { format: 'es', plugins: () => [notices.worker()] },
  plugins: [
    svelte(),
    notices.app,
    {
      name: 'kinemat-icons',
      transformIndexHtml: (html) => html.replace('href="/favicon.svg"', `href="/${icon('favicon.svg')}"`).replace('href="/apple-touch-icon.png"', `href="/${icon('apple-touch-icon.png')}"`),
    },
    VitePWA({
      // 'prompt' lets the app show an "update ready" banner instead of reloading mid-lesson.
      registerType: 'prompt',
      includeAssets: [icon('favicon.svg'), icon('apple-touch-icon.png')],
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
          { src: icon('pwa-192.png'), sizes: '192x192', type: 'image/png' },
          { src: icon('pwa-512.png'), sizes: '512x512', type: 'image/png' },
          { src: icon('pwa-maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache the app shell and the shipped sample clips, so samples open offline (NFR-OFF-01,
        // FR-PRJ-06). NFR-OFF-04's 5 MB shell limit excludes the samples.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,webmanifest}', 'third-party-licences.txt', 'third-party.json', 'sample-clips/*.mp4'],
        // The store screenshots are only for the install dialog; a release build has no use for the beta icons.
        globIgnores: BETA ? ['screenshots/**'] : ['screenshots/**', 'beta/**'],
        navigateFallback: '/index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
