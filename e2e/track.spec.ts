import { expect, test, type Page } from '@playwright/test';
import { makeCounterMp4, chooseVideo } from './support/media';

/** Frame shown, from the video slider. */
async function frame(page: Page): Promise<number> {
  return Number(await page.getByRole('slider', { name: /Video/ }).getAttribute('aria-valuenow'));
}

/** Click at a fraction of the drawn video (it is letterboxed 16:9 inside the stage). */
async function clickVideo(page: Page, fx: number, fy: number) {
  const box = (await page.locator('.frame canvas').boundingBox())!;
  const scale = Math.min(box.width / 320, box.height / 180);
  const x0 = box.x + (box.width - 320 * scale) / 2;
  const y0 = box.y + (box.height - 180 * scale) / 2;
  await page.mouse.click(x0 + fx * 320 * scale, y0 + fy * 180 * scale);
}

async function openCounter(page: Page) {
  await page.goto('/');
  const mp4 = await makeCounterMp4(page);
  test.skip(mp4 === null, 'This browser cannot encode H.264');
  await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
  await expect(page.getByRole('slider', { name: /Video/ })).toBeVisible();
  await page.getByRole('button', { name: /^4\. Track/ }).click();
}

test.describe('Track step', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('marks by click, keyboard and touch with the loupe; gaps, undo and redo; saves', async ({ page }) => {
    await openCounter(page);
    await expect(page.getByText('Tap the object. Kinemat moves to the next frame')).toBeVisible();
    expect(await frame(page)).toBe(0);

    // Click to mark: the first mark makes "Object 1" and moves on a frame (FR-TRK-02).
    for (let i = 0; i < 4; i++) await clickVideo(page, 0.2 + i * 0.05, 0.5);
    expect(await frame(page)).toBe(4);
    await expect(page.getByRole('button', { name: /^Object 1, 4$/ })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Marks for Object 1: 4 steps marked, 0 gaps' })).toBeVisible();

    // Keyboard: the cursor starts at the last mark; arrows move it, Enter places (UX-07).
    const cursorHandle = page.getByRole('button', { name: /Mark cursor/ });
    await cursorHandle.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Enter');
    expect(await frame(page)).toBe(5);
    await expect(page.getByRole('button', { name: /^Object 1, 5$/ })).toBeVisible();

    // Touch: the loupe shows while the finger is down and the mark goes where it lifts (UX-01).
    const surface = page.locator('rect.surface');
    const box = (await surface.boundingBox())!;
    const at = (fx: number) => ({ x: box.x + box.width * fx, y: box.y + box.height * 0.6 });
    const send = (type: string, p: { x: number; y: number }) =>
      surface.dispatchEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: p.x, clientY: p.y, bubbles: true });
    await send('pointerdown', at(0.5));
    await expect(page.locator('.loupe')).toBeVisible();
    // It is offset from the finger, never under it (FR-TRK-03).
    const lb = (await page.locator('.loupe').boundingBox())!;
    const f = at(0.5);
    expect(f.x >= lb.x && f.x <= lb.x + lb.width && f.y >= lb.y && f.y <= lb.y + lb.height).toBe(false);
    await send('pointermove', at(0.55));
    await send('pointerup', at(0.55));
    await expect(page.locator('.loupe')).toHaveCount(0);
    expect(await frame(page)).toBe(6);
    await expect(page.getByRole('button', { name: /^Object 1, 6$/ })).toBeVisible();

    // A two-finger pinch places nothing, whichever finger lifts first.
    const touch = (type: string, id: number, p: { x: number; y: number }) =>
      surface.dispatchEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 20, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: p.x, clientY: p.y, bubbles: true });
    await touch('pointerdown', 20, at(0.3));
    await touch('pointerdown', 21, at(0.7));
    await touch('pointerup', 21, at(0.75));
    await touch('pointerup', 20, at(0.25));
    expect(await frame(page)).toBe(6);
    await expect(page.getByRole('button', { name: /^Object 1, 6$/ })).toBeVisible();

    // Delete the mark on frame 3: a gap appears, with Go to gap (FR-TRK-06).
    const stage = page.getByRole('slider', { name: /Video/ });
    await stage.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    expect(await frame(page)).toBe(3);
    await page.getByRole('button', { name: 'Delete mark' }).click();
    await expect(page.getByText('Mark on frame 3 deleted')).toBeVisible();
    // The notice can be dismissed with its button (or a swipe, below).
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.getByText('Mark on frame 3 deleted')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Object 1, 5 · 1 gap$/ })).toBeVisible();
    await page.getByRole('button', { name: 'Go to gap: frame 3' }).click();
    expect(await frame(page)).toBe(3);

    // Undo (header) brings it back; Shift+Z redoes; Z undoes again (UX-06, UX-07).
    await page.getByRole('button', { name: 'Undo: delete mark on frame 3' }).click();
    // A sideways swipe (here with the mouse) dismisses the notice.
    const note = page.locator('.toast');
    await expect(note).toBeVisible();
    const nb = (await note.boundingBox())!;
    await page.mouse.move(nb.x + 30, nb.y + nb.height / 2);
    await page.mouse.down();
    await page.mouse.move(nb.x + 200, nb.y + nb.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('.toast')).toHaveCount(0);
    // No context menu over the video (a long press there lines up a mark).
    expect(await page.locator('.stage').evaluate((el) => !el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))).toBe(true);
    await expect(page.getByRole('button', { name: /^Object 1, 6$/ })).toBeVisible();
    await page.locator('body').press('Shift+Z');
    await expect(page.getByRole('button', { name: /^Object 1, 5 · 1 gap$/ })).toBeVisible();
    await page.locator('body').press('z');
    await expect(page.getByRole('button', { name: /^Object 1, 6$/ })).toBeVisible();

    // The existing mark moves by keyboard (FR-TRK-04).
    const markHandle = page.getByRole('button', { name: /Mark for Object 1 on frame 3/ });
    await markHandle.focus();
    const before = (await markHandle.boundingBox())!;
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    expect((await markHandle.boundingBox())!.y).toBeGreaterThan(before.y + 5);

    // Zoom with the keyboard, and reset (FR-CLP-06).
    await stage.focus();
    await page.keyboard.press('+');
    await expect(page.getByRole('button', { name: /Zoom 1\.5 times/ })).toBeVisible();
    await page.keyboard.press('0');
    await expect(page.getByRole('button', { name: /Zoom .* times/ })).toHaveCount(0);

    // Options: rename and turn on velocity.
    await page.getByRole('button', { name: /Track options/ }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill('ball');
    await page.getByRole('textbox', { name: 'Name' }).press('Enter'); // Enter is Done: the sheet closes
    await expect(page.getByRole('button', { name: /^ball, / })).toBeVisible();
    await page.getByRole('button', { name: /Track options/ }).click();
    await page.getByRole('button', { name: 'Velocity' }).click();
    await expect(page.getByRole('button', { name: 'Velocity' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('button', { name: /^ball, 6$/ })).toBeVisible();

    // A second track gets the next style.
    await page.getByRole('button', { name: 'Add track' }).click();
    await expect(page.getByRole('button', { name: /^Object 2, 0$/ })).toHaveAttribute('aria-pressed', 'true');

    // At 360 x 670 the Track controls fit without scrolling.
    await page.setViewportSize({ width: 360, height: 670 });
    const fit = await page.evaluate(() => ({
      overflowsX: document.documentElement.scrollWidth > window.innerWidth,
      bottom: [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Delete mark'))!.getBoundingClientRect().bottom,
      height: window.innerHeight,
    }));
    expect(fit.overflowsX).toBe(false);
    expect(fit.bottom).toBeLessThanOrEqual(fit.height);
    // Mark by hand | Autotrack (FR-TRK-09): a switch saying what a tap does. By hand there is no
    // Step or All; Autotrack shows them, full size in one row on a phone, and labels the video.
    const handBtn = page.getByRole('radio', { name: 'Mark by hand' });
    const autoBtn = page.getByRole('radio', { name: 'Autotrack' });
    const stepBtn = page.getByRole('button', { name: /^Step: track Object 2 one step forward/ });
    const allBtn = page.getByRole('button', { name: /^All: track Object 2 forward to the end/ });
    await expect(handBtn).toHaveAttribute('aria-checked', 'true');
    await expect(stepBtn).toHaveCount(0);
    await expect(page.locator('.badge.mode')).toHaveCount(0);
    // The arrow keys move between the two, as in any radio group.
    await handBtn.focus();
    await page.keyboard.press('ArrowRight');
    await expect(autoBtn).toHaveAttribute('aria-checked', 'true');
    await expect(autoBtn).toBeFocused();
    await expect(page.locator('.badge.mode')).toHaveText('Autotrack'); // on the video
    const boxes = await Promise.all([handBtn, autoBtn, stepBtn, allBtn].map(async (b) => (await b.boundingBox())!));
    for (const b of boxes) expect(b.height).toBeGreaterThanOrEqual(44);
    expect(Math.round(boxes[2]!.y)).toBe(Math.round(boxes[3]!.y));
    await stepBtn.click();
    await expect(page.getByText('Place the tracker first: tap the object on this frame.')).toBeVisible();
    await expect(page.getByText(/^Tap the object to place the tracker/)).toBeVisible();
    await handBtn.click();
    await expect(stepBtn).toHaveCount(0);
    await expect(page.getByText(/^Tap the object to place the tracker/)).toHaveCount(0);

    // AT-07: close straight after placing a mark; it is there on reopen.
    await page.getByRole('button', { name: /^ball, 6$/ }).click();
    await stage.focus();
    await page.keyboard.press('End');
    const last = await frame(page);
    await clickVideo(page, 0.7, 0.3);
    await page.reload();
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    await expect(page.getByRole('button', { name: /^ball, 7 · 53 gaps$/ })).toBeVisible(); // frames 6 to 58 are gaps now
    await stage.focus();
    await page.keyboard.press('End');
    expect(await frame(page)).toBe(last);
    await expect(page.getByRole('button', { name: new RegExp(`Mark for ball on frame ${last}`) })).toBeVisible();
  });

  test('rename a track from its chip; choose its colour and marker; Enter is Done', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openCounter(page);
    await clickVideo(page, 0.3, 0.5);
    const chip = page.getByRole('button', { name: /^Object 1, / });
    // Double-click: a small rename box; Enter keeps the name.
    await chip.dblclick();
    const box = page.getByRole('textbox', { name: 'Rename track' });
    await expect(box).toBeFocused();
    await box.fill('red ball');
    await box.press('Enter');
    await expect(page.getByRole('button', { name: /^red ball, / })).toBeVisible();
    // F2 on the chip; Cancel keeps it.
    await page.getByRole('button', { name: /^red ball, / }).press('F2');
    await expect(page.getByRole('textbox', { name: 'Rename track' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    // A long press (touch).
    const b = (await page.getByRole('button', { name: /^red ball, / }).boundingBox())!;
    const at = { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: b.x + 20, clientY: b.y + 10, bubbles: true };
    await page.getByRole('button', { name: /^red ball, / }).dispatchEvent('pointerdown', at);
    await page.waitForTimeout(650);
    await page.getByRole('button', { name: /^red ball, / }).dispatchEvent('pointerup', at);
    await expect(page.getByRole('textbox', { name: 'Rename track' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();

    // Colour and marker in the track options; each is one undo step. The sheet opens with focus on
    // its heading, not the name field, so a phone's keyboard does not cover it; Tab reaches the name.
    await page.getByRole('button', { name: 'Track options' }).click();
    await expect(page.getByRole('heading', { name: 'Track options' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
    await page.getByRole('radio', { name: 'Red' }).click();
    await expect(page.getByRole('radio', { name: 'Red' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', { name: 'Square' }).click();
    await expect(page.getByRole('radio', { name: 'Square' })).toHaveAttribute('aria-checked', 'true');
    // Enter in the name field is Done.
    const name = page.getByLabel('Name', { exact: true });
    await name.fill('ball');
    await name.press('Enter');
    await expect(page.getByRole('button', { name: /^ball, / })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Red' })).toHaveCount(0); // the sheet closed
    await page.getByRole('button', { name: /^Undo/ }).click(); // the name
    await page.getByRole('button', { name: /^Undo/ }).click(); // the marker
    await page.getByRole('button', { name: 'Track options' }).click();
    await expect(page.getByRole('radio', { name: 'Red' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: 'Square' })).toHaveAttribute('aria-checked', 'false');
  });

  test('a track can autotrack the centre of a rolling object: saved with the track, one undo step', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openCounter(page);
    await clickVideo(page, 0.3, 0.5);
    const options = page.getByRole('button', { name: 'Track options' });
    const centre = page.getByRole('checkbox', { name: 'Autotrack the centre of a rolling or spinning object' });
    await options.click();
    await expect(centre).not.toBeChecked();
    await expect(centre).toHaveAccessibleDescription(/stay at its middle/);
    await centre.check();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await options.click();
    await expect(centre).toBeChecked();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: /^Undo/ }).click();
    await options.click();
    await expect(centre).not.toBeChecked();
  });
});

