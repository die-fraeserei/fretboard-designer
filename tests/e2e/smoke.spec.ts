import { expect, test } from '@playwright/test';

test('app loads under the GitHub Pages base path', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Fretboard Designer' })).toBeVisible();
  await expect(page).toHaveTitle('Fretboard Designer');
  expect(errors).toEqual([]);
});

test('language can be switched to German', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('combobox', { name: /language/i }).selectOption('de');
  await expect(page.getByRole('heading', { name: 'Griffbrett-Designer' })).toBeVisible();
});
