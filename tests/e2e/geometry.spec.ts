import { expect, test } from '@playwright/test';

test('geometry debug view computes both presets', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('fret-count')).toHaveText('19');
  await expect(page.getByTestId('board-length')).toHaveText('448.09 mm');

  await page.getByRole('combobox', { name: 'Instrument type' }).selectOption('steel');
  await expect(page.getByTestId('fret-count')).toHaveText('20');
  await expect(page.getByTestId('max-crown')).toHaveText('6.04 mm');
});
