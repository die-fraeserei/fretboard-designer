import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import DxfParser from 'dxf-parser';
import { withAdvancedParameters } from './advanced';

test.beforeEach(({ page }) => withAdvancedParameters(page));

/** Fanned frets (iteration 22). */
test('the multiscale switch fans the frets and measures both edges', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await expect(page.getByTestId('fan-measures')).toHaveCount(0);

  await page.getByRole('checkbox', { name: 'Multiscale' }).check();
  await expect(page.getByLabel('Scale bass', { exact: true })).toHaveValue('670.4');
  await page.getByLabel('Scale bass', { exact: true }).fill('673.1');
  await page.getByLabel('Scale bass', { exact: true }).blur();

  const view = page.getByTestId('top-view');
  // Slanted slots are polygons; the perpendicular fret 7 stays a rectangle.
  await expect(view.getByTestId('fret-slot')).toHaveCount(20);
  await expect(view.locator('polygon[data-testid=fret-slot]')).toHaveCount(19);
  await expect(page.getByTestId('fan-measures-treble')).toBeVisible();
  await expect(page.getByTestId('fan-measures-bass')).toBeVisible();
  await expect(page.getByTestId('perpendicular-fret-mark')).toHaveText('⊥ 7');
  await page.getByTestId('perpendicular-fret-label').hover();
  await expect(page.getByRole('tooltip')).toContainText('Perpendicular fret');
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  // Too steep: an error at the bass scale.
  await page.getByLabel('Scale bass', { exact: true }).fill('900');
  await page.getByLabel('Scale bass', { exact: true }).blur();
  await expect(page.getByTestId('section-scale')).toContainText('more than 45°');
});

test('the multiscale preset exports a DXF with slanted slots and both scales in the name', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel-multiscale');
  await page.getByRole('banner').getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'DXF – top view (2D)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('fretboard-steel-multiscale-673.1-647.7mm.dxf');
  const dxf = new DxfParser().parseSync(await readFile((await download.path())!, 'utf8'))!;
  const slots = dxf.entities.filter((e) => e.layer === 'SLOTS') as unknown as {
    vertices: { x: number; y: number }[];
  }[];
  expect(slots).toHaveLength(20);
  // The first slot is slanted: its bass and treble ends lie at different Y.
  const [a, b] = slots[0]!.vertices;
  expect(Math.abs(a!.y - b!.y)).toBeGreaterThan(1);
});
