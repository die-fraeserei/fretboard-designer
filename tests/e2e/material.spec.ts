import { expect, test } from '@playwright/test';
import { withAdvancedParameters } from './advanced';

test.beforeEach(({ page }) => withAdvancedParameters(page));

test('material & blank settings drive the backside program and are shared', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await page.getByTestId('section-material').locator('summary').click();
  await page.getByLabel('Material', { exact: true }).selectOption('maple');
  await expect(page.getByLabel('Facing stepdown', { exact: true })).toHaveValue('1.5');

  // Too thin for the steel board (crown 6.04 + 1 allowance): field error and CAM issue.
  await page.getByLabel('Blank thickness', { exact: true }).fill('6.5');
  await expect(page.getByLabel('Blank thickness', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await page.getByRole('tab', { name: 'CAM' }).click();
  await expect(page.getByTestId('cam-fixture')).toContainText('Fretboard_Fixture v1');
  await expect(page.locator('.cam-panel').getByRole('alert')).toContainText(
    'is thinner than the thickness after the backside',
  );

  // A 12 mm blank: 4.96 mm to remove = 3 roughing levels of at most 1.5 mm (maple) + 0.5 finishing.
  await page.getByLabel('Blank thickness', { exact: true }).fill('12');
  const listing = page.getByRole('list', { name: 'G-code (mm)' });
  await expect(listing.getByText(/\(Level \d of 4: Z/)).toHaveCount(4);
  await expect(listing.getByText('(FIXTURE: Fretboard_Fixture v1)')).toHaveCount(1);

  // The settings travel with the share link.
  const fresh = await page
    .context()
    .browser()!
    .newContext({
      baseURL: page.url().replace(/#.*$/, ''),
    });
  const other = await fresh.newPage();
  await withAdvancedParameters(other);
  await other.goto(page.url());
  await other.getByTestId('section-material').locator('summary').click();
  await expect(other.getByLabel('Blank thickness', { exact: true })).toHaveValue('12');
  await expect(other.getByLabel('Material', { exact: true })).toHaveValue('maple');
  await fresh.close();
});
