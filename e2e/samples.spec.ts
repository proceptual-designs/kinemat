import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { chooseVideo } from './support/media';

/**
 * The sample projects (FR-PRJ-06), end to end: open each from the New project screen, mark the
 * moving object where the clip's truth file says it is (by clicking the decoded video, as a student
 * would), and check the physics comes back: g, constant speeds, the pendulum's period, momentum.
 */
interface Truth {
  width: number;
  height: number;
  fps: number;
  frames: number;
  pxPerMetre: number;
  truth: Record<string, number | string>;
  positions: [number, number][];
  positions2?: [number, number][];
  stick: { a: [number, number]; b: [number, number]; lengthM: number };
}
const clip = (name: string) => ({
  mp4: readFileSync(`public/sample-clips/${name}.mp4`),
  truth: JSON.parse(readFileSync(`public/sample-clips/${name}.json`, 'utf8')) as Truth,
});
const num = (v: number | string | undefined) => Number(v);

test.beforeEach(async ({ page }, info) => {
  // Desktop Chromium and Firefox (WebKit on Windows cannot store videos; phones are covered by other specs).
  test.skip(!['chromium', 'firefox'].includes(info.project.name), 'desktop Chromium and Firefox only');
  // Downloads, not a share sheet.
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
  await page.setViewportSize({ width: 1100, height: 900 });
});

async function openSample(page: Page, title: string) {
  await page.goto('/');
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByText(/Exact frame times/)).toBeVisible();
  // Nothing is preset: the student sets the scale and axes.
  await expect(page.getByRole('button', { name: /^2\. Scale/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^2\. Scale, done/ })).toHaveCount(0);
}

/** Where image point (x, y) is on screen: the frame canvas shows the whole image, centred. */
async function toScreen(page: Page, t: Truth, [x, y]: [number, number]): Promise<[number, number]> {
  const box = (await page.locator('.frame canvas').boundingBox())!;
  const s = Math.min(box.width / t.width, box.height / t.height);
  return [box.x + (box.width - t.width * s) / 2 + x * s, box.y + (box.height - t.height * s) / 2 + y * s];
}

/** Set the scale as a student does: drag each end of the stick onto an end of the 1 m ruler. */
async function setScale(page: Page, t: Truth) {
  await page.getByRole('button', { name: /^2\. Scale/ }).click();
  for (const [label, end] of [[/^Stick end 1/, t.stick.a], [/^Stick end 2/, t.stick.b]] as const) {
    const handle = (await page.getByRole('button', { name: label }).boundingBox())!;
    const [tx, ty] = await toScreen(page, t, end);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(tx, ty, { steps: 8 });
    await page.mouse.up();
  }
  await page.getByLabel('Length').fill(String(t.stick.lengthM));
  await page.getByLabel('Length').press('Enter');
  await page.getByLabel('Unit').selectOption('m');
  const readout = await page.getByText(/^Scale: [\d.]+ px per m/).textContent();
  const pxPerM = Number(/Scale: ([\d.]+)/.exec(readout!)![1]);
  expect(Math.abs(pxPerM / t.pxPerMetre - 1)).toBeLessThan(0.01); // within a pixel or so at each end
  await expect(page.getByRole('button', { name: /^2\. Scale, done/ })).toBeVisible();
}

/** How many frames from `from` on have the object's marked point inside the image (a few px in). */
function inView(t: Truth, positions: [number, number][], from: number): number {
  let n = 0;
  while (from + n < positions.length && positions[from + n]![0] > 4 && positions[from + n]![0] < t.width - 4) n++;
  return n;
}

/** Go to frame `from` in Track, then click the object's true position on each of `count` frames. */
async function markFrames(page: Page, positions: [number, number][], from: number, count: number, t: Truth) {
  const video = page.getByRole('slider', { name: /Video/ });
  await video.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < from; i++) await page.keyboard.press('ArrowRight');
  await expect(video).toHaveAttribute('aria-valuenow', String(from));
  for (let f = from; f < from + count; f++) {
    const [sx, sy] = await toScreen(page, t, positions[f]!);
    await page.mouse.click(sx, sy);
  }
}

/** The fitted parameters shown on the fit card, highest power first. */
async function fitParams(results: Locator): Promise<number[]> {
  const texts = await results.locator('.pv').allTextContents();
  return texts.map((s) => Number(s.split('±')[0]!.replace('−', '-').trim()));
}

async function fit(page: Page, y: string, x: string, model: string): Promise<number[]> {
  await page.getByRole('button', { name: /^5\. Analyse/ }).click();
  await page.getByLabel('Vertical axis').selectOption(y);
  await page.getByLabel('Horizontal axis').selectOption(x);
  await page.getByLabel('Model to fit').selectOption(model);
  const results = page.getByRole('region', { name: 'Fit results' });
  await expect(results).toBeVisible();
  return fitParams(results);
}

async function exportCsv(page: Page): Promise<Record<string, number[]>> {
  await page.getByRole('button', { name: /^6\. Export/ }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Share or save' }).click()]);
  const lines = readFileSync((await dl.path())!, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
  const head = lines[0]!.split(',');
  const cols: Record<string, number[]> = Object.fromEntries(head.map((h) => [h, []]));
  for (const line of lines.slice(2)) line.split(',').forEach((v, i) => cols[head[i]!]!.push(v === '' ? NaN : Number(v)));
  return cols;
}

/** Leading coefficient of a least-squares quadratic y = a x² + b x + c. */
function quadratic(x: number[], y: number[]): number {
  const m = x.reduce((s, v) => s + v, 0) / x.length; // centre x for conditioning
  const u = x.map((v) => v - m);
  const S = (k: number) => u.reduce((s, v) => s + v ** k, 0);
  const T = (k: number) => u.reduce((s, v, i) => s + v ** k * y[i]!, 0);
  const M = [[S(4), S(3), S(2)], [S(3), S(2), S(1)], [S(2), S(1), x.length]];
  const B = [T(2), T(1), T(0)];
  const det = (A: number[][]) => A[0]![0]! * (A[1]![1]! * A[2]![2]! - A[1]![2]! * A[2]![1]!) - A[0]![1]! * (A[1]![0]! * A[2]![2]! - A[1]![2]! * A[2]![0]!) + A[0]![2]! * (A[1]![0]! * A[2]![1]! - A[1]![1]! * A[2]![0]!);
  return det(M.map((r, i) => [B[i]!, r[1]!, r[2]!])) / det(M);
}

/** Least-squares slope of y on x over the points where both are numbers. */
function slope(x: number[], y: number[]): number {
  const pts = x.map((v, i) => [v, y[i]!] as const).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
}

test.describe('sample projects (FR-PRJ-06)', () => {
  test('Thrown ball: g from the quadratic, horizontal speed from the line', async ({ page }) => {
    test.setTimeout(90_000);
    const { truth: t } = clip('projectile');
    await openSample(page, 'Thrown ball');
    await setScale(page, t);
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const launch = Math.round(num(t.truth.launchTime) * t.fps);
    const flight = Math.floor(num(t.truth.flightTime) * t.fps);
    await markFrames(page, t.positions, launch, flight + 1, t);
    const [a] = await fit(page, 'y', 't', 'quadratic');
    expect(Math.abs(a! / (-num(t.truth.g) / 2) - 1)).toBeLessThan(0.02); // y = A t² + ...: A = -g/2, in m/s²
    const [vx] = await fit(page, 'x', 't', 'linear');
    expect(Math.abs(vx! / num(t.truth.vx0) - 1)).toBeLessThan(0.01);
  });

  test('the tracker box keeps its resize handle on the video when the object is near the bottom-right corner (FR-TRK-09)', async ({ page }) => {
    const { truth: t } = clip('projectile');
    await openSample(page, 'Thrown ball');
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await page.getByRole('radio', { name: 'Autotrack' }).click();
    const [x, y] = await toScreen(page, t, [t.width - 30, t.height - 30]);
    await page.mouse.click(x, y);
    const size = page.getByRole('slider', { name: 'Tracker size' });
    await expect(size).toBeVisible();
    // The handle moves to the top-left corner, inside the frame, where it can be reached.
    const corner = page.getByRole('button', { name: /^Tracker box \d+ px/ });
    const cb = (await corner.boundingBox())!;
    const [cx, cy] = [cb.x + cb.width / 2, cb.y + cb.height / 2];
    const [x0, y0] = await toScreen(page, t, [0, 0]);
    const [x1, y1] = await toScreen(page, t, [t.width, t.height]);
    expect(cx).toBeGreaterThan(x0);
    expect(cx).toBeLessThan(Math.min(x1, x));
    expect(cy).toBeGreaterThan(y0);
    expect(cy).toBeLessThan(Math.min(y1, y));
    // A size bigger than fits here: the box is drawn as big as it can be, and the slider says so.
    await size.fill('40');
    await expect(page.getByText(/^\d+ px at the edge$/)).toBeVisible();
    // Growing it from the handle cannot work here and keeps the chosen size; towards the box (right,
    // down, on this corner) makes it smaller, every press, without the handle changing corner.
    const side = async () => Number(/(\d+) px/.exec((await corner.getAttribute('aria-label'))!)![1]);
    const n0 = await side();
    await corner.focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(size).toHaveValue('40');
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(side).toBeLessThan(n0);
    const n1 = await side();
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(side).toBeLessThan(n1);
  });

  test('Thrown ball at phone size: a tap off the ball’s centre places the tracker on its centre (FR-TRK-09); Undo puts it back', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    const { truth: t } = clip('projectile');
    await openSample(page, 'Thrown ball');
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await page.getByRole('radio', { name: 'Autotrack' }).click();
    // Frame 0: the ball at rest. A tap 5 px (image pixels) off its centre, as a finger lands.
    const [x, y] = t.positions[0]!;
    const [sx, sy] = await toScreen(page, t, [x + 4, y - 3]);
    await page.mouse.click(sx, sy);
    await expect(page.getByText('Tracker moved to the centre of the round object.')).toBeVisible();
    // A message of two lines or more keeps clear of the top and bottom of its box.
    const gap = await page.locator('.toast').evaluate((box) => {
      const text = document.createRange();
      text.selectNodeContents(box.querySelector('.text')!);
      const [t, b] = [text.getBoundingClientRect(), box.getBoundingClientRect()];
      return Math.min(t.top - b.top, b.bottom - t.bottom);
    });
    expect(gap).toBeGreaterThanOrEqual(8);
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    // Back to the tapped mark: one undo step, which Redo can apply again.
    await expect(page.getByRole('button', { name: 'Redo: centre the tracker on frame 0' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo: mark on frame 0' })).toBeVisible();
    // Marking by hand is never moved.
    await page.getByRole('radio', { name: 'Mark by hand' }).click();
    const [hx, hy] = await toScreen(page, t, [x + 4, y - 3]);
    await page.mouse.click(hx, hy);
    await expect(page.getByRole('button', { name: 'Undo: mark on frame 0' })).toBeVisible();
    // Time for a frame read (well over what centring the tap took above): still the hand mark, no message.
    await page.waitForTimeout(1500);
    await expect(page.getByRole('button', { name: 'Undo: mark on frame 0' })).toBeVisible();
    await expect(page.getByText('Tracker moved to the centre of the round object.')).toHaveCount(0);
  });

  test('Thrown ball: a tap on something else after the ball sizes the tracker again (FR-TRK-09)', async ({ page }) => {
    const { truth: t } = clip('projectile');
    await openSample(page, 'Thrown ball');
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await page.getByRole('radio', { name: 'Autotrack' }).click();
    const [x, y] = t.positions[0]!;
    const [bx, by] = await toScreen(page, t, [x + 4, y - 3]);
    await page.mouse.click(bx, by);
    await expect(page.getByText('Tracker moved to the centre of the round object.')).toBeVisible();
    const size = page.getByRole('slider', { name: 'Tracker size' });
    const ball = await size.inputValue();
    // The background, well away from the ball: not round, and not the ball's size.
    const [tx, ty] = await toScreen(page, t, [x + 120, y - 90]);
    await page.mouse.click(tx, ty);
    await expect.poll(() => size.inputValue()).not.toBe(ball);
    const other = await size.inputValue();
    // A mis-tap undone: the ball's size comes back with its mark; Redo, the other's.
    await page.getByRole('button', { name: /^Undo: / }).click();
    await expect.poll(() => size.inputValue()).toBe(ball);
    await page.getByRole('button', { name: /^Redo: / }).click();
    await expect.poll(() => size.inputValue()).toBe(other);
    // Undone before it is centred and sized, then redone: sized from where it is, not left at the ball's.
    await page.getByRole('button', { name: /^Undo: / }).click();
    await expect.poll(() => size.inputValue()).toBe(ball);
    await page.evaluate(() => {
      const w = window as unknown as { raf: typeof requestAnimationFrame };
      w.raf = window.requestAnimationFrame;
      window.requestAnimationFrame = () => 0; // centring never starts
    });
    await page.mouse.click(tx, ty);
    await page.getByRole('button', { name: /^Undo: / }).click();
    await page.evaluate(() => void (window.requestAnimationFrame = (window as unknown as { raf: typeof requestAnimationFrame }).raf));
    await page.getByRole('button', { name: /^Redo: / }).click();
    await expect.poll(() => size.inputValue()).toBe(other);
  });

  test('Thrown ball marked by hand: undoing a mis-tap of the tracker takes back its size too (FR-TRK-09)', async ({ page }) => {
    const { truth: t } = clip('projectile');
    await openSample(page, 'Thrown ball');
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await markFrames(page, t.positions, 0, 1, t);
    await page.getByRole('button', { name: 'Previous frame' }).click(); // it moved on
    await page.getByRole('radio', { name: 'Autotrack' }).click();
    const size = page.getByRole('slider', { name: 'Tracker size' });
    await expect(size).toBeVisible();
    const ball = await size.inputValue();
    const [tx, ty] = await toScreen(page, t, [t.positions[0]![0] + 120, t.positions[0]![1] - 90]);
    await page.mouse.click(tx, ty);
    await expect.poll(() => size.inputValue()).not.toBe(ball);
    await page.getByRole('button', { name: /^Undo: / }).click();
    await expect.poll(() => size.inputValue()).toBe(ball);
  });

  test('Thrown ball: a tap on the ball that corrects a run still reading a frame is centred once the run has stopped (FR-TRK-09)', async ({ page }) => {
    // Hold back requests to the video worker, so the run waits for a frame: a slow device.
    await page.addInitScript(() => {
      const w = window as unknown as { holdWorker: boolean; releaseWorker: () => void };
      const post = Worker.prototype.postMessage as (this: Worker, ...a: unknown[]) => void;
      let held: (() => void)[] = [];
      w.holdWorker = false;
      Worker.prototype.postMessage = function (this: Worker, ...a: unknown[]) {
        if (w.holdWorker) held.push(() => post.apply(this, a));
        else post.apply(this, a);
      };
      w.releaseWorker = () => {
        w.holdWorker = false;
        held.forEach((go) => go());
        held = [];
      };
    });
    const { truth: t } = clip('projectile');
    await openSample(page, 'Thrown ball');
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await page.getByRole('radio', { name: 'Autotrack' }).click();
    // The tracker on the ruler's end, not the ball; All runs until it needs a frame not read yet.
    const [tx, ty] = await toScreen(page, t, t.stick.a);
    await page.mouse.click(tx, ty);
    await expect(page.getByRole('slider', { name: 'Tracker size' })).toBeVisible();
    await page.waitForTimeout(500);
    await page.evaluate(() => void ((window as unknown as { holdWorker: boolean }).holdWorker = true));
    await page.getByRole('button', { name: /^All/ }).click();
    const video = page.getByRole('slider', { name: /Video/ });
    await page.waitForTimeout(1000);
    const on = Number(await video.getAttribute('aria-valuenow'));
    await expect(page.getByRole('button', { name: /^Stop/ })).toBeVisible(); // still going
    // The student taps the ball instead, off its centre.
    const [bx, by] = await toScreen(page, t, [t.positions[on]![0] + 4, t.positions[on]![1] - 3]);
    await page.mouse.click(bx, by);
    await page.waitForTimeout(1000); // well over what centring takes
    await page.evaluate(() => (window as unknown as { releaseWorker: () => void }).releaseWorker());
    await expect(page.getByRole('button', { name: `Undo: centre the tracker on frame ${on}` })).toBeVisible();
  });

  test('Thrown ball: while a tap is still being centred, a drawn circle stays where it was drawn, and All does not start on another frame (FR-TRK-09)', async ({ page }) => {
    // Hold back animation frames on request, which the centring waits for: a slow device.
    await page.addInitScript(() => {
      const w = window as unknown as { holdFrames: boolean; releaseFrames: () => void };
      const raf = window.requestAnimationFrame.bind(window);
      let held: FrameRequestCallback[] = [];
      w.holdFrames = false;
      window.requestAnimationFrame = (cb) => (w.holdFrames ? held.push(cb) : raf(cb));
      w.releaseFrames = () => {
        w.holdFrames = false;
        held.forEach((cb) => raf(cb));
        held = [];
      };
    });
    const hold = () => page.evaluate(() => void ((window as unknown as { holdFrames: boolean }).holdFrames = true));
    const release = () => page.evaluate(() => (window as unknown as { releaseFrames: () => void }).releaseFrames());
    const { truth: t } = clip('projectile');
    await openSample(page, 'Thrown ball');
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await page.getByRole('radio', { name: 'Autotrack' }).click();
    const [x, y] = t.positions[0]!;
    const moved = page.getByText('Tracker moved to the centre of the round object.');
    const [sx, sy] = await toScreen(page, t, [x + 4, y - 3]);
    const [ex, ey] = await toScreen(page, t, [x + 22, y - 3]);

    // A tap off the centre, then at once a circle drawn from that mark.
    await hold();
    await page.mouse.click(sx, sy);
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(ex, ey, { steps: 6 });
    await page.mouse.up();
    await release();
    const size = page.getByRole('slider', { name: 'Tracker size' });
    await expect.poll(async () => Math.abs(Number(await size.inputValue()) - 18)).toBeLessThanOrEqual(1);
    await page.waitForTimeout(1500); // well over what centring takes
    await expect(moved).toHaveCount(0);

    // A tap, All, then Undo before the centring ends: nothing runs, and nothing is said.
    await page.getByRole('button', { name: /^Undo: / }).click(); // the circle's mark
    await hold();
    await page.mouse.click(sx, sy);
    await page.getByRole('button', { name: /^All/ }).click();
    await page.getByRole('button', { name: /^Undo: / }).click();
    await release();
    await page.waitForTimeout(1500);
    await expect(moved).toHaveCount(0);
    await expect(page.getByText('Place the tracker first: tap the object on this frame.')).toHaveCount(0);

    // A tap, All, then another frame before the centring ends: the run does not start there.
    await hold();
    await page.mouse.click(sx, sy);
    await page.getByRole('button', { name: /^All/ }).click();
    await page.getByRole('button', { name: 'Next frame' }).click();
    await release();
    await expect(moved).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByText('Place the tracker first: tap the object on this frame.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Undo: centre the tracker on frame 0' })).toBeVisible(); // no autotrack step

    // A tap that misses the ball, Step, then a tap on the ball: the run waits for the second tap's
    // centring, and starts from it.
    await page.getByRole('button', { name: 'Previous frame' }).click();
    await page.getByRole('button', { name: 'Delete mark' }).click(); // a tap beside a mark takes hold of it
    const [tx, ty] = await toScreen(page, t, [x + 120, y - 90]);
    await hold();
    await page.mouse.click(tx, ty);
    await page.getByRole('button', { name: /^Step/ }).click();
    const [bx, by] = await toScreen(page, t, [x + 4, y - 3]); // the page has scrolled to Step
    await page.mouse.click(bx, by);
    await release();
    await expect(page.getByRole('button', { name: /^Undo: autotrack/ })).toBeVisible();
    await page.getByRole('button', { name: /^Undo: / }).click();
    await expect(page.getByRole('button', { name: 'Undo: centre the tracker on frame 0' })).toBeVisible();
  });

  test('Thrown ball, autotracked both ways from one mark in mid-flight (FR-TRK-09): g from the flight; one undo takes it back', async ({ page }) => {
    test.setTimeout(120_000);
    const { truth: t } = clip('projectile');
    await openSample(page, 'Thrown ball');
    await setScale(page, t);
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    // Autotrack mode: All with nothing to start from asks for the tracker. A tap on the ball in
    // mid-flight (it stays on that frame), then All: back through the launch to the start, and
    // forward through the bounce until the ball leaves the view.
    const mid = Math.round((num(t.truth.launchTime) + num(t.truth.flightTime) / 2) * t.fps);
    await markFrames(page, t.positions, mid, 0, t);
    await page.getByRole('radio', { name: 'Autotrack' }).click();
    await expect(page.getByRole('radio', { name: 'Autotrack' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.badge.mode')).toHaveText('Autotrack'); // on the video
    await page.getByRole('button', { name: /^All/ }).click();
    await expect(page.getByText('Place the tracker first: tap the object on this frame.')).toBeVisible();
    await expect(page.getByText(/^Tap the object to place the tracker/)).toBeVisible();
    const [bx, by] = await toScreen(page, t, t.positions[mid]!);
    await page.mouse.click(bx, by);
    await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuenow', String(mid)); // no auto-advance
    // The box is sized from the ball (an estimate the student can change).
    const size = page.getByRole('slider', { name: 'Tracker size' });
    await expect(size).toBeVisible();
    expect(Number(await size.inputValue())).toBeGreaterThanOrEqual(5);
    // Circling the ball sets the size too: a drag from its centre to its edge (here, to the estimate).
    const est = Number(await size.inputValue());
    const [ex, ey] = await toScreen(page, t, [t.positions[mid]![0] + est, t.positions[mid]![1]]);
    await page.mouse.move(bx, by);
    await page.mouse.down();
    await page.mouse.move(ex, ey, { steps: 6 });
    await expect(page.locator('circle.ring')).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(async () => Math.abs(Number(await size.inputValue()) - est)).toBeLessThanOrEqual(1);
    await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuenow', String(mid));
    await size.fill(String(est));
    expect(Number(await size.inputValue())).toBeLessThanOrEqual(30);
    await expect(page.getByText(/^Fit the box to the object \(drag its corner, use Tracker size, or circle the object again\), then Step or All/)).toBeVisible();
    // The ? beside Tracker size explains how big to make the box, and Done returns to the slider's row.
    const help = page.getByRole('button', { name: 'How big to make the tracker box' });
    expect((await help.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await help.click();
    const sheet = page.getByRole('dialog', { name: 'How big to make the box' });
    await expect(sheet.getByText(/a little bigger than the whole object/)).toBeVisible();
    await expect(sheet.getByText(/Autotrack the centre of a rolling or spinning object/)).toBeVisible();
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(help).toBeFocused();
    // The size row (now with the ?) still fits the narrowest phone, at the largest text size.
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => (document.documentElement.style.fontSize = '125%'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const hb = (await help.boundingBox())!;
    expect(hb.x + hb.width).toBeLessThanOrEqual(320);
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    // The box's corner handle resizes it too, by keyboard or by dragging; the slider follows.
    const r0 = Number(await size.inputValue());
    const corner = page.getByRole('button', { name: /^Tracker box \d+ px/ });
    await corner.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => Number(await size.inputValue())).toBeGreaterThan(r0);
    const r1 = Number(await size.inputValue());
    const cb = (await corner.boundingBox())!;
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await page.mouse.down();
    await page.mouse.move(cb.x + cb.width / 2 - 15, cb.y + cb.height / 2 - 15, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => Number(await size.inputValue())).toBeLessThan(r1);
    await size.fill(String(r0)); // back to the estimate for the run below
    await page.getByRole('button', { name: /^All: track Object 1 forward to the end/ }).click();
    await expect(page.getByText(/^Autotrack marked \d+ frames, from frame 0 to/)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuenow', String(mid)); // back at the mark
    const inViewCount = inView(t, t.positions, 0);
    const marked = Number(/^Object 1, (\d+)/.exec((await page.getByRole('button', { name: /^Object 1, \d+/ }).getAttribute('aria-label'))!)![1]);
    expect(Math.abs(marked - inViewCount)).toBeLessThanOrEqual(2); // to about where the ball leaves the view
    const cols = await exportCsv(page);
    // g from a quadratic through the flight (launch to bounce), against the true value.
    const launch = num(t.truth.launchTime);
    const bounce = launch + num(t.truth.flightTime);
    const keep = cols['t']!.map((s, i) => s > launch + 0.02 && s < bounce - 0.02 && Number.isFinite((cols['y'] ?? cols['y Object 1'])![i]!));
    const ts = cols['t']!.filter((_, i) => keep[i]);
    const ys = (cols['y'] ?? cols['y Object 1'])!.filter((_, i) => keep[i]);
    const a2 = quadratic(ts, ys);
    expect(Math.abs(-2 * a2 / num(t.truth.g) - 1)).toBeLessThan(0.01);
    // The whole run is one undo step: undo leaves just the student's mark.
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await page.getByRole('button', { name: /^Undo/ }).click();
    await expect(page.getByRole('button', { name: 'Object 1, 1', exact: true })).toBeVisible();
  });

  test('Trolley: a steady 0.6 m/s once it starts', async ({ page }) => {
    test.setTimeout(90_000);
    const { truth: t } = clip('constant-velocity');
    await openSample(page, 'Trolley');
    await setScale(page, t);
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const start = Math.round(num(t.truth.startTime) * t.fps);
    await markFrames(page, t.positions, start, inView(t, t.positions, start), t);
    const [v] = await fit(page, 'x', 't', 'linear');
    expect(Math.abs(v! / num(t.truth.vx) - 1)).toBeLessThan(0.01);
  });

  test('Dropped ball: g from the fall before the first bounce', async ({ page }) => {
    test.setTimeout(90_000);
    const { truth: t } = clip('free-fall');
    await openSample(page, 'Dropped ball');
    await setScale(page, t);
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const fall = Math.floor(num(t.truth.firstImpact) * t.fps);
    await markFrames(page, t.positions, 0, fall + 1, t);
    const [a] = await fit(page, 'y', 't', 'quadratic');
    expect(Math.abs(a! / (-num(t.truth.g) / 2) - 1)).toBeLessThan(0.02);
  });

  test('Pendulum: the period from the exported x positions', async ({ page }) => {
    test.setTimeout(120_000);
    const { truth: t } = clip('pendulum');
    await openSample(page, 'Pendulum');
    await setScale(page, t);
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await markFrames(page, t.positions, 0, t.frames, t);
    const cols = await exportCsv(page);
    const time = cols['t']!;
    const x = cols['x']!;
    const mid = x.reduce((s, v) => s + v, 0) / x.length;
    // Upward crossings of the middle, interpolated: whole periods apart.
    const ups: number[] = [];
    for (let i = 1; i < x.length; i++) {
      if (x[i - 1]! < mid && x[i]! >= mid) ups.push(time[i - 1]! + ((mid - x[i - 1]!) / (x[i]! - x[i - 1]!)) * (time[i]! - time[i - 1]!));
    }
    expect(ups.length).toBeGreaterThanOrEqual(2);
    const period = (ups.at(-1)! - ups[0]!) / (ups.length - 1);
    expect(Math.abs(period / num(t.truth.period) - 1)).toBeLessThan(0.005);
  });

  test('Colliding carts: momentum is the same before and after, from two tracks', async ({ page }) => {
    test.setTimeout(150_000);
    const { truth: t } = clip('collision');
    await openSample(page, 'Colliding carts');
    await setScale(page, t);
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await markFrames(page, t.positions, 0, inView(t, t.positions, 0), t);
    await page.getByRole('button', { name: 'Add track' }).click();
    await markFrames(page, t.positions2!, 0, inView(t, t.positions2!, 0), t);
    // Both carts on one graph, each with its own linear fit, compared side by side.
    const slopes: Record<string, number> = {};
    for (const name of ['Object 1', 'Object 2']) {
      await page.getByRole('button', { name: /^5\. Analyse/ }).click();
      await page.getByLabel('Object to analyse').selectOption({ label: name });
      slopes[name] = (await fit(page, 'x', 't', 'linear'))[0]!;
      await expect(page.getByRole('slider', { name: new RegExp(`for ${name},`) })).toBeVisible();
      await page.getByRole('tab', { name: 'Table' }).click();
      await expect(page.locator('caption')).toContainText(name);
      await page.getByRole('tab', { name: 'Graph' }).click();
    }
    const compare = page.getByRole('region', { name: 'Fit comparison' });
    for (const name of ['Object 1', 'Object 2']) {
      const col = compare.getByRole('group', { name });
      await expect(col).toContainText('Linear');
      await expect(col).toContainText('x = A t + B');
      await expect(col).toContainText(/R² \d/);
    }
    await expect(page.getByRole('group', { name: 'Tracks shown on the graph' }).getByRole('checkbox', { name: 'Object 1' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('svg[role=slider] polyline.fit-all')).toHaveCount(2);
    // One shared range, before the collision and then after it: each cart's slope is its velocity,
    // read from the comparison. Both carts are marked from frame 0, so handle i is frame i.
    const startH = page.getByRole('slider', { name: 'Fit range start' });
    const endH = page.getByRole('slider', { name: 'Fit range end' });
    const last = Number(await endH.getAttribute('max'));
    const vel = async (name: string) => Number((await compare.getByRole('group', { name }).locator('.pv').first().textContent())!.split('±')[0]!.replace('−', '-').trim());
    const momentum = async () => num(t.truth.massA) * (await vel('Object 1')) + num(t.truth.massB) * (await vel('Object 2'));
    const tcol = num(t.truth.collisionTime);
    await startH.fill(String(Math.ceil((num(t.truth.startTime) + 0.05) * t.fps)));
    await endH.fill(String(Math.floor((tcol - 0.1) * t.fps)));
    await expect(compare.getByRole('group', { name: 'Object 1' })).toContainText(`${Math.floor((tcol - 0.1) * t.fps) - Math.ceil((num(t.truth.startTime) + 0.05) * t.fps) + 1} points`);
    const shownBefore = await momentum();
    await endH.fill(String(last));
    await startH.fill(String(Math.ceil((tcol + 0.1) * t.fps)));
    await expect.poll(() => vel('Object 1')).toBeLessThan(0); // A bounces back
    const shownAfter = await momentum();
    expect(Math.abs(shownBefore / num(t.truth.momentum) - 1)).toBeLessThan(0.02);
    expect(Math.abs(shownAfter / shownBefore - 1)).toBeLessThan(0.03);
    expect(slopes['Object 1']).toBeLessThan(0); // A bounces back
    expect(slopes['Object 2']).toBeGreaterThan(0); // B moves off forwards
    const cols = await exportCsv(page);
    const time = cols['t']!;
    const xa = cols['x Object 1']!;
    const xb = cols['x Object 2']!;
    const tc = num(t.truth.collisionTime);
    const pick = (c: number[], keep: (s: number) => boolean) => slope(time.filter(keep), c.filter((_, i) => keep(time[i]!)));
    const start = num(t.truth.startTime);
    const before = (c: number[]) => pick(c, (s) => s > start + 0.05 && s < tc - 0.1);
    const after = (c: number[]) => pick(c, (s) => s > tc + 0.1);
    const mA = num(t.truth.massA);
    const mB = num(t.truth.massB);
    const pBefore = mA * before(xa) + mB * before(xb);
    const pAfter = mA * after(xa) + mB * after(xb);
    expect(Math.abs(pBefore / num(t.truth.momentum) - 1)).toBeLessThan(0.01);
    expect(Math.abs(pAfter / pBefore - 1)).toBeLessThan(0.02);
    expect(Math.abs(after(xa) / num(t.truth.vAafter) - 1)).toBeLessThan(0.03);
  });

  test('Colliding carts, both autotracked (FR-TRK-09): momentum is the same before and after', async ({ page }) => {
    test.setTimeout(150_000);
    const { truth: t } = clip('collision');
    await openSample(page, 'Colliding carts');
    await setScale(page, t);
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const video = page.getByRole('slider', { name: /Video/ });
    for (const [i, pos] of [t.positions, t.positions2!].entries()) {
      if (i) await page.getByRole('button', { name: 'Add track' }).click();
      // Marking by hand (the mode stays Autotrack after a run), then Autotrack for All.
      await page.getByRole('radio', { name: 'Mark by hand' }).click();
      await markFrames(page, pos, 0, 1, t);
      await video.focus();
      await page.keyboard.press('Home');
      await page.getByRole('radio', { name: 'Autotrack' }).click();
      await page.getByRole('button', { name: new RegExp(`^All: track Object ${i + 1} forward to the end`) }).click();
      // Done when the run has marked this cart up to the collision and beyond, and stopped.
      const chip = page.getByRole('button', { name: new RegExp(`^Object ${i + 1}, `) });
      await expect.poll(async () => Number(/, (\d+)/.exec((await chip.getAttribute('aria-label')) ?? '')?.[1] ?? 0), { timeout: 60_000 }).toBeGreaterThan(100);
      await expect(page.getByRole('button', { name: /^Step: track/ })).toBeVisible({ timeout: 60_000 }); // Stop has gone: the run is over
    }
    // Both carts, analysed in turn.
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    for (const name of ['Object 1', 'Object 2']) {
      await page.getByLabel('Object to analyse').selectOption({ label: name });
      await expect(page.getByRole('slider', { name: new RegExp(`for ${name}, [0-9]+ points`) })).toBeVisible();
    }
    const cols = await exportCsv(page);
    const time = cols['t']!;
    const tc = num(t.truth.collisionTime);
    const start = num(t.truth.startTime);
    const v = (c: number[], keep: (s: number) => boolean) => slope(time.filter((s, i) => keep(s) && Number.isFinite(c[i]!)), c.filter((x, i) => keep(time[i]!) && Number.isFinite(x)));
    const before = (c: number[]) => v(c, (s) => s > start + 0.05 && s < tc - 0.1);
    const after = (c: number[]) => v(c, (s) => s > tc + 0.1);
    const xa = cols['x Object 1']!;
    const xb = cols['x Object 2']!;
    const pBefore = num(t.truth.massA) * before(xa) + num(t.truth.massB) * before(xb);
    const pAfter = num(t.truth.massA) * after(xa) + num(t.truth.massB) * after(xb);
    expect(Math.abs(pBefore / num(t.truth.momentum) - 1)).toBeLessThan(0.01);
    expect(Math.abs(pAfter / pBefore - 1)).toBeLessThan(0.02);
  });

  test('Colliding carts, autotracked a step at a time (FR-TRK-09): each Step marks the next frame and moves there', async ({ page }) => {
    const { truth: t } = clip('collision');
    await openSample(page, 'Colliding carts');
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const video = page.getByRole('slider', { name: /Video/ });
    // Cart A is moving from frame 15 (0.5 s).
    await markFrames(page, t.positions, 20, 0, t);
    await page.getByRole('radio', { name: 'Autotrack' }).click();
    const [x, y] = await toScreen(page, t, t.positions[20]!);
    await page.mouse.click(x, y);
    await expect(video).toHaveAttribute('aria-valuenow', '20');
    await expect(page.getByRole('slider', { name: 'Tracker size' })).toBeVisible();
    const stepBtn = page.getByRole('button', { name: /^Step: track Object 1 one step forward/ });
    for (const f of [21, 22, 23]) {
      await stepBtn.click();
      await expect(video).toHaveAttribute('aria-valuenow', String(f));
    }
    await expect(page.getByRole('button', { name: 'Object 1, 4', exact: true })).toBeVisible();
    // The tracker follows: its box is on the new mark, still sized.
    await expect(page.getByRole('slider', { name: 'Tracker size' })).toBeVisible();
    // Each Step is its own undo step.
    await page.getByRole('button', { name: /^Undo: / }).click();
    await expect(page.getByRole('button', { name: 'Object 1, 3', exact: true })).toBeVisible();
  });

  test('samples open with no network once the app has loaded (NFR-OFF-01)', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await openSample(page, 'Pendulum');
  });

  test('every clip also opens as an ordinary video, with exact frame times and the stated frame count', async ({ page }) => {
    for (const name of ['projectile', 'constant-velocity', 'free-fall', 'pendulum', 'collision']) {
      const { mp4, truth } = clip(name);
      await page.goto('/');
      await chooseVideo(page, { name: `${name}.mp4`, mimeType: 'video/mp4', buffer: mp4 });
      await expect(page.getByText(new RegExp(`Exact frame times · ${truth.fps} fps`))).toBeVisible();
      await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuemax', String(truth.frames - 1));
    }
  });
});
