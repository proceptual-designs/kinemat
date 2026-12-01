import { expect, test, type Page } from '@playwright/test';
import { makeCounterMp4, chooseVideo } from './support/media';

const graphOf = (page: Page) => page.getByRole('slider', { name: /^Graph of/ });
/** The frame the graph (and the video) is on. */
const graphFrame = (page: Page) => graphOf(page).getAttribute('aria-valuenow');
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** A counter video with Object 1 moving right on frames 0 to 5 and Object 2 moving down on 0 to 7. */
async function twoTracks(page: Page) {
  await page.goto('/');
  const mp4 = await makeCounterMp4(page);
  test.skip(mp4 === null, 'This browser cannot encode H.264');
  await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
  await page.getByRole('button', { name: /^4\. Track/ }).click();
  const box = (await page.locator('rect.surface').boundingBox())!;
  const video = page.getByRole('slider', { name: /Video/ });
  for (let i = 0; i < 6; i++) await page.mouse.click(box.x + box.width * (0.2 + 0.1 * i), box.y + box.height * 0.3);
  await page.getByRole('button', { name: 'Add track' }).click();
  await video.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 8; i++) await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * (0.2 + 0.08 * i));
  await page.getByRole('button', { name: /^5\. Analyse/ }).click();
}

/** Click the centre of the `n`th point a track has on the graph (points are paths in its colour). */
async function tapPoint(page: Page, name: string, n: number) {
  const ink = await page.getByRole('checkbox', { name }).locator('svg.mk path').getAttribute('stroke');
  const b = (await graphOf(page).locator(`path[stroke="${ink}"]`).nth(n).boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}

test.describe('Analyse step', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('graph, fit with uncertainties, residuals, range, table, and the graph-video link', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 670 });
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await expect(page.getByRole('slider', { name: /Video/ })).toBeVisible();

    // Mark a parabola on frames 0 to 15.
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const box = (await page.locator('rect.surface').boundingBox())!;
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      await page.mouse.click(box.x + box.width * (0.1 + 0.8 * u), box.y + box.height * (0.85 - 2.6 * u + 2.6 * u * u));
    }

    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    // Units are always shown: the pixels warning sits in the status line (hard rule 7).
    await expect(page.getByRole('button', { name: 'Values in pixels: set the scale' })).toBeVisible();
    const graph = page.getByRole('slider', { name: /Graph of y position against time for Object 1, 16 points/ });
    await expect(graph).toBeVisible();
    // One track: no Show row; the object is still named.
    await expect(page.getByRole('group', { name: 'Tracks shown on the graph' })).toHaveCount(0);
    await expect(page.getByLabel('Object to analyse').locator('option:checked')).toHaveText('Object 1');
    await expect(page.getByText(/Pick a model to fit the 16 points of Object 1 in the range/)).toBeVisible();

    // Quadratic fit: equation, parameters with uncertainties and units, R squared (FR-ANL-05).
    await page.getByLabel('Model to fit').selectOption('quadratic');
    const results = page.getByRole('region', { name: 'Fit results' });
    await expect(results.getByText('y = A t² + B t + C')).toBeVisible();
    await expect(results.getByText('px/s²').first()).toBeVisible();
    await expect(results.getByText(/±/).first()).toBeVisible();
    await expect(results.getByText(/^2A\b/)).toHaveCount(0); // not shown
    await expect(results.getByText(/RMS residual/)).toBeVisible();
    await expect(results.locator('.r2')).toContainText(/R² (0\.99\d+|1\.00000)/); // exact clicks: about 1
    // Residuals: off by default; the checkbox shows them under the graph, on the same time axis.
    await expect(page.locator('g.resid')).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Residuals' }).check();
    await expect(page.locator('g.resid circle.dot')).toHaveCount(16);
    await expect(page.getByText(/Residuals shown under the graph: 16 points/)).toBeAttached();
    await results.getByRole('button', { name: /RMS residual/ }).click(); // the summary opens the details
    await expect(results.getByText(/degrees of freedom/)).toContainText('13 degrees of freedom');

    // The graph and the video move together (UX-04): keys step through the points.
    await graph.focus();
    await page.keyboard.press('Home');
    expect(await graphFrame(page)).toBe('0');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await graphFrame(page)).toBe('2');
    await expect(graph).toHaveAttribute('aria-valuetext', /^Object 1, frame 2: t = [\d.]+ s, y = /);

    // Tapping a point opens its card: the frame as a thumbnail, the values, Adjust and Delete.
    const ring = (await page.locator('circle.ring').boundingBox())!;
    await page.mouse.click(ring.x + ring.width / 2, ring.y + ring.height / 2);
    const picked = page.getByRole('region', { name: 'Selected point' });
    await expect(picked).toContainText('Object 1, frame 2');
    await expect(picked).toContainText(/t \(s\) = /);
    await expect(picked).toContainText(/y \(px\) = /);
    await picked.getByRole('button', { name: 'Frame 2 of the video. Open it in Track' }).click();
    await expect(page.getByRole('button', { name: /^4\. Track/ })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuenow', '2');
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    const ring2 = (await page.locator('circle.ring').boundingBox())!;
    await page.mouse.click(ring2.x + ring2.width / 2, ring2.y + ring2.height / 2);
    await picked.getByRole('button', { name: 'Adjust this mark' }).click();
    await expect(page.getByRole('button', { name: /^4\. Track/ })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuenow', '2');
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();

    // Range handles (UX-05): narrowing below what a quartic needs explains why (S5 "fit failed").
    await page.getByLabel('Model to fit').selectOption('quartic');
    const start = page.getByRole('slider', { name: 'Fit range start' });
    await start.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
    await expect(page.locator('.rangehead')).toContainText('6 points');
    await expect(page.getByRole('region', { name: 'Fit results' })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText(/A quartic fit needs at least 6 points in the range.*The range has 5/)).toBeVisible();

    // Dragging across the graph sets the range too.
    const g = (await graph.boundingBox())!;
    await page.mouse.move(g.x + g.width * 0.2, g.y + g.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width * 0.6, g.y + g.height * 0.5, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('.rangehead')).not.toContainText('5 points');

    // The page itself never scrolls at 360 x 670.
    const fits = await page.evaluate(() => {
      const app = document.querySelector('.app')!;
      return app.scrollHeight <= app.clientHeight && document.documentElement.scrollWidth <= window.innerWidth;
    });
    expect(fits).toBe(true);

    // Table (FR-ANL-01): a row per step; its button seeks; columns and estimator can change.
    await page.getByRole('tab', { name: 'Table' }).click();
    const table = page.getByRole('table', { name: 'Values for Object 1 at each step' });
    await expect(table.getByRole('columnheader', { name: 'vy (px/s)' })).toBeVisible();
    await table.getByRole('button', { name: 'Go to frame 7' }).click();
    await expect(table.locator('tr[aria-current="true"] th')).toHaveText('7');
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByRole('checkbox', { name: /^ay \(px\/s²\)/ }).check();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(table.getByRole('columnheader', { name: 'ay (px/s²)' })).toBeVisible();
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByRole('checkbox', { name: /^residual/ }).check();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(table.getByRole('columnheader', { name: /^residual \(px\)$/ })).toBeVisible();
    await page.getByRole('button', { name: '5-point' }).click();
    await expect(page.getByText('Velocity and acceleration: 5-point local quadratic (smoother).')).toBeVisible();

    // The graph choice, model and residuals are saved with the project.
    await page.getByRole('tab', { name: 'Graph' }).click();
    await page.getByLabel('Vertical axis').selectOption('vy');
    await expect(page.locator('header span[role=status]')).toHaveText('All changes saved');
    await page.reload();
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await expect(page.getByLabel('Vertical axis')).toHaveValue('vy');
    await expect(page.getByLabel('Model to fit')).toHaveValue('quartic');
    await expect(page.getByRole('checkbox', { name: 'Residuals' })).toBeChecked();
    // So is the estimator (FR-ANL-03).
    await page.getByRole('tab', { name: 'Table' }).click();
    await expect(page.getByRole('button', { name: '5-point' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Velocity and acceleration: 5-point local quadratic (smoother).')).toBeVisible();
  });

  test('two tracks on a phone: Show chips, a model per object, one shared range, a comparison, and either point', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 670 });
    await twoTracks(page);
    const show = page.getByRole('group', { name: 'Tracks shown on the graph' });
    const object = page.getByLabel('Object to analyse');
    // The track last chosen in Track is analysed first; every track is shown at first.
    await expect(object.locator('option:checked')).toHaveText('Object 2');
    await expect(page.getByRole('slider', { name: /for Object 2, 8 points, with Object 1\./ })).toBeVisible();
    await expect(show.getByRole('checkbox', { name: 'Object 1' })).toHaveAttribute('aria-checked', 'true');
    await expect(show.getByRole('checkbox', { name: 'Object 2' })).toHaveAttribute('aria-checked', 'true');

    // Show chips toggle a track's points on the graph.
    const points = (name: string) =>
      show.getByRole('checkbox', { name }).locator('svg.mk path').getAttribute('stroke').then((ink) => graphOf(page).locator(`path[stroke="${ink}"]`).count());
    expect(await points('Object 1')).toBe(6);
    await show.getByRole('checkbox', { name: 'Object 1' }).click();
    await expect(show.getByRole('checkbox', { name: 'Object 1' })).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('slider', { name: /for Object 2, 8 points\./ })).toBeVisible();
    expect(await points('Object 1')).toBe(0);
    // Choosing a hidden object shows it again.
    await object.selectOption({ label: 'Object 1' });
    await expect(show.getByRole('checkbox', { name: 'Object 1' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('slider', { name: /for Object 1, 6 points, with Object 2\./ })).toBeVisible();

    // Each object keeps its own model.
    const model = page.getByLabel('Model to fit');
    await model.selectOption('linear');
    await object.selectOption({ label: 'Object 2' });
    await expect(model).toHaveValue('none');
    await model.selectOption('quadratic');
    await object.selectOption({ label: 'Object 1' });
    await expect(model).toHaveValue('linear');
    await expect(page.getByRole('region', { name: 'Fit results' })).toContainText('y = A t + B');
    // Both fits are drawn (a curve each, in its colour) and compared side by side.
    await expect(graphOf(page).locator('polyline.fit-all')).toHaveCount(2);
    const compare = page.getByRole('region', { name: 'Fit comparison' });
    await expect(compare.getByRole('group', { name: 'Object 1' })).toContainText('y = A t + B');
    await expect(compare.getByRole('group', { name: 'Object 2' })).toContainText('y = A t² + B t + C');
    await expect(compare.getByRole('group', { name: 'Object 1' })).toContainText('6 points');
    await expect(compare.getByRole('group', { name: 'Object 2' })).toContainText('8 points');
    await expect(compare.getByRole('group', { name: 'Object 2' })).toContainText(/R² \d/);
    // Stacked on a phone.
    const [c1, c2] = [await compare.getByRole('group').nth(0).boundingBox(), await compare.getByRole('group').nth(1).boundingBox()];
    expect(c2!.y).toBeGreaterThan(c1!.y + c1!.height - 1);

    // One range for the graph: its handles step through both tracks' times (frames 0 to 7).
    const start = page.getByRole('slider', { name: 'Fit range start' });
    await expect(start).toHaveAttribute('max', '7');
    await start.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(compare.getByRole('group', { name: 'Object 1' })).toContainText('4 points');
    await expect(compare.getByRole('group', { name: 'Object 2' })).toContainText('6 points');
    await expect(page.locator('.rangehead')).toContainText('10 points');

    // Residuals are for the analysed object only.
    await page.getByRole('checkbox', { name: 'Residuals' }).check();
    await expect(page.locator('g.resid circle.dot')).toHaveCount(4);

    // A tap on the other track's point shows that track's point (and seeks there).
    await tapPoint(page, 'Object 2', 6);
    const picked = page.getByRole('region', { name: 'Selected point' });
    await expect(picked).toContainText('Object 2, frame 6');
    expect(await graphFrame(page)).toBe('6');
    await expect(picked.getByRole('button', { name: 'Frame 6 of the video. Open it in Track' })).toBeVisible();
    await picked.getByRole('button', { name: 'Close' }).click();
    await expect(picked).toHaveCount(0);

    // The table is the analysed object's. Frame 6: Object 1 has no mark there, Object 2 has.
    await page.getByRole('tab', { name: 'Table' }).click();
    await expect(page.locator('caption')).toContainText('Object 1');
    const xAt6 = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Go to frame 6' }) }).locator('td').nth(1);
    await expect(xAt6).toHaveText('—');
    await object.selectOption({ label: 'Object 2' });
    await expect(page.locator('caption')).toContainText('Object 2');
    await expect(xAt6).toHaveText(/\d/);
    expect(await noSideways(page)).toBe(true);

    // Saved: the shown tracks, each model and the shared range come back after a reload.
    await page.getByRole('tab', { name: 'Graph' }).click();
    await show.getByRole('checkbox', { name: 'Object 1' }).click();
    await expect(page.locator('header span[role=status]')).toHaveText('All changes saved');
    await page.reload();
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await expect(show.getByRole('checkbox', { name: 'Object 1' })).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.rangehead')).toContainText('6 points');
    // The analysed object is not saved: the first track, hidden now, says so and offers to show it.
    await expect(object.locator('option:checked')).toHaveText('Object 1');
    await expect(page.getByLabel('Model to fit')).toHaveValue('linear');
    await expect(page.getByText('Object 1 is not shown on the graph, so it is not fitted.')).toBeVisible();
    await page.getByRole('button', { name: 'Show Object 1' }).click();
    await expect(show.getByRole('checkbox', { name: 'Object 1' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('region', { name: 'Fit comparison' })).toBeVisible();
    await object.selectOption({ label: 'Object 2' });
    await expect(page.getByLabel('Model to fit')).toHaveValue('quadratic');
    await expect(page.getByRole('region', { name: 'Fit results' })).toContainText('y = A t² + B t + C');
  });

  test('pan and zoom (FR-ANL-04): buttons, keys and the wheel change the view; it is saved; Reset puts it back', async ({ page }, info) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await twoTracks(page);
    const graph = graphOf(page);
    const zoomIn = page.getByRole('button', { name: 'Zoom in' });
    const reset = page.getByRole('button', { name: 'Reset view' });
    const ticks = () => graph.locator('g.labels text').allTextContents();
    await expect(reset).toBeDisabled();
    const before = await ticks();
    await zoomIn.click();
    await expect(reset).toBeEnabled();
    expect(await ticks()).not.toEqual(before);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await reset.click();
    await expect(reset).toBeDisabled();
    expect(await ticks()).toEqual(before);

    // Keys on the focused graph: + zooms in, - out, 0 resets.
    await graph.focus();
    await page.keyboard.press('+');
    await expect(reset).toBeEnabled();
    await page.keyboard.press('0');
    await expect(reset).toBeDisabled();
    // Zoomed well in, stepping to the first point pans to keep it in view.
    for (let i = 0; i < 4; i++) await page.keyboard.press('+');
    await page.keyboard.press('Home');
    expect(await graphFrame(page)).toBe('0');
    const plot = (await graph.locator('rect.hit').boundingBox())!;
    const ring = (await graph.locator('circle.ring').boundingBox())!;
    expect(ring.x + ring.width / 2).toBeGreaterThanOrEqual(plot.x);
    expect(ring.x + ring.width / 2).toBeLessThanOrEqual(plot.x + plot.width);
    // Points and curves are cut off at the edge of the plot.
    await expect(graph.locator('g[clip-path]').first()).toBeAttached();

    // The view is saved with the project.
    const zoomedTicks = await ticks();
    await expect(page.locator('header span[role=status]')).toHaveText('All changes saved');
    await page.reload();
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await expect(reset).toBeEnabled();
    expect(await ticks()).toEqual(zoomedTicks);
    await reset.click();
    await expect(reset).toBeDisabled();

    if (info.project.use.hasTouch) {
      // Pinch out with two fingers (Chromium's touch emulation).
      const cdp = await page.context().newCDPSession(page);
      const cx = plot.x + plot.width / 2;
      const cy = plot.y + plot.height / 2;
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', d: number) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }],
        });
      await touch('touchStart', 20);
      for (const d of [30, 45, 60, 80]) await touch('touchMove', d);
      await touch('touchEnd', 0);
      await expect(reset).toBeEnabled();
      await reset.click();
    } else {
      // A plain wheel scrolls the page and leaves the graph alone; Ctrl + wheel (as a trackpad
      // pinch sends) zooms at the pointer.
      await page.mouse.move(plot.x + plot.width / 2, plot.y + plot.height / 2);
      await page.mouse.wheel(0, -300);
      await expect(reset).toBeDisabled();
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -300);
      await page.keyboard.up('Control');
      await expect(reset).toBeEnabled();
      await reset.click();
    }
    await expect(reset).toBeDisabled();
    // Shift + arrows pan a zoomed graph by keyboard.
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const zoomedIn = await ticks();
    await graph.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    expect(await ticks()).not.toEqual(zoomedIn);
    await reset.click();
  });

  test('no sideways scrolling at 360 px, with Larger text too', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('kinemat.textSize', 'larger'));
    await page.setViewportSize({ width: 360, height: 740 });
    await twoTracks(page);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px');
    await page.getByLabel('Model to fit').selectOption('quartic');
    await page.getByRole('checkbox', { name: 'Residuals' }).check();
    expect(await noSideways(page)).toBe(true);
    // Every control in the Analyse row stays inside the window.
    for (const label of ['Object to analyse', 'Model to fit', 'Vertical axis', 'Horizontal axis']) {
      const b = (await page.getByLabel(label).boundingBox())!;
      expect(b.x + b.width, label).toBeLessThanOrEqual(360);
    }
    const res = (await page.getByRole('checkbox', { name: 'Residuals' }).boundingBox())!;
    expect(res.x + res.width).toBeLessThanOrEqual(360);
    await page.getByRole('tab', { name: 'Table' }).click();
    expect(await noSideways(page)).toBe(true);
  });
});
