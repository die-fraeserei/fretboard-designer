import { expect, test } from '@playwright/test';

test('CAM tab shows the toolpaths of both setups', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));

  await page.goto('./');
  await page.getByLabel('Instrument type', { exact: true }).selectOption('steel');
  await page.getByRole('tab', { name: 'CAM' }).click();

  const view = page.getByTestId('cam-view');
  await expect(view).toHaveAttribute('data-ready', 'true');
  await expect(view.locator('canvas')).toBeVisible();
  const slider = page.getByRole('slider', { name: 'Toolpath progress' });
  const total = Number(await slider.getAttribute('max'));
  expect(total).toBeGreaterThan(50);
  await expect(view).toHaveAttribute('data-segments', String(total));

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

  // Frontside: the fret slot program with 20 slots.
  await page.getByRole('radio', { name: 'Frontside (F1–F6)' }).check();
  await expect(listing.getByText('(Fret 20)')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Statistics' }).click();
  await expect(page.getByRole('table', { name: 'Statistics' })).toContainText('F2 Fret Slots');
  expect(errors).toEqual([]);
});
