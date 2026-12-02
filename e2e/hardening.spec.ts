import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { a11yProblems, tabTo } from './support/a11y';
import { makeCounterMp4, chooseVideo } from './support/media';

/** Downloads, not a share sheet (headless browsers may offer one that never answers). */
const noShare = () => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });

async function save(page: Page, act: () => Promise<void>) {
  const [dl] = await Promise.all([page.waitForEvent('download'), act()]);
  return { name: dl.suggestedFilename(), bytes: readFileSync((await dl.path())!) };
}

const focused = (l: Locator) => () => l.evaluate((el) => el === document.activeElement || el.contains(document.activeElement));

test.describe('hardening (step 8)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('NFR-OFF-03: a first visit shows how much of the offline copy has downloaded, then Ready offline', async ({ page, context }) => {
    // Slow the sample clips (the service worker's own fetches) so the download is seen in progress.
    await context.route('**/sample-clips/*.mp4', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.setViewportSize({ width: 320, height: 640 }); // the narrowest phone (no sideways scroll)
    await page.goto('/');
    const chip = page.locator('header .badge');
    await expect(chip).toHaveText(/Getting ready.*\d{1,2}%/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(chip).toHaveText(/Ready offline|Installed/, { timeout: 30_000 });
    await expect(chip).not.toHaveText(/%/);
  });

  test('AT-01 / NFR-OFF: after one load, the whole workflow runs offline and nothing leaves the origin', async ({ page, context, baseURL }) => {
    await page.addInitScript(noShare);
    const outside: string[] = [];
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(baseURL!) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u);
    });
    await page.goto('/');
    // The service worker installs and precaches the app, then controls the page after a reload.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(page.getByText(/Ready offline|Works offline/i).first()).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await expect(page.getByRole('slider', { name: /Video/ })).toBeVisible();
    await expect(page.getByText(/Exact frame times/)).toBeVisible(); // the video worker loaded offline too

    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const box = (await page.locator('rect.surface').boundingBox())!;
    for (let i = 0; i < 6; i++) await page.mouse.click(box.x + box.width * (0.2 + 0.1 * i), box.y + box.height * (0.7 - 0.3 * Math.sin(i / 2)));
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await page.getByLabel('Model to fit').selectOption('quadratic');
    await expect(page.getByRole('region', { name: 'Fit results' })).toBeVisible();
    await page.getByRole('button', { name: /^6\. Export/ }).click();
    const csv = await save(page, () => page.getByRole('button', { name: 'Share or save' }).click());
    expect(csv.bytes.toString('utf8')).toContain('frame,t,x,y');
    const whole = await save(page, () => page.getByRole('button', { name: /Whole project/ }).click());
    expect(whole.bytes.length).toBeGreaterThan(mp4!.length);
    expect(outside).toEqual([]);
  });

  test('AT-09: the whole workflow by keyboard alone, and the accessibility check passes on every screen', async ({ page }) => {
    await page.addInitScript(noShare);
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    const problems: string[] = [];
    const check = async (where: string) => problems.push(...(await a11yProblems(page)).map((p) => `${where}: ${p}`));
    await check('Home');

    // New project: Tab to the New project button, Enter, then Tab to the video input and Enter.
    const newProject = page.getByRole('link', { name: 'New project' });
    await tabTo(page, focused(newProject));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'New project' })).toBeVisible();
    await check('New project');
    const fileInput = page.locator('input[type=file][accept^="video"]');
    await tabTo(page, focused(fileInput));
    // The input is reachable by Tab; Enter opens the system file picker on a real device. Headless
    // browsers do not always open it from a key press, so the file is set directly if they do not.
    const chooser = page.waitForEvent('filechooser', { timeout: 2000 }).catch(() => null);
    await page.keyboard.press('Enter');
    const fc = await chooser;
    if (fc) await fc.setFiles({ name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    else await fileInput.setInputFiles({ name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    // Focus moves to Create project; Enter makes the project.
    await expect(page.getByRole('button', { name: 'Create project from counter.mp4' })).toBeFocused();
    await page.keyboard.press('Enter');
    const video = page.getByRole('slider', { name: /Video/ });
    await expect(video).toBeVisible();
    await check('Clip');

    const go = async (step: RegExp) => {
      const b = page.getByRole('button', { name: step });
      await tabTo(page, focused(b));
      await page.keyboard.press('Enter');
      await expect(b).toHaveAttribute('aria-current', 'step');
    };
    // Clip: settings sheet by keyboard, closed with Escape.
    const chip = page.getByRole('button', { name: /Change clip settings/ });
    await tabTo(page, focused(chip));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await check('Clip settings');
    await page.keyboard.press('Escape');

    // Scale: move a stick end with the arrow keys, type the length.
    await go(/^2\. Scale/);
    await tabTo(page, focused(page.getByRole('button', { name: /Stick end 2/ })));
    await page.keyboard.press('Shift+ArrowRight');
    const length = page.getByLabel('Length');
    await tabTo(page, focused(length));
    await page.keyboard.press('Control+A');
    await page.keyboard.type('0.5');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/Scale: [\d.]+ px per m/)).toBeVisible();
    await check('Scale');

    // Axes: turn by a degree with the + button.
    await go(/^3\. Axes/);
    await tabTo(page, focused(page.getByRole('button', { name: 'Turn 1° anticlockwise' })));
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Angle of +x (degrees, anticlockwise)')).toHaveValue('1.0');
    await check('Axes');

    // Track: the keyboard cursor places five marks (UX-07).
    await go(/^4\. Track/);
    await tabTo(page, focused(page.getByRole('button', { name: /Mark cursor/ })));
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('Enter');
    }
    await expect(page.getByRole('button', { name: /^Object 1, 5$/ })).toBeVisible();
    await check('Track');
    const options = page.getByRole('button', { name: /Track options/ });
    await tabTo(page, focused(options));
    await page.keyboard.press('Enter');
    await check('Track options');
    await page.keyboard.press('Escape');

    // Analyse: pick a model from the dropdown, step through points, open a point.
    await go(/^5\. Analyse/);
    const model = page.getByLabel('Model to fit');
    await tabTo(page, focused(model));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(model).toHaveValue('quadratic');
    await expect(page.getByRole('region', { name: 'Fit results' })).toBeVisible();
    const graph = page.getByRole('slider', { name: /Graph of/ });
    await tabTo(page, focused(graph));
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'Selected point' })).toBeVisible();
    // Zoom by keyboard: the + key on the graph, and the Reset view button (FR-ANL-04).
    await graph.focus();
    await page.keyboard.press('+');
    const resetView = page.getByRole('button', { name: 'Reset view' });
    await expect(resetView).toBeEnabled();
    await check('Analyse graph');
    await tabTo(page, focused(resetView));
    await page.keyboard.press('Enter');
    await expect(resetView).toBeDisabled();
    const tableTab = page.getByRole('tab', { name: 'Table' });
    await tabTo(page, focused(tableTab));
    await page.keyboard.press('Enter');
    await check('Analyse table');

    // Export: the CSV by keyboard.
    await go(/^6\. Export/);
    await check('Export');
    const share = page.getByRole('button', { name: 'Share or save' });
    await tabTo(page, focused(share));
    const csv = await save(page, () => page.keyboard.press('Enter'));
    expect(csv.name).toBe('counter.csv');

    // Dark and high-contrast themes: same structure, checked too.
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await check('Export (dark)');
    expect(problems).toEqual([]);
  });

  test('the app runs under the production content security policy with no violations', async ({ page }) => {
    // Apply the real headers from public/_headers to every page and script response.
    const headers = readFileSync('public/_headers', 'utf8');
    const csp = /Content-Security-Policy:\s*(.+)/.exec(headers)![1]!.trim();
    await page.route('**/*', async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': csp } });
    });
    await page.addInitScript(() => {
      (window as unknown as { cspViolations: string[] }).cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) =>
        (window as unknown as { cspViolations: string[] }).cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`),
      );
    });
    await page.addInitScript(noShare);
    await page.goto('/');
    const mp4 = await makeCounterMp4(page);
    test.skip(mp4 === null, 'This browser cannot encode H.264');
    await chooseVideo(page, { name: 'counter.mp4', mimeType: 'video/mp4', buffer: mp4! });
    await expect(page.getByText(/Exact frame times/)).toBeVisible();
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const box = (await page.locator('rect.surface').boundingBox())!;
    for (let i = 0; i < 5; i++) await page.mouse.click(box.x + box.width * (0.2 + 0.1 * i), box.y + box.height * 0.5);
    await page.getByRole('button', { name: /^5\. Analyse/ }).click();
    await page.getByLabel('Model to fit').selectOption('linear');
    await page.getByRole('button', { name: /^6\. Export/ }).click();
    const png = await save(page, () => page.getByRole('button', { name: 'PNG', exact: true }).click());
    expect(png.bytes.subarray(1, 4).toString()).toBe('PNG');
    await save(page, () => page.getByRole('button', { name: /This frame/ }).click());
    expect(await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations)).toEqual([]);
  });

  test('AT-12 (emulated): start, first frame, 1080p frame steps and mark latency are within target', async ({ page }) => {
    // Timing depends on how busy the machine is, so this runs only on request and alone:
    // KINEMAT_PERF=1 npx playwright test -g AT-12 --workers=1
    test.skip(!process.env.KINEMAT_PERF, 'performance run: set KINEMAT_PERF=1 and use --workers=1');
    await page.goto('/?diag=1');
    await expect(page.getByLabel('Performance readout')).toBeVisible();
    const readStart = () => page.evaluate(() => (window as unknown as { kinematDiag: { startMs: number } }).kinematDiag.startMs);
    await expect.poll(readStart).toBeGreaterThan(0);
    const startMs = await readStart();
    console.log(`start ${Math.round(startMs)} ms`);
    expect(startMs).toBeLessThan(3000); // NFR-PERF-04

    const mp4 = await makeCounterMp4(page, { width: 1920, height: 1080, frames: 90, gop: 30, block: 64, rowY: 500 });
    test.skip(mp4 === null, 'This browser cannot encode 1080p H.264');
    await chooseVideo(page, { name: 'hd.mp4', mimeType: 'video/mp4', buffer: mp4! });
    const video = page.getByRole('slider', { name: /Video/ });
    await expect(video).toBeVisible();
    const d = () => page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { kinematDiag: unknown }).kinematDiag)) as { firstFrameMs: number; stepsMs: number[]; marksMs: number[] });
    await expect.poll(async () => (await d()).firstFrameMs).toBeGreaterThan(0);
    expect((await d()).firstFrameMs).toBeLessThan(5000); // NFR-PERF-05

    // NFR-PERF-01: step one frame at a time at a student's pace (a held step button repeats every
    // 80 ms), 40 steps forwards then 40 backwards, each timed from the key press to the frame painted.
    await video.focus();
    const stepRun = async (key: string) => {
      const before = (await d()).stepsMs.length;
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press(key);
        await page.waitForTimeout(80);
      }
      await expect.poll(async () => (await d()).stepsMs.length).toBeGreaterThanOrEqual(before + 30);
      return (await d()).stepsMs.slice(before);
    };
    const p95 = (v: number[]) => [...v].sort((a, b) => a - b)[Math.ceil(0.95 * v.length) - 1]!;
    const fwd = await stepRun('ArrowRight');
    const back = await stepRun('ArrowLeft');
    console.log(`1080p step p95 forwards ${p95(fwd)} ms, backwards ${p95(back)} ms`);
    // The 100 ms target is for the reference Chromebook (AT-12, measured there with ?diag=1; 1080p
    // H.264 is decoded in software there too, see DECISIONS). This PC decodes 1080p in software, often alongside other tests, so this only
    // guards against regressions with a generous bound.
    expect(p95(fwd)).toBeLessThan(250);
    expect(p95(back)).toBeLessThan(250);

    // Marks appear within 50 ms of the tap (NFR-PERF-02).
    await page.getByRole('button', { name: /^4\. Track/ }).click();
    const box = (await page.locator('rect.surface').boundingBox())!;
    for (let i = 0; i < 12; i++) {
      await page.mouse.click(box.x + box.width * (0.1 + 0.07 * i), box.y + box.height * 0.5);
      await page.waitForTimeout(60);
    }
    await expect.poll(async () => (await d()).marksMs.length).toBeGreaterThanOrEqual(12);
    const marks = [...(await d()).marksMs].sort((a, b) => a - b);
    console.log(`mark p95 ${marks[Math.ceil(0.95 * marks.length) - 1]} ms`);
    expect(marks[Math.ceil(0.95 * marks.length) - 1]!).toBeLessThan(50);
  });
});
