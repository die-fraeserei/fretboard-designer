import { expect, test, type Page } from '@playwright/test';

/** Opens the collapsible "Fret slots" section of the parameter panel (collapsed by default). */
async function openFretSlots(page: Page) {
  const section = page.getByTestId('section-slots');
  if ((await section.getAttribute('open')) === null) await section.locator('summary').click();
}

/** Picks the display unit in the header menu. */
async function pickUnit(page: Page, name: string) {
  await page.getByRole('button', { name: /^Units: / }).click();
  await page.getByRole('menuitemradio', { name }).click();
}

test('selecting a preset updates form, drawing and dimensions', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('fret-slot')).toHaveCount(19);

  await page.getByLabel('Instrument type').selectOption('steel');
  await expect(page.getByTestId('fret-slot')).toHaveCount(20);
  await expect(page.getByLabel('Radius at nut')).toHaveValue('406.5');

  // The measures are in the Dimensions tab (iteration 12), the third of four tabs.
  await expect(page.getByRole('tab')).toHaveText(['Top view', '3D view', 'Dimensions', 'CAM']);
  await page.getByRole('tab', { name: 'Dimensions' }).click();
  await expect(page.getByTestId('board-length')).toHaveText('456.84 mm');
  await expect(page.getByTestId('max-crown')).toHaveText('6.04 mm');
  await expect(page.getByTestId('fret-table').getByRole('row')).toHaveCount(21);
});

test('editing parameters, validation and units', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Number of frets').fill('22');
  await expect(page.getByTestId('fret-slot')).toHaveCount(22);
  await expect(page.getByText('Modified from preset')).toBeVisible();

  await openFretSlots(page);
  await page.getByLabel('Fret slot depth').fill('7');
  await expect(page.getByLabel('Fret slot depth')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('invalid-design')).toBeVisible();
  await page.getByLabel('Fret slot depth').fill('2.5');
  await expect(page.getByTestId('top-view')).toBeVisible();

  await pickUnit(page, 'inch');
  await expect(page.getByLabel('Scale length')).toHaveValue('25.5906');
  await expect(page.getByTestId('dim-width-nut')).toHaveText('2.047 in');
});

test('design and unit survive a reload', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Instrument type').selectOption('steel');
  await page.getByLabel('Scale length').fill('628');
  await pickUnit(page, 'inch');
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
  await openFretSlots(page);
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
  await expect(
    page.getByRole('status').filter({ hasText: 'Link copied to clipboard.' }),
  ).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toBe(page.url());
});

test('hovering a fret in the top view shows its measures', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Instrument type').selectOption('steel');
  const fret12 = page.getByTestId('fret-hit').nth(11);
  await fret12.hover();
  const card = page.getByRole('tooltip');
  await expect(card).toContainText('Fret 12');
  await expect(card).toContainText('322.50 mm');
  await expect(card).toContainText('406.50 mm');
  // The card stays inside the view.
  const view = (await page.getByTestId('top-view').boundingBox())!;
  const box = (await card.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(view.x);
  expect(box.x + box.width).toBeLessThanOrEqual(view.x + view.width);
  await page.mouse.move(0, 0);
  await expect(card).toBeHidden();
});
