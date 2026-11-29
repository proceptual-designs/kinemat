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
});
