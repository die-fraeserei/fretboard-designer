import { expect, test } from '@playwright/test';

test('selecting a preset updates form, drawing and dimensions', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('fret-slot')).toHaveCount(19);
  await expect(page.getByTestId('board-length')).toHaveText('448.09 mm');

  await page.getByLabel('Instrument type').selectOption('steel');
  await expect(page.getByTestId('fret-slot')).toHaveCount(20);
  await expect(page.getByLabel('Radius at nut')).toHaveValue('406.5');
  await expect(page.getByTestId('max-crown')).toHaveText('6.04 mm');
});

test('editing parameters, validation and units', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Number of frets').fill('22');
  await expect(page.getByTestId('fret-slot')).toHaveCount(22);
  await expect(page.getByText('Modified from preset.')).toBeVisible();

  await page.getByLabel('Fret slot depth').fill('7');
  await expect(page.getByLabel('Fret slot depth')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('invalid-design')).toBeVisible();
  await page.getByLabel('Fret slot depth').fill('2.5');
  await expect(page.getByTestId('top-view')).toBeVisible();

  await page
    .getByRole('group', { name: 'Units', exact: true })
    .getByRole('radio', { name: 'inch' })
    .check();
  await expect(page.getByLabel('Scale length')).toHaveValue('25.5906');
  await expect(page.getByTestId('dim-width-nut')).toHaveText('2.047 in');
});

test('design and unit survive a reload', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Instrument type').selectOption('steel');
  await page.getByLabel('Scale length').fill('628');
  await page
    .getByRole('group', { name: 'Units', exact: true })
    .getByRole('radio', { name: 'inch' })
    .check();
  await page.reload();
  await expect(page.getByLabel('Instrument type')).toHaveValue('steel');
  await expect(page.getByLabel('Scale length')).toHaveValue('24.7244');
});

test('share link reproduces the design in a fresh browser context', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('./');
  await page.getByLabel('Instrument type').selectOption('steel');
  await page.getByLabel('Number of frets').fill('24');
  await page.getByLabel('Blind binding', { exact: true }).check();
  const shared = page.url();
  expect(shared).toContain('#design=');

  const fresh = await browser.newContext({ baseURL });
  const other = await fresh.newPage();
  await other.goto(shared);
  await expect(other.getByTestId('fret-slot')).toHaveCount(24);
  await expect(other.getByLabel('Blind binding width')).toHaveValue('2');
  await fresh.close();
});

test('copy share link puts the current URL on the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./');
  await page.getByRole('button', { name: 'Copy share link' }).click();
  await expect(page.getByText('Link copied to clipboard.')).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toBe(page.url());
});
