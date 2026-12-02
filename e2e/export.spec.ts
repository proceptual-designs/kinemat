import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { makeCounterMp4, makeWebm, chooseVideo } from './support/media';

/** Force the download path (headless browsers may offer a share sheet that never answers). */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
});

async function save(page: Page, click: () => Promise<void>) {
  const [dl] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: dl.suggestedFilename(), bytes: readFileSync((await dl.path())!) };
}

test.describe('Export step', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('CSV, clipboard, images, and both project files round-trip on import (AT-05)', async ({ page, context, browser }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await expect(page.getByRole('slider', { name: /Video/ })).toBeVisible();

    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const box = (await page.locator('rect.surface').boundingBox())!;
    for (let i = 0; i < 8; i++) {
      const u = i / 7;
      await page.mouse.click(box.x + box.width * (0.15 + 0.7 * u), box.y + box.height * (0.8 - 1.8 * u + 1.8 * u * u));
    }
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await expect(page.getByRole('button', { name: '5. Analyse' })).toBeVisible(); // not done before a model
    await page.getByLabel('Model to fit').selectOption('quadratic');
    await expect(page.getByRole('button', { name: '5. Analyse, done' })).toBeVisible();
    await page.getByRole('button', { name: /^6\. Export/ }).click();
    await expect(page.getByRole('button', { name: '6. Export' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Undo/ })).toHaveCount(0); // no undo or redo on Export

    // CSV with a header and a units row (FR-EXP-01).
    const csv = await save(page, () => page.getByRole('button', { name: 'Share or save' }).click());
    expect(csv.name).toBe('counter.csv');
    const lines = csv.bytes.toString('utf8').replace(/^﻿/, '').split('\r\n');
    expect(lines[0]).toBe('frame,t,x,y,vx,vy,ax,ay');
    expect(lines[1]).toBe(',s,px,px,px/s,px/s,px/s²,px/s²');
    expect(lines[2]!.split(',')[0]).toBe('0');
    await expect(page.getByText('counter.csv saved to Downloads')).toBeVisible();
    await expect(page.getByRole('button', { name: '6. Export, done' })).toBeVisible(); // saved with the project

    // Tab-separated text on the clipboard (FR-EXP-02).
    await page.getByRole('button', { name: /Copy table/ }).click();
    await expect(page.getByText('Table copied')).toBeVisible();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip.split(/\r?\n/)[0]).toBe('frame\tt\tx\ty\tvx\tvy\tax\tay'); // Windows hands back CRLF

    // Graph as SVG with labels, units and fit; and as PNG (FR-EXP-03).
    const svg = await save(page, () => page.getByRole('button', { name: 'SVG', exact: true }).click());
    const svgText = svg.bytes.toString('utf8');
    expect(svgText).toContain('y (px)');
    expect(svgText).toContain('t (s)');
    expect(svgText).toContain('y = A t² + B t + C');
    expect(svgText).toMatch(/A = \S+ ± \S+ px\/s²/);
    const png = await save(page, () => page.getByRole('button', { name: 'PNG', exact: true }).click());
    expect(png.bytes.subarray(1, 4).toString()).toBe('PNG');

    // This frame with overlays (FR-EXP-04).
    const frame = await save(page, () => page.getByRole('button', { name: /This frame/ }).click());
    expect(frame.name).toMatch(/^counter frame \d+\.png$/);
    expect(frame.bytes.subarray(1, 4).toString()).toBe('PNG');

    // Whole project and analysis only (FR-PRJ-04, DM-04).
    const whole = await save(page, () => page.getByRole('button', { name: /Whole project/ }).click());
    expect(whole.name).toBe('counter.kinemat');
    expect(whole.bytes.length).toBeGreaterThan(mp4!.length);
    const analysis = await save(page, () => page.getByRole('button', { name: /Analysis only/ }).click());
    expect(analysis.name).toBe('counter (analysis).kinemat');
    expect(analysis.bytes.length).toBeLessThan(mp4!.length);

    // Import the whole project: the same derived values come back (AT-05).
    await page.getByRole('link', { name: 'Back to projects' }).click();
    await page.getByLabel('Open a project file').setInputFiles({ name: whole.name, mimeType: 'application/zip', buffer: whole.bytes });
    await expect(page.getByRole('heading', { name: 'counter (imported)' })).toBeVisible();
    await expect(page.getByRole('slider', { name: /Video/ })).toBeVisible();
    await page.getByRole('button', { name: /^6\. Export/ }).click();
    const again = await save(page, () => page.getByRole('button', { name: 'Share or save' }).click());
    expect(again.bytes.toString('utf8')).toBe(csv.bytes.toString('utf8'));

    // A whole-project file whose video was changed in transit is refused, not attached to the marks.
    const broken = Buffer.from(whole.bytes);
    const at = broken.indexOf(Buffer.from('mdat')) + 64; // inside the video's media data
    broken[at] = broken[at]! ^ 0xff;
    await page.getByRole('link', { name: 'Back to projects' }).click();
    await page.getByLabel('Open a project file').setInputFiles({ name: 'broken.kinemat', mimeType: 'application/zip', buffer: broken });
    await expect(page.getByText(/not the one the project was made with/)).toBeVisible();

    // On a second device (fresh storage) the analysis-only file asks for the video, refuses a
    // different file, and accepts the right one.
    const device2 = await browser.newContext();
    await device2.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
    const p2 = await device2.newPage();
    await p2.goto('/');
    await p2.getByLabel('Open a project file').setInputFiles({ name: analysis.name, mimeType: 'application/zip', buffer: analysis.bytes });
    await expect(p2.getByRole('heading', { name: "This project's video is not on this device" })).toBeVisible();
    // Even before the video is attached, the data export uses the stored frame times.
    await p2.getByRole('button', { name: /^6\. Export/ }).click();
    const early = await save(p2, () => p2.getByRole('button', { name: 'Share or save' }).click());
    expect(early.bytes.toString('utf8')).toBe(csv.bytes.toString('utf8'));
    await p2.getByRole('button', { name: /^1\. Clip/ }).click();
    const webm = await makeWebm(p2);
    await p2.getByLabel('Choose the video').setInputFiles({ name: 'other.webm', mimeType: 'video/webm', buffer: webm });
    await expect(p2.getByRole('alert')).toContainText('That is not the same video file');
    await p2.getByLabel('Choose the video').setInputFiles({ name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await expect(p2.getByRole('slider', { name: /Video/ })).toBeVisible();
    await p2.getByRole('button', { name: /^6\. Export/ }).click();
    const third = await save(p2, () => p2.getByRole('button', { name: 'Share or save' }).click());
    expect(third.bytes.toString('utf8')).toBe(csv.bytes.toString('utf8'));
    await device2.close();
  });

  test('a file that is not a project gets a plain message (NFR-SEC-03)', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Open a project file').setInputFiles({ name: 'notes.kinemat', mimeType: 'application/zip', buffer: Buffer.from('not a zip at all') });
    await expect(page.getByText(/This is not a Kinemat project file/)).toBeVisible();
  });
});

test.describe('Export step, file ready after a refused share', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('a project file whose share sheet was refused offers Download first, and Share (FR-PRJ-05)', async ({ page }) => {
    // A phone that can share files, but refuses because preparing the file outlasted the tap.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
      Object.defineProperty(navigator, 'share', {
        value: async () => {
          throw new DOMException('The tap has expired', 'NotAllowedError');
        },
        configurable: true,
      });
    });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await expect(page.getByRole('slider', { name: /Video/ })).toBeVisible();
    await page.getByRole('button', { name: /^6\. Export/ }).click();
    await page.getByRole('button', { name: /Whole project/ }).click();

    await expect(page.getByText('counter.kinemat is ready')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Share counter.kinemat' })).toBeVisible();
    const dl = await save(page, () => page.getByRole('button', { name: 'Download counter.kinemat' }).click());
    expect(dl.name).toBe('counter.kinemat');
    expect(dl.bytes.subarray(0, 2).toString()).toBe('PK');
    await expect(page.getByText('counter.kinemat is ready')).toHaveCount(0);
    await expect(page.getByText('counter.kinemat saved to Downloads')).toBeVisible();
  });
});
