import { expect, test, type Page } from '@playwright/test';

/** Record a short WebM in the page itself, so the test needs no video fixture in the repo. */
async function makeVideo(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext('2d')!;
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    let frame = 0;
    const timer = setInterval(() => {
      ctx.fillStyle = `hsl(${(frame++ * 25) % 360} 80% 50%)`;
      ctx.fillRect(0, 0, 160, 90);
    }, 33);
    rec.start();
    await new Promise((r) => setTimeout(r, 700));
    const stopped = new Promise((r) => (rec.onstop = r));
    rec.stop();
    await stopped;
    clearInterval(timer);
    const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  });
  return Buffer.from(b64, 'base64');
}

test.describe('project library (IndexedDB and OPFS)', () => {
  // MediaRecorder WebM and OPFS createWritable are exercised in Chromium only; other engines
  // are checked by hand on real devices (see AGENTS.md: emulation does not reproduce storage quirks).
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('create, reload, duplicate, delete with undo, bin and restore', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();

    const video = await makeVideo(page);
    await page.locator('input[type=file]').setInputFiles({ name: 'ball toss.webm', mimeType: 'video/webm', buffer: video });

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
