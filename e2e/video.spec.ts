import { expect, test } from '@playwright/test';
import { COUNTER, makeCounterMp4, makeWebm, shownFrameNumber, chooseVideo } from './support/media';

test.describe('video layer', () => {
  // WebCodecs encoding (to build the clip) and OPFS are exercised in Chromium; other engines
  // need real-device checks (AT-02, AT-13).
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('WebCodecs path shows the frame that matches the counter on every frame (AT-02)', async ({ page }) => {
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');

    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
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
    await chooseVideo(page, { name: 'clip.webm', mimeType: 'video/webm', buffer: webm });
    const stage = page.getByRole('slider', { name: /Video/ });
    await expect(stage).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Frame timing approximate')).toBeVisible();
    await page.getByRole('button', { name: 'Next frame' }).click();
    await expect(stage).toHaveAttribute('aria-valuenow', '1');
  });

  test('a file that is not a video gets a plain message, not a blank frame (AT-11)', async ({ page }) => {
    await page.goto('/');
    await chooseVideo(page, { name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('definitely not a video') });
    await expect(page.getByText(/cannot play this video/)).toBeVisible();
  });
});

test.describe('Clip step', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('sets start and end, slow-motion rate, saves, and repeats a held step button', async ({ page }) => {
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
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

    // Moving an end past the current frame drags the frame along (by handle, button or typing).
    await stage.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight'); // frame 10
    const startHandle = page.getByRole('slider', { name: 'Clip start' });
    await startHandle.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight'); // start 5 -> 15
    await expect(stage).toHaveAttribute('aria-valuenow', '15');
    const endHandle = page.getByRole('slider', { name: 'Clip end' });
    await endHandle.fill('40'); // end 50 -> 40, playhead at 15 stays
    await expect(stage).toHaveAttribute('aria-valuenow', '15');
    await stage.focus();
    await page.keyboard.press('End'); // frame 59, past the end
    await page.getByRole('button', { name: /Change clip settings/ }).click();
    await page.getByRole('textbox', { name: 'End frame', exact: true }).fill('30');
    await page.getByRole('textbox', { name: 'End frame', exact: true }).press('Enter');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(stage).toHaveAttribute('aria-valuenow', '30');
    // Within the clip, moving an end leaves the frame where it is.
    await startHandle.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(stage).toHaveAttribute('aria-valuenow', '30');
    await page.getByRole('button', { name: /Clip frames 14 to 30/ }).waitFor();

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

test.describe('Scale and Axes steps', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('a 16:9 video is as wide on Scale, Axes and Track (with their hints) as on Clip, on a 412 px phone, and every step still fits', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await expect(page.getByRole('slider', { name: /Video/ })).toBeVisible();
    // The picture's drawn width: the canvas fills the stage and keeps the frame's shape (contain).
    const pictureWidth = () =>
      page.locator('.frame canvas').evaluate((c: HTMLCanvasElement) => {
        const r = c.getBoundingClientRect();
        return Math.min(r.width, (r.height * c.width) / c.height);
      });
    // The whole step fits the window: nothing to scroll to.
    const fits = () => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight);
    const steps = [['2. Scale', 'Drag the ends onto something'], ['3. Axes', 'Drag the origin onto a point'], ['4. Track', 'Tap the object']] as const;
    const go = async ([step, hint]: (typeof steps)[number]) => {
      await page.getByRole('button', { name: new RegExp(`^${step.replace('.', '\\.')}`) }).click();
      await expect(page.getByText(new RegExp(`^${hint}`))).toBeVisible();
    };
    const clipWidth = await pictureWidth();
    expect(clipWidth).toBeGreaterThan(405);
    for (const s of steps) {
      await go(s);
      expect(await pictureWidth()).toBeCloseTo(clipWidth, 0);
      expect(await fits()).toBe(true);
    }
    // Elsewhere the video only takes room the step leaves over: every step either fits the window or
    // shows the video no taller than it was before (208 px), in any window and text size, and with
    // the autotracker's extra controls and longer hint.
    const stageH = () => page.locator('.stage').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    const sizes = [[360, 670], [390, 664], [412, 680], [412, 700], [412, 760]] as const;
    const noWorse = async (what: string, fitsDesign = true) => {
      for (const [w, h] of sizes) {
        await page.setViewportSize({ width: w, height: h });
        const [ok, sh] = [await fits(), await stageH()];
        expect(ok || sh === 208, `${what} at ${w} x ${h}: fits ${ok}, video ${sh} px`).toBe(true);
        if (w === 360) {
          expect(sh, `${what} at 360 x ${h}`).toBe(208); // as before at the design size
          if (fitsDesign) expect(ok, `${what} fits 360 x ${h}`).toBe(true);
        }
      }
    };
    for (const s of steps) {
      await go(s);
      await noWorse(s[0]);
    }
    await page.getByRole('button', { name: /^Autotrack/ }).click();
    const fb = (await page.locator('.frame canvas').boundingBox())!;
    await page.mouse.click(fb.x + fb.width / 2, fb.y + fb.height / 2);
    await expect(page.getByText(/^Fit the box to the object/)).toBeVisible();
    await noWorse('Track with the tracker placed', false); // its extra rows never fitted 360 x 670
    await page.setViewportSize({ width: 412, height: 915 });
    expect(await pictureWidth()).toBeCloseTo(clipWidth, 0); // full width where there is room
    expect(await fits()).toBe(true);
    await page.evaluate(() => localStorage.setItem('kinemat.textSize', 'larger'));
    await page.reload();
    for (const s of steps) {
      await go(s);
      await noWorse(`${s[0]}, Larger text`, false); // Larger text never fitted 360 x 670
    }
  });

  test('sets the stick, length and axes by keyboard and drag, saves, and fits a phone', async ({ page }) => {
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await expect(page.getByRole('slider', { name: /Video/ })).toBeVisible();

    // Scale: the draft stick spans 40 % of the 320 px frame, but nothing is set until it changes.
    await page.getByRole('button', { name: /^2\. Scale/ }).click();
    await expect(page.getByText('Drag the ends onto something of known length')).toBeVisible();
    await expect(page.getByText('Scale not set yet')).toBeVisible();
    await page.getByLabel('Length').fill('2');
    await page.getByLabel('Length').press('Enter');
    await expect(page.getByText('Scale not set yet')).toBeVisible(); // typing a length alone sets nothing
    await expect(page.getByRole('button', { name: /^2\. Scale, done/ })).toHaveCount(0);
    await page.getByLabel('Length').fill('1');
    await page.getByLabel('Length').press('Enter');
    await expect(page.getByText('Put the stick the same distance from the camera')).toBeVisible();
    const endB = page.getByRole('button', { name: /Stick end 2/ });
    await endB.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(page.getByText('Scale: 148 px per m. Results are in m.')).toBeVisible(); // 128 + 20 px for 1 m
    // The arrow keys moved the stick end, not the frame.
    await expect(page.getByRole('slider', { name: /Video/ })).toHaveAttribute('aria-valuenow', '0');

    await page.getByLabel('Length').fill('50');
    await page.getByLabel('Length').press('Enter');
    await page.getByLabel('Unit').selectOption('cm');
    // Results stay in the stick's unit: 148 px for 50 cm.
    await expect(page.getByText('Scale: 2.96 px per cm. Results are in cm.')).toBeVisible();
    await expect(page.getByText('50 cm', { exact: true })).toBeVisible(); // the label on the video

    // Dragging an end changes the scale too.
    const endA = page.getByRole('button', { name: /Stick end 1/ });
    const a = (await endA.boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 - 30, a.y + a.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByText('Scale: 2.96 px per cm')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^2\. Scale, done/ })).toBeVisible();

    // Other: a unit the student names. px is refused; until a name is given the old unit stays.
    await page.getByLabel('Unit', { exact: true }).selectOption({ label: 'Other…' });
    await expect(page.getByText('Type a unit name. Until then the scale stays in cm.')).toBeVisible();
    const unitName = page.getByLabel('Unit name');
    await expect(unitName).not.toBeFocused(); // focus never jumps out of the list
    await unitName.fill('px');
    await unitName.press('Enter');
    await expect(page.getByText('Use letters and spaces (up to 16), starting with a letter, and not px or s.')).toBeVisible();
    await unitName.fill('tiles');
    await unitName.press('Enter');
    await expect(page.getByText(/^Scale: [\d.]+ px per tiles\. Results are in tiles\.$/)).toBeVisible();
    await expect(page.getByText('50 tiles', { exact: true })).toBeVisible();
    await page.getByLabel('Unit', { exact: true }).selectOption('cm');
    await expect(page.getByLabel('Unit name')).toHaveCount(0);

    await page.setViewportSize({ width: 360, height: 670 });
    const fits = (sel: string) =>
      page.evaluate((s) => ({
        overflowsX: document.documentElement.scrollWidth > window.innerWidth,
        bottom: document.querySelector(s)!.getBoundingClientRect().bottom,
        height: window.innerHeight,
      }), sel);
    let fit = await fits('aside');
    expect(fit.overflowsX).toBe(false);
    expect(fit.bottom).toBeLessThanOrEqual(fit.height);

    // Axes: snap starts off (FR-CAL-02: on request). + turns 1 degree, or to the next 5 with snap on;
    // a typed angle is kept as typed.
    await page.getByRole('button', { name: /^3\. Axes/ }).click();
    await expect(page.getByText(/^Drag the origin onto a point\. Drag the round handle along the x axis/)).toBeVisible();
    const angle = page.getByLabel('Angle of +x (degrees, anticlockwise)');
    await expect(angle).toHaveValue('0.0');
    await page.getByRole('button', { name: 'Turn 1° anticlockwise' }).click();
    await expect(angle).toHaveValue('1.0');
    await page.getByLabel('Snap to 5°').check();
    await page.getByRole('button', { name: 'Turn 5° anticlockwise' }).click();
    await expect(angle).toHaveValue('5.0');
    await page.getByRole('button', { name: 'Turn 5° clockwise' }).click();
    await expect(angle).toHaveValue('0.0');

    // The round handle stays where it is dropped along the axis, so the origin and the handle can
    // sit on two points of a line in the frame and the axis runs through both.
    await page.getByLabel('Snap to 5°').uncheck();
    const centre = async (name: RegExp) => {
      const b = (await page.getByRole('button', { name }).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const o = await centre(/^Origin/);
    for (const [dx, dy] of [[100, -40], [55, -22]] as const) {
      const k = await centre(/^Axis angle/);
      await page.mouse.move(k.x, k.y);
      await page.mouse.down();
      await page.mouse.move(o.x + dx, o.y + dy, { steps: 8 });
      await page.mouse.up();
      expect(Number(await angle.inputValue())).toBeCloseTo((Math.atan2(40, 100) * 180) / Math.PI, 0);
      const now = await centre(/^Axis angle/);
      expect(Math.abs(now.x - (o.x + dx))).toBeLessThan(3);
      expect(Math.abs(now.y - (o.y + dy))).toBeLessThan(3);
    }
    await angle.fill('-32.5');
    await angle.press('Enter');
    await expect(angle).toHaveValue('-32.5');
    await expect(page.getByRole('button', { name: /Axis angle -32\.5 degrees/ })).toBeVisible();

    // The origin moves by keyboard; the grid draws lines.
    const origin = page.getByRole('button', { name: /^Origin/ });
    const before = (await origin.boundingBox())!;
    await origin.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowUp');
    const after = (await origin.boundingBox())!;
    expect(after.y).toBeLessThan(before.y - 10);
    await page.getByLabel('Show grid').check();
    expect(await page.locator('svg g[stroke-opacity] line').count()).toBeGreaterThan(4);

    fit = await fits('label.chk');
    expect(fit.overflowsX).toBe(false);
    expect(fit.bottom).toBeLessThanOrEqual(fit.height);

    // Everything was autosaved.
    await page.waitForTimeout(800);
    await page.reload();
    await page.getByRole('button', { name: /^3\. Axes, done/ }).click();
    await expect(page.getByLabel('Angle of +x (degrees, anticlockwise)')).toHaveValue('-32.5');
    await expect(page.getByLabel('Show grid')).toBeChecked();
    await page.getByRole('button', { name: /^2\. Scale, done/ }).click();
    await expect(page.getByLabel('Unit')).toHaveValue('cm');
    await expect(page.getByLabel('Length')).toHaveValue('50');
  });
});
