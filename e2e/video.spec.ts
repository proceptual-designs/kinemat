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

test.describe('Clip step', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('sets start and end, slow-motion rate, saves, and repeats a held step button', async ({ page }) => {
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await page.locator('input[type=file]').setInputFiles({ name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    const stage = page.getByRole('slider', { name: /Video/ });
    await expect(stage).toBeVisible();
    await expect(page.getByRole('button', { name: /Clip frames 0 to 59/ })).toBeVisible();

    // Step to frame 5 and make it the start; nudge the end down to 50.
    await stage.focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: /Change clip settings/ }).click();
    await page.getByRole('group', { name: 'Start' }).getByRole('button', { name: 'Use frame 5' }).click();
    for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'End one frame earlier' }).click();
    await expect(page.getByRole('textbox', { name: 'End frame', exact: true })).toHaveValue('50');

    // Slow motion: 240 real fps; time is measured from the clip start.
    await page.getByLabel('Real frame rate (fps)').fill('240');
    await page.getByLabel('Real frame rate (fps)').press('Enter');
    await expect(page.getByText('Times use 240 fps')).toBeVisible();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('button', { name: /Clip frames 5 to 50, 240 frames/ })).toBeVisible();
    await expect(page.getByText('(set by you)')).toBeVisible();

    await stage.focus();
    await page.keyboard.press('Home'); // frame 0 of the video
    for (let i = 0; i < 35; i++) await page.keyboard.press('ArrowRight');
    await expect(page.getByText('t = 0.125 s')).toBeVisible(); // (35 - 5) frames at 240 fps

    // Everything was autosaved: reload and the clip is still 5 to 50 at 240 fps.
    await page.waitForTimeout(800);
    await page.reload();
    await expect(page.getByRole('button', { name: /Clip frames 5 to 50, 240 frames/ })).toBeVisible();

    // Holding Next repeats (UX-03).
    const next = page.getByRole('button', { name: 'Next frame' });
    const before = Number(await stage.getAttribute('aria-valuenow'));
    await next.scrollIntoViewIfNeeded();
    const box = (await next.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1000);
    await page.mouse.up();
    const after = Number(await stage.getAttribute('aria-valuenow'));
    expect(after - before).toBeGreaterThan(5);

    // No horizontal scroll, and at the 360 x 670 target the step controls fit without scrolling.
    await page.setViewportSize({ width: 360, height: 670 });
    const fit = await page.evaluate(() => ({
      overflowsX: document.documentElement.scrollWidth > window.innerWidth,
      bottom: document.querySelector('[aria-label="Go to clip end"]')!.getBoundingClientRect().bottom,
      height: window.innerHeight,
    }));
    expect(fit.overflowsX).toBe(false);
    expect(fit.bottom).toBeLessThanOrEqual(fit.height);
  });
});
