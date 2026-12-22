import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/** The Kinemat menu on every screen (UX-10) and dropping a file on New project (UX-11), at phone size. */
test.use({ viewport: { width: 360, height: 740 } });

async function menuIsCentred(page: Page) {
  const button = page.getByRole('button', { name: 'Kinemat menu' });
  await expect(button).toBeVisible();
  const box = (await button.boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
}

test('every screen has the Kinemat menu in the centre of its top bar', async ({ page }) => {
  for (const [hash, title] of [
    ['#/new', 'New project'],
    ['#/settings', 'Settings'],
    ['#/about', 'About Kinemat'],
  ] as const) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await menuIsCentred(page);
  }
  // From Settings the menu leads to About and back to the project list.
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Kinemat menu' }).click();
  const m = page.getByRole('dialog', { name: 'Kinemat menu' });
  await expect(m.getByRole('button', { name: 'Check for updates' })).toBeVisible();
  await m.getByRole('link', { name: 'About Kinemat' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'About Kinemat' })).toBeVisible();
  await page.getByRole('button', { name: 'Kinemat menu' }).click();
  await page.getByRole('dialog', { name: 'Kinemat menu' }).getByRole('link', { name: 'Your projects' }).click();
  await expect(page.getByRole('link', { name: 'New project' })).toBeVisible();
  // Home keeps its named button, without the Your projects item.
  await page.getByRole('button', { name: 'Kinemat menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Kinemat menu' }).getByRole('link', { name: 'Your projects' })).toHaveCount(0);
});

test('Send feedback opens an email to hello@kinemat.app with the version filled in (FR-SET-06)', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Kinemat menu' }).click();
  const link = page.getByRole('dialog', { name: 'Kinemat menu' }).getByRole('link', { name: 'Send feedback hello@kinemat.app', exact: true }); // a space between, for a screen reader
  await expect(link).toContainText('hello@kinemat.app'); // shown, for a device with no mail app
  await expect(link).toBeVisible();
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const url = new URL((await link.getAttribute('href'))!);
  expect(url.protocol).toBe('mailto:');
  expect(url.pathname).toBe('hello@kinemat.app');
  expect(url.searchParams.get('subject')).toMatch(/^Kinemat feedback \(\d+\.\d+\.\d+/);
  expect(url.searchParams.get('body')).toContain('Browser: ');
  // About has the address and the GitHub issues link, with no sideways scroll on the narrowest phone.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#/about');
  const about = page.getByRole('main');
  await expect(about.getByRole('link', { name: 'hello@kinemat.app' })).toHaveAttribute('href', /^mailto:hello@kinemat\.app\?subject=/);
  await expect(about.getByRole('link', { name: 'Report a problem on GitHub' })).toHaveAttribute('href', 'https://github.com/proceptual-designs/kinemat/issues');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test('a long title wraps beside the menu on the narrowest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#/new');
  await menuIsCentred(page);
  const h1 = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
  const menu = (await page.getByRole('button', { name: 'Kinemat menu' }).boundingBox())!;
  expect(h1.x + h1.width).toBeLessThanOrEqual(menu.x);
});

test('the Workspace has the menu in the centre, beside undo and redo', async ({ page, browserName }, info) => {
  test.skip(info.project.name !== 'chromium' || browserName !== 'chromium', 'Chromium only (OPFS)');
  await page.goto('/');
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByRole('button', { name: 'Thrown ball', exact: true }).click();
  await expect(page.getByText(/Exact frame times/)).toBeVisible();
  await menuIsCentred(page);
  await expect(page.getByRole('button', { name: /^Undo/ })).toBeVisible();
  await page.getByRole('button', { name: 'Kinemat menu' }).click();
  const m = page.getByRole('dialog', { name: 'Kinemat menu' });
  await m.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
});

/** Drop files on the page as a browser would, with a real DataTransfer. */
async function dropFiles(page: Page, files: { name: string; type: string; base64: string }[]) {
  await page.evaluate((fs) => {
    const dt = new DataTransfer();
    for (const f of fs) {
      const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
      dt.items.add(new File([bytes], f.name, { type: f.type }));
    }
    const target = document.querySelector('main')!;
    target.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, files);
}

test('a file dropped on New project: anything but a video or project file is refused', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit cannot build a DataTransfer with files from a script');
  await page.goto('/#/new');
  // Drops wait until the project list is ready, as the buttons do.
  await expect(page.locator('input[type=file][accept^=".kinemat"]')).toBeEnabled();
  await dropFiles(page, [{ name: 'notes.txt', type: 'text/plain', base64: btoa('hello') }]);
  await expect(page.getByRole('alert')).toHaveText(/not a video or a Kinemat project file/);
  await expect(page).toHaveURL(/#\/new$/);
});

test('a video dropped on New project opens as a new project', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Chromium only (OPFS)');
  await page.goto('/#/new');
  // A computer with a mouse is told it can drop a file.
  await expect(page.getByText('or drop a video or project file here')).toBeVisible();
  const base64 = readFileSync('public/sample-clips/free-fall.mp4').toString('base64');
  await dropFiles(page, [{ name: 'dropped-ball.mp4', type: 'video/mp4', base64 }]);
  await page.getByRole('button', { name: /^Create project/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /dropped.ball/i })).toBeVisible();
  await expect(page.getByText(/Exact frame times/)).toBeVisible();
});

/** A drag from outside the browser, through Chromium's own drag and drop (not page events). */
async function osDrag(page: Page, data: { files?: string[]; items?: { mimeType: string; data: string }[] }) {
  const box = (await page.locator('label.choose').boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  const d = { items: data.items ?? [], files: data.files ?? [], dragOperationsMask: 1 };
  await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', ...at, data: d });
  await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', ...at, data: d });
  await expect(page.locator('label.choose')).toHaveClass(/dragging/); // shown as a drop target
  await cdp.send('Input.dispatchDragEvent', { type: 'drop', ...at, data: d });
}

test('a real drag of a video file from the computer opens it', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Chromium only (OPFS, CDP drag)');
  await page.goto('/#/new');
  await expect(page.locator('input[type=file][accept^=".kinemat"]')).toBeEnabled();
  await osDrag(page, { files: [resolve('public/sample-clips/free-fall.mp4')] });
  await page.getByRole('button', { name: /^Create project/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /free.fall/i })).toBeVisible();
});

test('a real drag with no file in it (a link) is taken, not opened by the browser', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'chromium', 'Chromium only (CDP drag)');
  await page.goto('/#/new');
  await expect(page.locator('input[type=file][accept^=".kinemat"]')).toBeEnabled();
  await osDrag(page, { items: [{ mimeType: 'text/uri-list', data: 'https://example.com/ball.mp4' }] });
  await expect(page.getByRole('alert')).toHaveText(/could not get a file from that/);
  await expect(page).toHaveURL(/#\/new$/);
  expect(context.pages()).toHaveLength(1);
});
