import { expect, test } from '@playwright/test';
import { withAdvancedParameters } from './advanced';

test.beforeEach(({ page }) => withAdvancedParameters(page));

test('index pin modes drive the bottom view, the 3D holes and the backside program', async ({
  page,
}) => {
  await page.goto('./');
  const section = page.getByTestId('section-pins');
  await expect(section.locator('summary')).toContainText('Default · 4 pins · 3.5 mm');
  await section.locator('summary').click();

  // Default: the fixture's four pins, drawn on the bottom side under the top view.
  const bottom = page.getByTestId('bottom-view');
  await expect(bottom).toContainText('Bottom side · seen from below');
  await expect(bottom.locator('circle.pin')).toHaveCount(4);

  // Free positions: three pins, the second one edited in the table.
  await page.getByTestId('pin-mode-free').click();
  await page.getByLabel('Number of pins', { exact: true }).fill('3');
  await page.getByLabel('Pin 2: distance from the nut').fill('250');
  await page.getByLabel('Pin 2: distance from the centerline').fill('-8');
  await expect(bottom.locator('circle.pin')).toHaveCount(3);
  await expect(bottom.getByTestId('pin-nut-distance').nth(1)).toHaveText('250.0');
  await expect(bottom.getByTestId('pin-center-distance').nth(1)).toHaveText('8.0');

  // The 3D view drills the holes; the backside program drills them too.
  await page.getByRole('tab', { name: '3D view' }).click();
  await expect(page.getByTestId('view-3d')).toHaveAttribute('data-holes', '3');
  await page.getByRole('tab', { name: 'CAM' }).click();
  const listing = page.getByRole('list', { name: 'G-code (mm)' });
  await expect(listing.getByText(/\(B2 Index Pins\)$/)).toHaveCount(1);

  // No pins: only facing on the backside, and the bottom view says so.
  await page.getByTestId('pin-mode-none').click();
  await expect(listing.getByText(/\(B2 Index Pins\)$/)).toHaveCount(0);
  await page.getByRole('tab', { name: 'Top view' }).click();
  await expect(bottom).toContainText('No index pins: the backside is only faced');
});

test('own pin positions export a fixture hole pattern', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('section-pins').locator('summary').click();
  await page.getByTestId('pin-mode-pairs').click();
  await page.getByRole('button', { name: 'Export' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Fixture pin holes (DXF)' }).click();
  expect((await download).suggestedFilename()).toMatch(/fixture-pins\.dxf$/);
});
