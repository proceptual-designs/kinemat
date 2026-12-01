import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startVersionServer, type VersionServer } from './support/versionServer';

/**
 * App updates (FR-SET-05): a new version is found and installed at the next launch, and offered on
 * Home when the student is already doing something. The built app is served by a small test
 * server whose sw.js can change, as it does when a new version is deployed.
 */
let server: VersionServer;

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'chromium' || !!process.env.KINEMAT_URL, 'desktop Chromium against the local build only');
  server = await startVersionServer();
});
test.afterEach(async () => {
  await server?.close();
});

async function installed(page: Page) {
  // Record when a new version takes over; sessionStorage survives the reload that follows.
  await page.addInitScript(() => {
    navigator.serviceWorker?.addEventListener('controllerchange', () => sessionStorage.setItem('kinemat.test.updated', '1'));
  });
  await page.goto(server.url + '/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

// The update reloads the page, which can cut an evaluate short: count that as "not yet".
const updated = (page: Page) => page.evaluate(() => sessionStorage.getItem('kinemat.test.updated') === '1').catch(() => false);

test('a new version installs itself at the next launch', async ({ page }) => {
  await installed(page);
  server.deployNewVersion();
  await page.reload(); // the next launch: the browser finds the new service worker
  await expect.poll(() => updated(page), { timeout: 15_000 }).toBe(true);
  await expect(page.getByRole('heading', { name: 'Kinemat' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Update now/ })).toHaveCount(0);
});

test('mid-session, the update waits and Home offers Update now', async ({ page }) => {
  await installed(page);
  await page.getByRole('link', { name: 'New project' }).click(); // the student is doing something
  await page.getByRole('link', { name: 'Back to projects' }).click();
  server.deployNewVersion();
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  const banner = page.getByRole('button', { name: /Update now/ }); // the chip turns into Update now
  await expect(banner).toBeVisible({ timeout: 15_000 });
  expect(await updated(page)).toBe(false); // not installed behind the student's back
  await page.getByRole('button', { name: /Update now/ }).click();
  await expect.poll(() => updated(page), { timeout: 15_000 }).toBe(true);
  await expect(banner).toHaveCount(0);
});

test('another tab in a project is not reloaded mid-session; it reloads when back on Home', async ({ page, context }) => {
  await installed(page);
  // Tab B: a project open (a sample), with a marker that a reload would wipe.
  const b = await context.newPage();
  await b.goto(server.url + '/#/new');
  await b.getByRole('button', { name: 'Trolley' }).click();
  await expect(b.getByText(/Exact frame times/)).toBeVisible();
  await b.evaluate(() => ((window as unknown as { kinematMarker: number }).kinematMarker = 1));
  const marked = () => b.evaluate(() => (window as unknown as { kinematMarker?: number }).kinematMarker === 1).catch(() => false);
  // Tab A, on Home: a new version arrives and the student presses Update now.
  await page.bringToFront();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByRole('link', { name: 'Back to projects' }).click();
  server.deployNewVersion();
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  await page.getByRole('button', { name: /Update now/ }).click();
  await expect.poll(() => updated(page), { timeout: 15_000 }).toBe(true);
  // Tab B kept its work on screen: no reload.
  await b.waitForTimeout(1000);
  expect(await marked()).toBe(true);
  await expect(b.getByText(/Exact frame times/)).toBeVisible();
  // Back on Home, tab B reloads into the new version.
  await b.getByRole('link', { name: 'Back to projects' }).click();
  await expect.poll(marked, { timeout: 10_000 }).toBe(false);
  await expect(b.getByRole('heading', { name: 'Kinemat' })).toBeVisible();
});

test.describe('Check for updates on Home', () => {
  /** Fail the test on any uncaught error or unhandled rejection in the page. */
  function noErrors(page: Page): string[] {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    return errors;
  }
  // Check for updates lives in the offline chip's menu (and the Kinemat menu).
  const menu = (page: Page) => page.getByRole('dialog', { name: 'Offline and updates' });
  async function openChip(page: Page) {
    if ((await menu(page).count()) === 0) await page.getByRole('button', { name: /ready offline/i }).click();
    await expect(menu(page)).toBeVisible();
  }
  const checkButton = (page: Page) => menu(page).getByRole('button', { name: 'Check for updates' });
  const status = (page: Page) => menu(page).getByRole('status');
  async function check(page: Page) {
    await openChip(page);
    await checkButton(page).click();
  }

  test('shows the version, and says when Kinemat is up to date', async ({ page }) => {
    const errors = noErrors(page);
    await installed(page);
    await expect(page.getByText(/^Version \d+\.\d+\.\d+ · \d{4}-\d{2}-\d{2} · \w+/)).toBeVisible();
    await check(page);
    await expect(status(page)).toHaveText('Kinemat is up to date.');
    expect(errors).toEqual([]);
  });

  test('finds a new version and offers Update now', async ({ page }) => {
    const errors = noErrors(page);
    await installed(page);
    await page.getByRole('link', { name: 'New project' }).click(); // busy: no automatic install
    await page.getByRole('link', { name: 'Back to projects' }).click();
    server.deployNewVersion();
    await check(page);
    await expect(status(page)).toHaveText(/A new version is ready/);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /Update now/ })).toBeVisible();
    expect(await updated(page)).toBe(false);
    expect(errors).toEqual([]);
  });

  test('offline: a plain message, and the app carries on working', async ({ page, context }) => {
    const errors = noErrors(page);
    await installed(page);
    await context.setOffline(true);
    await check(page);
    await expect(status(page)).toHaveText(/Can't check right now/);
    // Still usable offline: open a sample.
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'New project' }).click();
    await page.getByRole('button', { name: 'Pendulum' }).click();
    await expect(page.getByText(/Exact frame times/)).toBeVisible();
    // Back online, the check works again.
    await context.setOffline(false);
    await page.getByRole('link', { name: 'Back to projects' }).click();
    await check(page);
    await expect(status(page)).toHaveText('Kinemat is up to date.');
    expect(errors).toEqual([]);
  });

  test('a very slow network: the check gives up with a message and the app stays usable', async ({ page }) => {
    test.setTimeout(60_000);
    const errors = noErrors(page);
    await installed(page);
    server.delaySw(25_000);
    await check(page);
    await expect(status(page)).toHaveText('Checking…');
    await expect(checkButton(page)).toBeDisabled(); // one check at a time
    // Meanwhile the app works: open New project and come back.
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'New project' }).click();
    await expect(page.getByRole('heading', { name: 'New project' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to projects' }).click();
    await openChip(page);
    await expect(status(page)).toHaveText(/Couldn't reach the server/, { timeout: 20_000 });
    await expect(checkButton(page)).toBeEnabled();
    server.delaySw(0);
    expect(errors).toEqual([]);
  });

  test('an unreliable network (connection dropped): a message, no errors, no reload', async ({ page }) => {
    const errors = noErrors(page);
    await installed(page);
    await page.evaluate(() => ((window as unknown as { kinematMarker: number }).kinematMarker = 1));
    server.dropSw(true);
    await check(page);
    await expect(status(page)).toHaveText(/Couldn't reach the server/);
    expect(await page.evaluate(() => (window as unknown as { kinematMarker?: number }).kinematMarker)).toBe(1);
    // The automatic checks fail quietly too: coming back to the screen and reconnecting.
    await page.evaluate(() => {
      dispatchEvent(new Event('online'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(1000);
    server.dropSw(false);
    await check(page);
    await expect(status(page)).toHaveText('Kinemat is up to date.');
    expect(errors).toEqual([]);
  });
});

test.describe('Kinemat menu and About', () => {
  test('the menu opens About, links to help, and has Check for updates; Home shows the version', async ({ page }) => {
    await installed(page);
    await expect(page.getByText(/^Version \d+\.\d+\.\d+ · \d{4}-\d{2}-\d{2} · \w+/)).toBeVisible();
    await page.getByRole('button', { name: 'Kinemat menu' }).click();
    const m = page.getByRole('dialog', { name: 'Kinemat menu' });
    await expect(m.getByRole('link', { name: 'Help and guides' })).toHaveAttribute('href', /github\.com\/proceptual-designs\/kinemat\/wiki/);
    await m.getByRole('button', { name: 'Check for updates' }).click();
    await expect(m.getByRole('status')).toHaveText('Kinemat is up to date.');
    await m.getByRole('link', { name: 'About Kinemat' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'About Kinemat' })).toBeVisible();
    await expect(page.getByText('Made by Simon Tyler and Claude Code.')).toBeVisible();
    for (const h of ['Privacy', 'Licence', 'Disclaimers']) await expect(page.getByRole('heading', { name: h })).toBeVisible();
    // The third-party notices ship with the app, and open offline.
    const href = await page.getByRole('link', { name: 'Their licences and notices' }).getAttribute('href');
    const text = await page.evaluate(async (h) => (await fetch(h!)).text(), href);
    for (const pkg of ['fflate', 'idb', 'mp4box', 'svelte']) expect(text).toContain(pkg);
    // About lists each library with its version, and the wiki's list matches what ships.
    const shipped = (await page.evaluate(async () => (await fetch('third-party.json')).json())) as { name: string; version: string; licence: string }[];
    const libs = page.locator('.libs li');
    await expect(libs).toHaveCount(shipped.length);
    for (const [i, lib] of shipped.entries()) {
      expect(lib.version).toMatch(/^\d/);
      await expect(libs.nth(i)).toHaveText(`${lib.name} ${lib.version} · ${lib.licence}`);
    }
    const wiki = readFileSync('docs/wiki/Open-source-software.md', 'utf8');
    const rows = [...wiki.matchAll(/^\| ([\w@/.-]+) \| (\d[^ |]*) \|/gm)].map((m) => `${m[1]} ${m[2]}`);
    expect(rows).toEqual(shipped.map((l) => `${l.name} ${l.version}`));
  });

  test('a testing build says BETA in every icon and in About; a release build in none', async ({ page }) => {
    await installed(page);
    // A local build is a testing build unless it was made with KINEMAT_CHANNEL=release (see vite.config.ts).
    const beta = process.env.KINEMAT_CHANNEL !== 'release';
    const prefix = beta ? '/beta/' : '/';
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', `${prefix}favicon.svg`);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', `${prefix}apple-touch-icon.png`);
    const manifest = (await page.evaluate(async () => {
      const href = document.querySelector('link[rel="manifest"]')!.getAttribute('href')!;
      return (await fetch(href)).json();
    })) as { icons: { src: string }[] };
    for (const i of manifest.icons) expect(`/${i.src}`.startsWith(prefix) && (beta || !i.src.includes('beta/'))).toBe(true);
    for (const i of manifest.icons) expect((await page.request.get(`${server.url}/${i.src}`)).status()).toBe(200);
    await expect(page.locator('header .logo svg[data-beta]')).toHaveCount(beta ? 1 : 0);
    await page.goto(server.url + '/#/about');
    await expect(page.getByRole('heading', { name: 'Testing version' })).toHaveCount(beta ? 1 : 0);
    if (beta) await expect(page.getByRole('link', { name: 'Kinemat (released version)' })).toHaveAttribute('href', 'https://kinemat.pages.dev/');
  });

  test('Install appears where the browser offers it, and opens its dialog', async ({ page }) => {
    await installed(page);
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };
      e.prompt = async () => void ((window as unknown as { prompted: boolean }).prompted = true);
      e.userChoice = Promise.resolve({ outcome: 'accepted' });
      dispatchEvent(e);
    });
    await page.getByRole('button', { name: /ready offline/i }).click();
    await page.getByRole('dialog', { name: 'Offline and updates' }).getByRole('button', { name: /Install Kinemat as an app/ }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
  });
});

test('menus drop down from their button on a laptop, and are bottom sheets on a phone', async ({ page }) => {
  await installed(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  const button = page.getByRole('button', { name: /ready offline/i });
  await button.click();
  const menu = page.getByRole('dialog', { name: 'Offline and updates' });
  const b = (await button.boundingBox())!;
  const m = (await menu.boundingBox())!;
  expect(Math.abs(m.y - (b.y + b.height + 6))).toBeLessThan(2); // just under the chip
  expect(Math.abs(m.x + m.width - (b.x + b.width))).toBeLessThan(2); // lined up with its right edge
  await expect(menu.getByRole('button', { name: 'Close' })).toBeHidden(); // Esc or a click outside closes it
  await page.mouse.click(300, 600);
  await expect(menu).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await button.click();
  const s = (await menu.boundingBox())!;
  expect(Math.abs(s.y + s.height - 844)).toBeLessThan(2); // a bottom sheet
  expect(s.width).toBeGreaterThan(380);
  await menu.getByRole('button', { name: 'Close' }).click();
  await expect(menu).toBeHidden();
});
