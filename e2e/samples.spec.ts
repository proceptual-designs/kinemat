import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/** The generated sample clips (public/sample-clips): real H.264 video with known motion. */
const clip = (name: string) => ({
  mp4: readFileSync(`public/sample-clips/${name}.mp4`),
  truth: JSON.parse(readFileSync(`public/sample-clips/${name}.json`, 'utf8')) as {
    width: number;
    height: number;
    fps: number;
    frames: number;
    pxPerMetre: number;
    truth: Record<string, number>;
    positions: [number, number][];
  },
});

test.describe('animated sample clips', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'chromium', 'desktop Chromium only'));

  test('AT-03 on a real video: marking the projectile where it is recovers g', async ({ page }) => {
    test.setTimeout(60_000);
    const { mp4, truth } = clip('projectile');
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto('/');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'projectile.mp4', mimeType: 'video/mp4', buffer: mp4 });
    await expect(page.getByText(/Exact frame times · 60 fps/)).toBeVisible();
    await page.getByRole('button', { name: /^4\. Track/ }).click();

    // Click each in-flight frame's true position (auto-advance moves on a frame each time).
    const flightFrames = Math.floor(truth.truth.flightTime! * truth.fps);
    const box = (await page.locator('.frame canvas').boundingBox())!;
    const s = Math.min(box.width / truth.width, box.height / truth.height);
    const x0 = box.x + (box.width - truth.width * s) / 2;
    const y0 = box.y + (box.height - truth.height * s) / 2;
    for (let f = 0; f <= flightFrames; f++) {
      const [x, y] = truth.positions[f]!;
      await page.mouse.click(x0 + x * s, y0 + y * s);
    }
    await expect(page.getByRole('button', { name: new RegExp(`^Object 1, ${flightFrames + 1}$`) })).toBeVisible();

    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await page.getByLabel('Model to fit').selectOption('quadratic');
    const results = page.getByRole('region', { name: 'Fit results' });
    await expect(results).toBeVisible();
    // y = A t² + B t + C in pixels (y up): A = -g/2 x pixels per metre = -1470 px/s².
    const a = await results.locator('.pv').first().textContent();
    const value = Number(a!.split('±')[0]!.replace('−', '-').trim());
    const expected = -0.5 * truth.truth.g! * truth.pxPerMetre;
    expect(Math.abs(value / expected - 1)).toBeLessThan(0.02);
    await expect(results.locator('.r2')).toContainText(/R² 0\.99|R² 1\.000/);
  });

  for (const name of ['projectile', 'constant-velocity', 'free-fall', 'pendulum']) {
    test(`${name} opens with exact frame times and the stated frame count`, async ({ page }) => {
      const { mp4, truth } = clip(name);
      await page.goto('/');
      await page.locator('input[type=file]').first().setInputFiles({ name: `${name}.mp4`, mimeType: 'video/mp4', buffer: mp4 });
      const video = page.getByRole('slider', { name: /Video/ });
      await expect(page.getByText(new RegExp(`Exact frame times · ${truth.fps} fps`))).toBeVisible();
      await expect(video).toHaveAttribute('aria-valuemax', String(truth.frames - 1));
    });
  }
});
