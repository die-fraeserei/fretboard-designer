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

test('G-code downloads: backside and frontside MASSO programs', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Instrument type').selectOption('steel');
  const nc = async (name: string) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name }).click(),
    ]);
    return {
      file: download.suggestedFilename(),
      text: await readFile((await download.path())!, 'utf8'),
    };
  };

  const back = await nc('Download G-code: backside (B1–B3)');
  expect(back.file).toBe('fretboard-steel-645mm-backside.nc');
  expect(back.text.startsWith('(1001)\n')).toBe(true);
  expect(back.text).toContain('T22 M6\nS16000 M3\nG54\n');
  expect(back.text).toContain('(B2 Index Pins)');
  expect(back.text.trimEnd().endsWith('M30')).toBe(true);

  const front = await nc('Download G-code: frontside (F1–F6)');
  expect(front.file).toBe('fretboard-steel-645mm-frontside.nc');
  expect(front.text).toContain('T18 M6\nS24000 M3\nG54\n');
  expect(front.text.match(/\(Fret \d+\)/g)).toHaveLength(20);
  for (const op of [
    'F1b Fretboard Radius',
    'F2 Fret Slots',
    'F3 Contour Soundhole',
    'F6 Contour Left',
  ]) {
    expect(front.text).toContain(`(${op})`);
  }
  expect(front.text.trimEnd().endsWith('M30')).toBe(true);
});
