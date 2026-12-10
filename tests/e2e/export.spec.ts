import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import DxfParser from 'dxf-parser';

test('DXF download is a parseable R12 file with outline and slots', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Instrument type').selectOption('steel');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download DXF (2D)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('fretboard-steel-645mm.dxf');
  const text = await readFile((await download.path())!, 'utf8');
  const dxf = new DxfParser().parseSync(text)!;
  expect(dxf.header.$INSUNITS).toBe(4);
  expect(dxf.entities.filter((e) => e.layer === 'OUTLINE')).toHaveLength(1);
  expect(dxf.entities.filter((e) => e.layer === 'SLOTS')).toHaveLength(20);
});

test('STL download in inches has the binary STL layout', async ({ page }) => {
  await page.goto('./');
  const exportUnits = page.getByRole('group', { name: 'Export units' });
  await exportUnits.getByRole('radio', { name: 'inch' }).check();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download STL (3D)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('fretboard-nylon-25.5906in.stl');
  const data = await readFile((await download.path())!);
  const triangles = data.readUInt32LE(80);
  expect(triangles).toBeGreaterThan(1000);
  expect(data.length).toBe(84 + 50 * triangles);
  expect(data.subarray(0, 80).toString('latin1')).toContain('(in)');
});
