import { expect, test, type Page } from '@playwright/test';
import { withAdvancedParameters } from './advanced';

test.beforeEach(({ page }) => withAdvancedParameters(page));

/** Opens a collapsible section of the parameter panel (some are collapsed by default). */
async function openSection(page: Page, id: string) {
  const section = page.getByTestId(`section-${id}`);
  if ((await section.getAttribute('open')) === null) await section.locator('summary').click();
}

/** Opens the "Fret slots" section (collapsed by default). */
const openFretSlots = (page: Page) => openSection(page, 'slots');

/** Picks the display unit in the header menu. */
async function pickUnit(page: Page, name: string) {
  await page.getByRole('button', { name: /^Units: / }).click();
  await page.getByRole('menuitemradio', { name }).click();
}

test('selecting a preset updates form, drawing and dimensions', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('fret-slot')).toHaveCount(19);

  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await expect(page.getByTestId('fret-slot')).toHaveCount(20);
  await expect(page.getByLabel('Radius at nut', { exact: true })).toHaveValue('406.5');

  // The measures are in the Dimensions tab (iteration 12), the third of four tabs.
  await expect(page.getByRole('tab')).toHaveText(['Top view', '3D view', 'Dimensions', 'CAM']);
  await page.getByRole('tab', { name: 'Dimensions' }).click();
  await expect(page.getByTestId('board-length')).toHaveText('456.84 mm');
  await expect(page.getByTestId('max-crown')).toHaveText('6.04 mm');
  await expect(page.getByTestId('fret-table').getByRole('row')).toHaveCount(21);
});

test('editing parameters, validation and units', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Number of frets', { exact: true }).fill('22');
  await expect(page.getByTestId('fret-slot')).toHaveCount(22);
  await expect(page.getByText('Modified from preset')).toBeVisible();

  await openFretSlots(page);
  await page.getByLabel('Fret slot depth', { exact: true }).fill('7');
  await expect(page.getByLabel('Fret slot depth', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByTestId('invalid-design')).toBeVisible();
  await page.getByLabel('Fret slot depth', { exact: true }).fill('2.5');
  await expect(page.getByTestId('top-view')).toBeVisible();

  await pickUnit(page, 'inch');
  await expect(page.getByLabel('Scale length', { exact: true })).toHaveValue('25.5906');
  await expect(page.getByTestId('dim-width-nut')).toHaveText('2.047');
});

test('design and unit survive a reload', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await page.getByLabel('Scale length', { exact: true }).fill('628');
  await pickUnit(page, 'inch');
  await page.reload();
  await expect(page.getByLabel('Fretboard type', { exact: true })).toHaveValue('steel');
  await expect(page.getByLabel('Scale length', { exact: true })).toHaveValue('24.7244');
});

test('share link reproduces the design in a fresh browser context', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await page.getByLabel('Number of frets', { exact: true }).fill('24');
  await openFretSlots(page);
  await page.getByLabel('Blind binding', { exact: true }).check();
  const shared = page.url();
  expect(shared).toContain('#design=');

  const fresh = await browser.newContext({ baseURL });
  const other = await fresh.newPage();
  await withAdvancedParameters(other);
  await other.goto(shared);
  await expect(other.getByTestId('fret-slot')).toHaveCount(24);
  await expect(other.getByLabel('Blind binding width', { exact: true })).toHaveValue('2');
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
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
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

test('the help button of a parameter shows its illustrated help card', async ({ page }) => {
  await page.goto('./');
  const help = page.getByRole('button', { name: 'Help: Scale length' });
  const card = page.getByRole('tooltip');

  await help.hover();
  await expect(card).toBeVisible();
  await expect(card).toContainText('Vibrating string length from the nut to the bridge saddle.');
  await expect(card.getByRole('img', { name: 'Scale length' })).toBeVisible();
  // The card sits next to the button and stays on screen.
  const [b, c] = [await help.boundingBox(), await card.boundingBox()];
  expect(c!.x).toBeGreaterThan(b!.x + b!.width);
  expect(c!.x + c!.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  await page.mouse.move(0, 0);
  await expect(card).toBeHidden();

  await help.click();
  await page.mouse.move(0, 0);
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});

test('choosing a string count and set changes the strings in the top view', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await page.getByLabel('Width from', { exact: true }).selectOption('strings');
  await expect(page.getByLabel('Spread at nut', { exact: true })).toHaveValue('35');
  await expect(page.getByTestId('string')).toHaveCount(6);
  const set = page.getByLabel('String set', { exact: true });
  await expect(set).toHaveValue('acoustic-12-53');

  await page.getByLabel('Number of strings', { exact: true }).fill('7');
  await expect(page.getByTestId('string')).toHaveCount(7);
  await expect(set).toHaveValue('electric-7-10-59');
  await expect(page.getByLabel('String 7', { exact: true })).toHaveValue('1.499');

  // The set menu lists only the sets for the current string count.
  await expect(set.locator('option[value="electric-10-46"]')).toHaveCount(0);
  await page.getByLabel('Number of strings', { exact: true }).fill('6');
  await set.selectOption('electric-10-46');
  await expect(page.getByTestId('string')).toHaveCount(6);
  // The strings survive a reload with the design.
  await page.reload();
  await expect(page.getByTestId('string')).toHaveCount(6);
  await expect(page.getByLabel('String set', { exact: true })).toHaveValue('electric-10-46');
});

test('the string spread defines the board width in string spacing mode', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await expect(page.getByTestId('dim-width-nut')).toHaveText('44.0');
  await page.getByLabel('Width from', { exact: true }).selectOption('strings');
  await expect(page.getByLabel('Width at nut', { exact: true })).toHaveCount(0);
  await page.getByLabel('Spread at nut', { exact: true }).fill('37');
  // 37 + 4.5 + 4.5
  await expect(page.getByTestId('dim-width-nut')).toHaveText('46.0');
});

test('zero fret and nut slot extend the board and show in the top view', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  const length = page.getByTestId('dim-length');
  const before = parseFloat((await length.textContent())!);
  await openSection(page, 'head');
  await page.getByLabel('Zero fret', { exact: true }).check();
  await page.getByLabel('Nut slot', { exact: true }).check();
  await expect(page.getByTestId('nut-slot')).toBeVisible();
  // 3 mm from the zero fret to the nut, plus the 4.8 mm nut slot.
  await expect(length).toHaveText((before + 7.8).toFixed(1));
  await expect(page.getByTestId('fret-slot')).toHaveCount(21);

  // Narrower than the 2 mm cutter.
  await page.getByLabel('Nut slot width', { exact: true }).fill('1.5');
  await expect(page.getByTestId('section-head').getByRole('alert')).toContainText(
    'The nut slot must be at least 2.00 mm wide',
  );
  await page.getByLabel('Nut slot width', { exact: true }).fill('4.8');

  await page.getByRole('tab', { name: 'CAM' }).click();
  await page.getByRole('radio', { name: 'Frontside (F1–F7)' }).check();
  await page.getByRole('tab', { name: 'Statistics' }).click();
  await expect(page.getByRole('table', { name: 'Statistics' })).toContainText('F7 Nut Slot');
});

test('the standard view shows the main parameters; the switch reveals the rest', async ({
  browser,
}) => {
  // A fresh context without the advanced setting of the other tests.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('./');
  await expect(page.getByLabel('Scale length', { exact: true })).toBeVisible();
  await expect(page.getByTestId('section-slots')).toHaveCount(0);
  await expect(page.getByTestId('section-material')).toHaveCount(0);
  await page.getByLabel('Advanced parameters').check();
  await expect(page.getByTestId('section-slots')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Advanced parameters')).toBeChecked();
  await context.close();
});
