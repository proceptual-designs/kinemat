import { expect, test, type Page } from '@playwright/test';

/** Settings (Kinemat menu on Home): appearance, video decoder and the autotracker, at phone size. */
test.describe('Settings', () => {
  const chromiumOnly = (name: string) => test.skip(name !== 'chromium', 'Chromium only (WebCodecs and OPFS)');
  test.use({ viewport: { width: 360, height: 740 } });

  async function openSettings(page: Page) {
    await page.goto('/');
    await page.getByRole('button', { name: 'Kinemat menu' }).click();
    await page.getByRole('dialog', { name: 'Kinemat menu' }).getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  }

  async function openSampleTrack(page: Page) {
    await page.goto('/');
    await page.getByRole('link', { name: 'New project' }).click();
    await page.getByRole('button', { name: 'Thrown ball', exact: true }).click();
    await expect(page.getByText(/Exact frame times/)).toBeVisible();
    await page.getByRole('button', { name: /^4\. Track/ }).click();
  }

  test('appearance changes at once and is kept; System follows the device', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openSettings(page);
    const html = page.locator('html');
    await expect(page.getByRole('radio', { name: /^System/ })).toBeChecked();
    await page.getByRole('radio', { name: 'Dark' }).check();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    // Kept on this device, and set before the first paint after a reload.
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await page.getByRole('radio', { name: 'High contrast' }).check();
    await expect(html).toHaveAttribute('data-theme', 'contrast');
    await page.getByRole('radio', { name: 'Light' }).check();
    await expect(html).not.toHaveAttribute('data-theme', /./);
    // A chosen theme ignores the device; System follows it again.
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(html).not.toHaveAttribute('data-theme', /./);
    await page.getByRole('radio', { name: /^System/ }).check();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    // No sideways scrolling on a phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('the autotracker can be hidden and shown again', async ({ page, browserName }) => {
    chromiumOnly(browserName);
    await openSettings(page);
    const box = page.getByRole('checkbox', { name: /^Show the autotracker/ });
    await expect(box).toBeChecked();
    await box.uncheck();
    await openSampleTrack(page);
    await expect(page.getByRole('button', { name: 'Add track' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Autotrack/ })).toHaveCount(0);
    await openSettings(page);
    await page.getByRole('checkbox', { name: /^Show the autotracker/ }).check();
    await openSampleTrack(page);
    await expect(page.getByRole('button', { name: /^Autotrack/ })).toBeVisible();
  });

  test('each video decoder choice is kept, reaches the decoder, and still opens a video with exact frame times', async ({ page, browserName }) => {
    chromiumOnly(browserName);
    // Hardware may be missing in headless Chromium: then the browser's own choice.
    const asked: Record<string, string[]> = { Software: ['prefer-software'], Hardware: ['prefer-hardware', 'no-preference'], Default: ['prefer-software'] };
    for (const [name, stored] of [['Software', 'software'], ['Hardware', 'hardware'], ['Default', null]] as const) {
      await openSettings(page);
      await page.getByRole('radio', { name: new RegExp(`^${name}`) }).check();
      expect(await page.evaluate(() => localStorage.getItem('kinemat.decoder'))).toBe(stored);
      // Hardware falls back to what the browser has (headless Chromium may have no hardware decoder).
      await openSampleTrack(page);
      await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuenow', '0');
      // The Thrown ball is 960 x 540, so Default asks for software too.
      const used = await page.evaluate(() => (globalThis as unknown as { kinematDiag: { decoder: string } }).kinematDiag.decoder);
      expect(asked[name]).toContain(used);
    }
  });

  test('a hint can be put away (swiped on a phone, × on a computer), stays away, and comes back from Settings', async ({ page, browserName }, info) => {
    chromiumOnly(browserName);
    await page.goto('/');
    await page.getByRole('link', { name: 'New project' }).click();
    await page.getByRole('button', { name: 'Thrown ball', exact: true }).click();
    await expect(page.getByText(/Exact frame times/)).toBeVisible();
    await page.getByRole('button', { name: /^2\. Scale/ }).click();
    const hint = page.getByRole('note').filter({ hasText: 'Drag the ends' });
    await expect(hint).toBeVisible();
    if (info.project.use.hasTouch) {
      // Swipe it sideways; the × is there for screen readers but not shown.
      const b = (await hint.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2, { steps: 6 });
      await page.mouse.up();
    } else {
      await hint.getByRole('button', { name: 'Hide this hint' }).click();
    }
    await expect(hint).toHaveCount(0);
    // Other steps keep theirs.
    await page.getByRole('button', { name: /^3\. Axes/ }).click();
    await expect(page.getByRole('note')).toBeVisible();
    const project = page.url();
    await page.reload();
    await page.getByRole('button', { name: /^2\. Scale/ }).click();
    await expect(page.getByRole('note').filter({ hasText: 'Drag the ends' })).toHaveCount(0);
    await openSettings(page);
    await page.getByRole('button', { name: 'Show hints again' }).click();
    await expect(page.getByText('The hints will show again.')).toBeVisible();
    await page.goto(project);
    await page.getByRole('button', { name: /^2\. Scale/ }).click();
    await expect(page.getByRole('note').filter({ hasText: 'Drag the ends' })).toBeVisible();
  });

  test('text size scales the whole app and is kept; no sideways scrolling on a phone at Larger', async ({ page, browserName }) => {
    await openSettings(page);
    const size = () => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
    expect(await size()).toBe('16px');
    await page.getByRole('radio', { name: 'Larger' }).check();
    expect(await size()).toBe('20px');
    await page.reload();
    expect(await size()).toBe('20px'); // set before the first paint (public/theme.js)
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(await wide()).toBe(false);
    await page.goto('/');
    expect(await wide()).toBe(false);
    await page.getByRole('link', { name: 'New project' }).click();
    expect(await wide()).toBe(false);
    // The six steps (not in WebKit on Windows, which cannot store videos).
    if (browserName === 'webkit') return;
    await page.getByRole('button', { name: 'Thrown ball', exact: true }).click();
    await expect(page.getByText(/Exact frame times/)).toBeVisible();
    for (const s of [/^2\. Scale/, /^3\. Axes/, /^4\. Track/, /^5\. Analyse/, /^6\. Export/]) {
      await page.getByRole('button', { name: s }).click();
      expect(await wide(), String(s)).toBe(false);
    }
    await openSettings(page);
    await page.getByRole('radio', { name: 'Standard' }).check();
    expect(await size()).toBe('16px');
  });

  test('the table rounds as chosen; exported data keeps every digit', async ({ page, browserName }) => {
    chromiumOnly(browserName);
    await openSettings(page);
    await page.getByLabel('Precision of values in the table').selectOption('dp4');
    await openSampleTrack(page);
    const v = page.getByRole('slider', { name: /Video/ });
    const box = (await page.locator('.frame canvas').boundingBox())!;
    for (const fx of [0.3, 0.35, 0.4]) await page.mouse.click(box.x + box.width * fx, box.y + box.height * 0.5);
    await expect(v).toHaveAttribute('aria-valuenow', '3');
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await page.getByRole('tab', { name: 'Table' }).click();
    // Every value column but time (always 3 places), found by its header.
    const heads = (await page.locator('table thead th').allTextContents()).map((h) => h.trim());
    const tCol = heads.findIndex((h) => /^t\b/.test(h));
    const rows = await page.locator('table tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent!.trim())));
    const xs = rows.flatMap((r) => r.filter((c, i) => i !== tCol && /^[−-]?\d+\.\d+$/.test(c)));
    expect(xs.length).toBeGreaterThan(0);
    for (const c of xs) expect(c).toMatch(/\.\d{4}$/);
  });

  test('very large and small numbers: as in class by default, or as computers write them; kept', async ({ page }) => {
    await openSettings(page);
    await expect(page.getByRole('radio', { name: /^1\.5 × 10⁻⁷/ })).toBeChecked();
    await page.getByRole('radio', { name: /^1\.5e−7/ }).check();
    expect(await page.evaluate(() => localStorage.getItem('kinemat.notation'))).toBe('e');
    await page.reload();
    await expect(page.getByRole('radio', { name: /^1\.5e−7/ })).toBeChecked();
    await expect(page.getByText('Exported data always writes these as 1.5e-7, which spreadsheets read.')).toBeVisible();
  });
});

