import { expect, test } from '@playwright/test';

test.describe('first visit (nothing stored)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('starts in German', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Griffbrett-Designer' })).toBeVisible();
    await expect(page.getByLabel('Mensur')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    const languages = page.getByRole('group', { name: 'Sprache' });
    await expect(languages.getByRole('button', { name: 'Deutsch' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

test('switches the language with the flags and remembers it', async ({ page }) => {
  await page.goto('./');
  await page
    .getByRole('group', { name: 'Language' })
    .getByRole('button', { name: 'Deutsch' })
    .click();
  await expect(page.getByLabel('Mensur')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Draufsicht' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'DXF herunterladen (2D)' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');

  await page.reload();
  await expect(page.getByLabel('Breite am Sattel')).toBeVisible();
  await page
    .getByRole('group', { name: 'Sprache' })
    .getByRole('button', { name: 'English' })
    .click();
  await expect(page.getByLabel('Scale length')).toBeVisible();
});

test('bass preset: 34" board that does not fit the guitar fixture yet', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Instrument type').selectOption('bass');
  await expect(page.getByLabel('Scale length')).toHaveValue('864');
  await expect(page.getByTestId('fret-slot')).toHaveCount(20);
  await page.getByRole('tab', { name: 'CAM' }).click();
  await expect(page.getByRole('alert')).toContainText('does not fit on the fixture');
});
