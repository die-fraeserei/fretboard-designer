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
  await page.getByTestId('pin-mode').selectOption('free');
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
  await page.getByTestId('pin-mode').selectOption('none');
  await expect(listing.getByText(/\(B2 Index Pins\)$/)).toHaveCount(0);
  await page.getByRole('tab', { name: 'Top view' }).click();
  await expect(bottom).toContainText('No index pins: the backside is only faced');
});

test('own pin positions export a fixture hole pattern', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('section-pins').locator('summary').click();
  await page.getByTestId('pin-mode').selectOption('pairs');
  await page.getByRole('button', { name: 'Export' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Fixture pin holes (DXF)' }).click();
  expect((await download).suggestedFilename()).toMatch(/fixture-pins\.dxf$/);
});

test('grid pins: picked in the Fixture tab, drilled with the grid tool, with a drilling jig', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await expect(page.getByRole('tab', { name: 'Fixture' })).toHaveCount(0);
  await page.getByTestId('section-pins').locator('summary').click();
  await page.getByTestId('pin-mode').selectOption('grid');
  await expect(page.getByTestId('pin-note')).toContainText(
    '4 of 2–8 pins, Ø 3.00 mm, drilled with T3',
  );

  // The Fixture tab: the four default points; a fifth one on the centerline.
  await page.getByRole('tab', { name: 'Fixture' }).click();
  const fixture = page.getByTestId('fixture-view');
  await expect(fixture.getByTestId('grid-pin')).toHaveCount(4);
  await fixture.getByTestId('grid-point-0_15').click();
  await expect(fixture.getByTestId('grid-pin')).toHaveCount(5);
  await expect(page.getByTestId('fixture-status')).toContainText('5 of 2–8 pins');
  await expect(fixture.getByTestId('grid-pin-nut-distance')).toHaveText(['17.3', '77.3', '347.3']);

  // The pick is part of the design: it survives a reload.
  await page.reload();
  await page.getByRole('tab', { name: 'Fixture' }).click();
  await expect(page.getByTestId('fixture-view').getByTestId('grid-pin')).toHaveCount(5);

  // The backside drills them with T3; the 3D view has five 3 mm holes.
  await page.getByRole('tab', { name: '3D view' }).click();
  await expect(page.getByTestId('view-3d')).toHaveAttribute('data-holes', '5');
  await page.getByRole('tab', { name: 'CAM' }).click();
  await expect(page.getByRole('checkbox', { name: /B2 Index Pins – T3 Ø 3.00 mm/ })).toBeVisible();

  // The drilling jig, as DXF and as G-code.
  for (const [name, file] of [
    ['Drilling jig (DXF)', /drilling-jig\.dxf$/],
    ['Drilling jig (J1–J2)', /drilling-jig\.nc$/],
  ] as const) {
    await page.getByRole('button', { name: 'Export' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('menuitem', { name }).click();
    expect((await download).suggestedFilename()).toMatch(file);
  }

  // Another mode hides the Fixture tab.
  await page.getByTestId('pin-mode').selectOption('default');
  await expect(page.getByRole('tab', { name: 'Fixture' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
