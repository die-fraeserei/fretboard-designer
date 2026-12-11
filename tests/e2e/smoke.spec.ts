import { expect, test } from '@playwright/test';

test('app loads under the GitHub Pages base path without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Fretboard Designer' })).toBeVisible();
  await expect(page).toHaveTitle('Fretboard Designer');
  await expect(page.getByTestId('top-view')).toBeVisible();
  expect(errors).toEqual([]);
});
