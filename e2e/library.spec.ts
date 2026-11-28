import { expect, test } from '@playwright/test';
import { makeWebm } from './support/media';

test.describe('project library (IndexedDB and OPFS)', () => {
  // MediaRecorder WebM and OPFS createWritable are exercised in Chromium only; other engines
  // are checked by hand on real devices (see AGENTS.md: emulation does not reproduce storage quirks).
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('create, reload, duplicate, delete with undo, bin and restore', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();

    const video = await makeWebm(page);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'ball toss.webm', mimeType: 'video/webm', buffer: video });

    // Creating a project opens it.
    await expect(page).toHaveURL(/#\/project\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: 'ball toss' })).toBeVisible();

    // It survives a reload (autosaved to IndexedDB, video in OPFS).
    await page.getByRole('link', { name: 'Back to projects' }).click();
    await page.reload();
    await expect(page.getByRole('link', { name: /ball toss/ })).toBeVisible();

    // Duplicate shares the video.
    await page.getByRole('button', { name: 'Options for ball toss' }).click();
    await page.getByRole('button', { name: /Duplicate/ }).click();
    await expect(page.getByRole('link', { name: /ball toss \(copy\)/ })).toBeVisible();
    const media = await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('media');
      const names: string[] = [];
      for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
      return names;
    });
    expect(media).toHaveLength(1);

    // Rename.
    await page.getByRole('button', { name: 'Options for ball toss (copy)' }).click();
    await page.getByRole('button', { name: 'Rename' }).click();
    await page.getByLabel('Project name').fill('Second try');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('link', { name: /Second try/ })).toBeVisible();

    // Delete, then Undo.
    await page.getByRole('button', { name: 'Options for ball toss' }).click();
    await page.getByRole('button', { name: /Delete/ }).click();
    await expect(page.getByText('ball toss moved to Recently deleted')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('link', { name: /^ball toss/ })).toBeVisible();

    // Delete again and restore from the bin.
    await page.getByRole('button', { name: 'Options for ball toss' }).click();
    await page.getByRole('button', { name: /Delete/ }).click();
    await page.getByRole('link', { name: /Recently deleted/ }).click();
    await expect(page.getByText(/30 days left/)).toBeVisible();
    await page.getByRole('button', { name: 'Restore ball toss' }).click();
    await page.getByRole('link', { name: 'Back to projects' }).click();
    await expect(page.getByRole('link', { name: /^ball toss/ })).toBeVisible();

    const overflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflows).toBe(false);
  });
});
