import { expect, test, type Page } from '@playwright/test';
import { withAdvancedParameters } from './advanced';

test.beforeEach(({ page }) => withAdvancedParameters(page));

/** Share of canvas pixels that look like the board's wood colour (#6b4226, shaded). */
async function woodPixelRatio(page: Page): Promise<number> {
  return page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>('[data-testid="view-3d"] canvas')!;
    const c = document.createElement('canvas');
    c.width = gl.width;
    c.height = gl.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(gl, 0, 0);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    let wood = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      // Brownish: red dominates, then green, then blue, and not too bright.
      if (r > g && g > b && r - b > 30 && r < 220) wood++;
    }
    return wood / (data.length / 4);
  });
}

test('3D view renders the fretboard with WebGL', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));

  await page.goto('./');
  await page.getByRole('tab', { name: '3D view' }).click();
  const view = page.getByTestId('view-3d');
  await expect(view).toHaveAttribute('data-ready', 'true');
  await expect(view.locator('canvas')).toBeVisible();
  expect(Number(await view.getAttribute('data-triangles'))).toBeGreaterThan(1000);

  // Wait until the board is actually drawn, then check that a meaningful part of the image is wood.
  await expect.poll(() => woodPixelRatio(page), { timeout: 10_000 }).toBeGreaterThan(0.05);
  expect(errors).toEqual([]);
});

/** The rendered image of a canvas, to compare camera positions. */
async function snapshot(page: Page, testId: string): Promise<string> {
  return page.evaluate(
    (id) => document.querySelector<HTMLCanvasElement>(`[data-testid="${id}"] canvas`)!.toDataURL(),
    testId,
  );
}

for (const [tab, testId] of [
  ['3D view', 'view-3d'],
  ['CAM', 'cam-view'],
] as const) {
  test(`reset view puts the camera of the ${tab} back`, async ({ page }) => {
    await page.goto('./');
    await page.getByRole('tab', { name: tab }).click();
    const view = page.getByTestId(testId);
    await expect(view).toHaveAttribute('data-ready', 'true');
    // Wait until the first image is stable.
    let start = '';
    await expect
      .poll(async () => {
        const now = await snapshot(page, testId);
        const same = now === start;
        start = now;
        return same;
      })
      .toBe(true);

    const box = (await view.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2 + 40, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => snapshot(page, testId)).not.toBe(start);

    await page.getByRole('button', { name: 'Reset view' }).click();
    await expect.poll(() => snapshot(page, testId)).toBe(start);
  });
}

test('3D view follows parameter changes', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('tab', { name: '3D view' }).click();
  const view = page.getByTestId('view-3d');
  await expect(view).toHaveAttribute('data-ready', 'true');
  const before = Number(await view.getAttribute('data-triangles'));

  await page.getByTestId('section-slots').locator('summary').click();
  await page.getByLabel('Blind binding', { exact: true }).check();
  await expect
    .poll(async () => Number(await view.getAttribute('data-triangles')))
    .toBeGreaterThan(before);
});

test('switching back to the top view keeps the design', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('tab', { name: '3D view' }).click();
  await expect(page.getByTestId('view-3d')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('tab', { name: 'Top view' }).click();
  await expect(page.getByTestId('fret-slot')).toHaveCount(19);
});
