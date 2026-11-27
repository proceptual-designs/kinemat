import { expect, test } from '@playwright/test';
import { COUNTER, makeCounterMp4, makeWebm, shownFrameNumber } from './support/media';

test.describe('video layer', () => {
  // WebCodecs encoding (to build the clip) and OPFS are exercised in Chromium; other engines
  // need real-device checks (AT-02, AT-13).
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('WebCodecs path shows the frame that matches the counter on every frame (AT-02)', async ({ page }) => {
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');

    await page.locator('input[type=file]').setInputFiles({ name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    const stage = page.getByRole('slider', { name: /Video/ });
    await expect(stage).toBeVisible();
    await expect(page.getByText(/Exact frame times · 30 fps/)).toBeVisible();
    await expect(page.getByText(`of 0–${COUNTER.frames - 1}`)).toBeVisible();

    // Step forward through every frame: shown frame must equal the counter, with zero mismatches (FR-CLP-07).
    await stage.focus();
    for (let i = 0; i < COUNTER.frames; i++) {
      await expect(stage).toHaveAttribute('aria-valuenow', String(i));
      await expect.poll(() => shownFrameNumber(page)).toBe(i);
      if (i < COUNTER.frames - 1) await page.keyboard.press('ArrowRight');
    }

    // Jump to the end and step back across the keyframe boundary at frame 30.
    await page.keyboard.press('End');
    for (let i = COUNTER.frames - 1; i >= 25; i--) {
      await expect(stage).toHaveAttribute('aria-valuenow', String(i));
      await expect.poll(() => shownFrameNumber(page)).toBe(i);
      await page.keyboard.press('ArrowLeft');
    }

    // Exact frame times are stored with the project (DM-02): t at frame 30 is exactly 1.000 s.
    await page.keyboard.press('Home');
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight');
    await expect(page.getByText('t = 1.000 s')).toBeVisible();
  });

  test('WebM opens on the fallback path with the approximate-timing badge', async ({ page }) => {
    await page.goto('/');
    const webm = await makeWebm(page);
    await page.locator('input[type=file]').setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: webm });
    const stage = page.getByRole('slider', { name: /Video/ });
    await expect(stage).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Frame timing approximate')).toBeVisible();
    await page.getByRole('button', { name: 'Next frame' }).click();
    await expect(stage).toHaveAttribute('aria-valuenow', '1');
  });

  test('a file that is not a video gets a plain message, not a blank frame (AT-11)', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type=file]').setInputFiles({ name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('definitely not a video') });
    await expect(page.getByRole('alert')).toContainText(/cannot play this video/);
  });
});
