import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * The production Content-Security-Policy (public/_headers) on every screen, in every engine: Home,
 * its menus, Settings (with a theme change), About, New project, and a sample through all six
 * steps, including what sets styles at run time (progress bars, the toast, touch taps, the
 * zoomed video, the tracker box). Any violation fails (NFR-SEC-01). WebKit on Windows cannot store
 * videos, so there it covers the Home screens only.
 *
 * The service worker is blocked: pages it served would not get the header added here. Each page
 * is checked before leaving it (a new document starts a new list), and the test ends by proving
 * a policy is in force: a parsed style attribute must be reported. Re-run after a Svelte upgrade:
 * dynamic styles must keep going through the CSSOM, not style attributes.
 */
async function strictCsp(page: Page) {
  const csp = /Content-Security-Policy:\s*(.+)/.exec(readFileSync('public/_headers', 'utf8'))![1]!.trim();
  await page.route('**/*', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': csp } });
  });
  await page.addInitScript(() => {
    const w = window as unknown as { cspViolations: string[] };
    w.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => w.cspViolations.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`));
  });
}
const violations = (page: Page) => page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations);

test.use({ serviceWorkers: 'block' });

test('every screen runs under the production content security policy (NFR-SEC-01)', async ({ page, browserName }, info) => {
  test.setTimeout(120_000);
  await strictCsp(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'New project' })).toBeVisible();

  // Home, its menu, Settings (a theme change restyles everything), About.
  await page.getByRole('button', { name: 'Kinemat menu' }).click();
  await page.getByRole('dialog', { name: 'Kinemat menu' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.getByRole('radio', { name: /^System/ }).check();
  await page.evaluate(() => (location.hash = '#/about'));
  await expect(page.getByRole('heading', { level: 1, name: 'About Kinemat' })).toBeVisible();
  await page.evaluate(() => (location.hash = '#/new'));
  await expect(page.getByRole('heading', { level: 1, name: 'New project' })).toBeVisible();
  expect(await violations(page)).toEqual([]);

  // A sample through the six steps (WebKit on Windows cannot store videos: the screens above only).
  if (browserName === 'webkit') return proveCspIsOn(page);
  await page.getByRole('button', { name: 'Thrown ball', exact: true }).click();
  await expect(page.getByText(/Exact frame times/)).toBeVisible({ timeout: 30_000 });
  const stage = page.getByRole('slider', { name: /Video/ });
  await stage.focus();
  await page.keyboard.press('+'); // the zoomed view is a transform set at run time
  for (const s of [/^2\. Scale/, /^3\. Axes/, /^4\. Track/]) await page.getByRole('button', { name: s }).click();
  const box = (await page.locator('.frame canvas').boundingBox())!;
  const tap = async (fx: number) => {
    const [x, y] = [box.x + box.width * fx, box.y + box.height * 0.5];
    if (info.project.use.hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  for (const fx of [0.3, 0.35, 0.4]) await tap(fx);
  // The tracker box and its size.
  await page.getByRole('button', { name: /^Autotrack/ }).click();
  await tap(0.45);
  await expect(page.getByRole('slider', { name: 'Tracker size' })).toBeVisible();
  await page.getByRole('button', { name: /^Autotrack/ }).click();
  await page.getByRole('button', { name: /^5\. Analyse/ }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click(); // the zoomed graph is drawn with attributes only
  await page.getByLabel('Model to fit').selectOption('linear');
  await page.getByRole('checkbox', { name: 'Residuals' }).check();
  await page.getByRole('tab', { name: 'Table' }).click();
  await page.getByRole('tab', { name: 'Graph' }).click();
  await page.getByRole('button', { name: /^6\. Export/ }).click();
  expect(await violations(page)).toEqual([]);
  // Back to Home in the same document: delete the project, so the toast shows, and drag it a
  // little (its position and fading are set at run time).
  await page.evaluate(() => (location.hash = '#/'));
  await page.getByRole('button', { name: /^Options for Thrown ball/ }).first().click();
  await page.getByRole('button', { name: /^Delete/ }).click();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  const toast = (await page.locator('.toast').boundingBox())!;
  await page.mouse.move(toast.x + 20, toast.y + toast.height / 2);
  await page.mouse.down();
  await page.mouse.move(toast.x + 60, toast.y + toast.height / 2, { steps: 4 });
  await expect(page.locator('.toast')).toHaveCSS('transform', /matrix/);
  await page.mouse.up();
  await proveCspIsOn(page);
});

/** No violations so far, and the policy is really on: a parsed style attribute is reported. */
async function proveCspIsOn(page: Page) {
  expect(await violations(page)).toEqual([]);
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.innerHTML = '<span style="color: red">x</span>';
    document.body.append(d);
  });
  await expect.poll(async () => (await violations(page)).map((v) => v.split(' ')[0])).toEqual(['style-src-attr']);
}
