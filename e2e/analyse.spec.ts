import { expect, test, type Page } from '@playwright/test';
import { makeCounterMp4, chooseVideo } from './support/media';

async function frameText(page: Page) {
  return page.locator('.nowtext b').first().textContent();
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
    await expect(page.getByRole('button', { name: 'Values in pixels: set the scale' })).toBeVisible();
    const graph = page.getByRole('slider', { name: /Graph of y position against time for Object 1, 16 points/ });
    await expect(graph).toBeVisible();
    await expect(page.getByText('Drag across the graph to choose a range, then pick a model to fit.')).toBeVisible();

    // Quadratic fit: equation, parameters with uncertainties and units, 2A, R squared (FR-ANL-05).
    await page.getByLabel('Model to fit').selectOption('quadratic');
    const results = page.getByRole('region', { name: 'Fit results' });
    await expect(results.getByText('y = A t² + B t + C')).toBeVisible();
    await expect(results.getByText('px/s²').first()).toBeVisible();
    await expect(results.getByText(/±/).first()).toBeVisible();
    await expect(results.getByText(/^2A\b/)).toHaveCount(0); // not shown
    await expect(results.getByText(/RMS residual/)).toBeVisible();
    await expect(results.locator('.r2')).toContainText(/R² (0\.99\d+|1\.00000)/); // exact clicks: about 1
    // Residuals: off by default; the toggle shows them under the graph, on the same time axis.
    await expect(page.locator('g.resid')).toHaveCount(0);
    await results.getByRole('button', { name: 'Show residuals under the graph' }).click();
    await expect(page.locator('g.resid circle.dot')).toHaveCount(16);
    await expect(page.getByText(/Residuals shown under the graph: 16 points/)).toBeAttached();
    await results.getByRole('button', { name: /RMS residual/ }).click(); // the summary opens the details
    await expect(results.getByText(/degrees of freedom/)).toContainText('13 degrees of freedom');

    // The graph and the video move together (UX-04): keys step through the points.
    await graph.focus();
    await page.keyboard.press('Home');
    expect(await frameText(page)).toBe('Frame 0');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await frameText(page)).toBe('Frame 2');
    await expect(page.locator('.nowtext')).toContainText('Object 1: y =');

    // Tapping a point selects it; Adjust this mark opens Track on that frame.
    const ring = (await page.locator('circle.ring').boundingBox())!;
    await page.mouse.click(ring.x + ring.width / 2, ring.y + ring.height / 2);
    const picked = page.getByRole('region', { name: 'Selected point' });
    await expect(picked).toContainText('Object 1, frame 2');
    await picked.getByRole('button', { name: 'Adjust this mark' }).click();
    await expect(page.getByRole('button', { name: /^4\. Track/ })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuenow', '2');
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();

    // Range handles (UX-05): narrowing below what a quartic needs explains why (S5 "fit failed").
    await page.getByLabel('Model to fit').selectOption('quartic');
    const start = page.getByRole('slider', { name: 'Fit range start' });
    await start.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
    await expect(page.getByText('6 points')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Fit results' })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText(/A quartic fit needs at least 6 points in the range.*The range has 5/)).toBeVisible();

    // Dragging across the graph sets the range too.
    const g = (await graph.boundingBox())!;
    await page.mouse.move(g.x + g.width * 0.2, g.y + g.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width * 0.6, g.y + g.height * 0.5, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByText(/^\d+ points$/)).not.toHaveText('5 points');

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
    expect(await frameText(page)).toBe('Frame 7');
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

    // The graph choice and model are saved with the project.
    await page.getByRole('tab', { name: 'Graph' }).click();
    await page.getByLabel('Vertical axis').selectOption('vy');
    await expect(page.locator('header [role=status]')).toHaveText('All changes saved');
    await page.reload();
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await expect(page.getByLabel('Vertical axis')).toHaveValue('vy');
    await expect(page.getByLabel('Model to fit')).toHaveValue('quartic');
    // So is the estimator (FR-ANL-03).
    await page.getByRole('tab', { name: 'Table' }).click();
    await expect(page.getByRole('button', { name: '5-point' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Velocity and acceleration: 5-point local quadratic (smoother).')).toBeVisible();
  });
  test('with two tracks, either can be analysed, on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 670 });
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const box = (await page.locator('rect.surface').boundingBox())!;
    const video = page.getByRole('slider', { name: /Video/ });
    // Object 1 moves right on frames 0 to 5; Object 2 moves down on frames 0 to 7.
    for (let i = 0; i < 6; i++) await page.mouse.click(box.x + box.width * (0.2 + 0.1 * i), box.y + box.height * 0.3);
    await page.getByRole('button', { name: 'Add track' }).click();
    await video.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < 8; i++) await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * (0.2 + 0.08 * i));

    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    // The track last chosen in Track is analysed first; the other can be shown alongside or chosen.
    await expect(page.getByRole('radio', { name: 'Object 2' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('slider', { name: /for Object 2, 8 points/ })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Other tracks to show on the graph' }).getByRole('button', { name: 'Object 1' })).toBeVisible();
    // Show Object 1 alongside, then analyse it: Object 2 stays on the graph in its place.
    const also = page.getByRole('group', { name: 'Other tracks to show on the graph' });
    await also.getByRole('button', { name: 'Object 1' }).click();
    await page.getByRole('radio', { name: 'Object 1' }).click();
    await expect(page.getByRole('slider', { name: /for Object 1, 6 points/ })).toBeVisible();
    await expect(also.getByRole('button', { name: 'Object 2' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('tab', { name: 'Table' }).click();
    await expect(page.locator('caption')).toContainText('Object 1');
    // Frame 6: Object 1 has no mark there, Object 2 has.
    const xAt6 = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Go to frame 6' }) }).locator('td').nth(1);
    await expect(xAt6).toHaveText('—');
    await page.getByRole('radio', { name: 'Object 2' }).click();
    await expect(page.locator('caption')).toContainText('Object 2');
    await expect(xAt6).toHaveText(/\d/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
