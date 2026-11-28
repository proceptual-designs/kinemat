import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * Frames for the README's animated GIF: the six steps on the Thrown ball sample, done as a student
 * would. Each frame is a PNG in scripts/readme-gif/frames/ (gitignored) with a hold time; then
 * make_gif.py joins them into docs/images/six-steps.gif.
 */
const OUT = 'scripts/readme-gif/frames';
const TO_START = 'Go to clip start';
const t = JSON.parse(readFileSync('public/sample-clips/projectile.json', 'utf8')) as {
  width: number;
  height: number;
  fps: number;
  positions: [number, number][];
  stick: { a: [number, number]; b: [number, number] };
  truth: Record<string, number>;
};

test('six steps', async ({ browser }) => {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const holds: { file: string; ms: number }[] = [];
  const shot = async (ms: number) => {
    const file = `${String(holds.length).padStart(3, '0')}.png`;
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${file}` });
    holds.push({ file, ms });
  };
  const toScreen = async ([x, y]: [number, number]): Promise<[number, number]> => {
    const box = (await page.locator('.frame canvas').boundingBox())!;
    const s = Math.min(box.width / t.width, box.height / t.height);
    return [box.x + (box.width - t.width * s) / 2 + x * s, box.y + (box.height - t.height * s) / 2 + y * s];
  };
  const drag = async (handle: RegExp, to: [number, number]) => {
    const h = (await page.getByRole('button', { name: handle }).boundingBox())!;
    const [tx, ty] = await toScreen(to);
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(tx, ty, { steps: 10 });
    await page.mouse.up();
  };

  // Start from the sample.
  await page.goto('/#/new');
  await shot(1400);
  await page.getByRole('button', { name: 'Thrown ball' }).click();
  await expect(page.getByText(/Exact frame times/)).toBeVisible();

  // 1. Clip: start at the throw, end at the bounce.
  const video = page.getByRole('slider', { name: /Video/ });
  const launch = Math.round(t.truth.launchTime! * t.fps);
  const flight = Math.floor(t.truth.flightTime! * t.fps);
  await page.getByRole('button', { name: /Change clip settings/ }).click();
  await page.getByRole('textbox', { name: 'Start frame' }).fill(String(launch));
  await page.getByRole('textbox', { name: 'Start frame' }).press('Enter');
  await page.getByRole('textbox', { name: 'End frame' }).fill(String(launch + flight));
  await page.getByRole('textbox', { name: 'End frame' }).press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: TO_START }).click(); // the playhead to the clip's first frame
  await shot(1600);

  // 2. Scale: the stick onto the 1 m ruler.
  await page.getByRole('button', { name: /^2\. Scale/ }).click();
  await drag(/^Stick end 1/, t.stick.a);
  await drag(/^Stick end 2/, t.stick.b);
  await shot(1600);

  // 3. Axes: origin where the ball starts.
  await page.getByRole('button', { name: /^3\. Axes/ }).click();
  await drag(/^Origin/, t.positions[launch]!);
  await shot(1600);

  // 4. Track: mark the ball, frame by frame (a few frames show the trail growing).
  await page.getByRole('button', { name: /^4\. Track/ }).click();
  await video.focus();
  await page.keyboard.press('Home');
  for (let f = launch; f <= launch + flight; f++) {
    const [sx, sy] = await toScreen(t.positions[f]!);
    await page.mouse.click(sx, sy);
    if ((f - launch) % 12 === 11) await shot(350);
  }
  await shot(1400);

  // 5. Analyse: y against t, quadratic fit (A = -g/2).
  await page.getByRole('button', { name: /^5\. Analyse/ }).click();
  await page.getByLabel('Vertical axis').selectOption('y');
  await page.getByLabel('Horizontal axis').selectOption('t');
  await page.getByLabel('Model to fit').selectOption('quadratic');
  await expect(page.getByRole('region', { name: 'Fit results' })).toBeVisible();
  await shot(2600);

  // 6. Export.
  await page.getByRole('button', { name: /^6\. Export/ }).click();
  await shot(2000);

  writeFileSync(`${OUT}/holds.json`, JSON.stringify(holds, null, 2));
  await ctx.close();
});
