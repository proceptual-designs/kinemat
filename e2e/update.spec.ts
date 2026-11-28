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
  await expect(page.getByText(/new version of Kinemat is ready/)).toHaveCount(0);
});

test('mid-session, the update waits and Home offers Update now', async ({ page }) => {
  await installed(page);
  await page.getByRole('link', { name: 'New project' }).click(); // the student is doing something
  await page.getByRole('link', { name: 'Back to projects' }).click();
  server.deployNewVersion();
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  const banner = page.getByText(/new version of Kinemat is ready/);
  await expect(banner).toBeVisible({ timeout: 15_000 });
  expect(await updated(page)).toBe(false); // not installed behind the student's back
  await page.getByRole('button', { name: 'Update now' }).click();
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
  await page.getByRole('button', { name: 'Update now' }).click();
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
