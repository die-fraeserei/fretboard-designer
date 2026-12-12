import { expect, test } from '@playwright/test';

test.describe('first visit (nothing stored)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('starts in German', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Griffbrett-Designer' })).toBeVisible();
    await expect(page.getByLabel('Mensur', { exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.getByRole('button', { name: 'Sprache: Deutsch' })).toBeVisible();
  });
});

test('switches the language in the flag menu and remembers it', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Language: English' }).click();
  await page.getByRole('menuitemradio', { name: 'Deutsch' }).click();
  await expect(page.getByLabel('Mensur', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Draufsicht' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Maße' })).toBeVisible();
  await page.getByRole('button', { name: 'Export' }).click();
  await expect(page.getByRole('menuitem', { name: 'DXF – Draufsicht (2D)' })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Made with 🤎 by die-fraeserei.de');
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');

  await page.reload();
  await expect(page.getByLabel('Breite am Sattel', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sprache: Deutsch' }).click();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(page.getByLabel('Scale length', { exact: true })).toBeVisible();
});

test('bass preset: 34" board that does not fit the guitar fixture yet', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Instrument type', { exact: true }).selectOption('bass');
  await expect(page.getByLabel('Scale length', { exact: true })).toHaveValue('864');
  await expect(page.getByTestId('fret-slot')).toHaveCount(20);
  await page.getByRole('tab', { name: 'CAM' }).click();
  await expect(page.getByRole('alert')).toContainText('does not fit on the fixture');
});
