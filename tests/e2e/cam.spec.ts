import { expect, test } from '@playwright/test';

test('CAM tab shows the toolpaths of both setups', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));

  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await page.getByRole('tab', { name: 'CAM' }).click();

  const view = page.getByTestId('cam-view');
  await expect(view).toHaveAttribute('data-ready', 'true');
  await expect(view.locator('canvas')).toBeVisible();
  const total = Number(await view.getAttribute('data-total-segments'));
  expect(total).toBeGreaterThan(50);
  await expect(view).toHaveAttribute('data-segments', String(total));

  // The scrubber runs over the machining time: halfway draws part of the toolpath.
  const slider = page.getByRole('slider', { name: 'Toolpath progress' });
  const seconds = Number(await slider.getAttribute('max'));
  await slider.fill(String(seconds / 2));
  const half = Number(await view.getAttribute('data-segments'));
  expect(half).toBeGreaterThan(0);
  expect(half).toBeLessThan(total);

  // Playing at 500× advances the machining time.
  await page.getByRole('button', { name: 'Back to start' }).click();
  await page.getByLabel('Playback speed').selectOption('500');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByTestId('cam-time')).not.toHaveText(/^0:00 \//);
  await page.getByRole('button', { name: 'Pause' }).click();

  // Scrub to the start: nothing drawn; the listing highlights nothing.
  await page.getByRole('button', { name: 'Back to start' }).click();
  await expect(view).toHaveAttribute('data-segments', '0');

  // Click a G-code line: the toolpath is drawn up to that line.
  const listing = page.getByRole('list', { name: 'G-code (mm)' });
  await listing.locator('li', { hasText: /T1 M6$/ }).click();
  const drawn = Number(await view.getAttribute('data-segments'));
  expect(drawn).toBeGreaterThan(0);
  expect(drawn).toBeLessThan(total);
  await expect(listing.locator('[aria-current="true"]')).toHaveText(/T1 M6$/);

  // Clearing an operation takes it out of the simulation: fewer segments, less time.
  await page.getByRole('button', { name: 'To the end' }).click();
  await page.getByRole('checkbox', { name: /B1 Planer/ }).uncheck();
  await expect
    .poll(async () => Number(await view.getAttribute('data-total-segments')))
    .toBeLessThan(total);
  expect(Number(await slider.getAttribute('max'))).toBeLessThan(seconds);

  // Frontside: the fret slot program with 20 slots.
  await page.getByRole('radio', { name: 'Frontside (F1–F7)' }).check();
  await expect(listing.getByText('(Fret 20)')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Statistics' }).click();
  await expect(page.getByRole('table', { name: 'Statistics' })).toContainText('F2 Fret Slots');
  expect(errors).toEqual([]);
});
