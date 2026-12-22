import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { withAdvancedParameters } from './advanced';
import DxfParser from 'dxf-parser';
import type { Page } from '@playwright/test';

test.beforeEach(({ page }) => withAdvancedParameters(page));

/** Downloads one item of the Export menu in the header. */
async function exportItem(page: Page, name: string) {
  await page.getByRole('banner').getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name }).click(),
  ]);
  return download;
}

test('DXF download is a parseable R12 file with outline and slots', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  const download = await exportItem(page, 'DXF – top view (2D)');
  expect(download.suggestedFilename()).toBe('fretboard-steel-645mm.dxf');
  const text = await readFile((await download.path())!, 'utf8');
  const dxf = new DxfParser().parseSync(text)!;
  expect(dxf.header.$INSUNITS).toBe(4);
  expect(dxf.entities.filter((e) => e.layer === 'OUTLINE')).toHaveLength(1);
  expect(dxf.entities.filter((e) => e.layer === 'SLOTS')).toHaveLength(20);
});

test('the DXF contains only the reference elements switched on in the display panel', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  const layers = async () => {
    const download = await exportItem(page, 'DXF – top view (2D)');
    const dxf = new DxfParser().parseSync(await readFile((await download.path())!, 'utf8'))!;
    return (layer: string) => dxf.entities.filter((e) => e.layer === layer).length;
  };
  const before = await layers();
  expect(before('STRINGS')).toBe(6);
  expect(before('DIMENSIONS')).toBeGreaterThan(0);

  await page.getByRole('checkbox', { name: 'Strings', exact: true }).uncheck();
  for (const name of ['Overview', 'Distance to nut', 'Fret spacing']) {
    await page.getByRole('checkbox', { name, exact: true }).uncheck();
  }
  await expect(page.getByTestId('string')).toHaveCount(0);
  const after = await layers();
  expect(after('STRINGS')).toBe(0);
  expect(after('DIMENSIONS')).toBe(0);
  expect(after('CENTERLINE')).toBe(1);
  expect(after('SLOTS')).toBe(20);
});

test('STL download in inches has the binary STL layout', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('banner').getByRole('button', { name: 'Export' }).click();
  await page
    .getByRole('group', { name: 'Export unit' })
    .getByRole('menuitemradio', { name: 'inch' })
    .click();
  // Choosing the unit keeps the menu open.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'STL – 3D mesh' }).click(),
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
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  const nc = async (name: string) => {
    const download = await exportItem(page, name);
    return {
      file: download.suggestedFilename(),
      text: await readFile((await download.path())!, 'utf8'),
    };
  };

  const back = await nc('Backside (B1–B3)');
  expect(back.file).toBe('fretboard-steel-645mm-backside.nc');
  expect(back.text.startsWith('(1001)\n')).toBe(true);
  expect(back.text).toContain('T22 M6\nS16000 M3\nG54\n');
  expect(back.text).toContain('(B2 Index Pins)');
  expect(back.text.trimEnd().endsWith('M30')).toBe(true);

  const front = await nc('Frontside (F1–F7)');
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

test('G-code for the Hammer HNC: a zip with one .cnc file per tool', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await page.getByRole('banner').getByRole('button', { name: 'Export' }).click();
  await page.getByRole('menuitemradio', { name: 'Hammer HNC' }).click();
  await expect(page.getByRole('menuitem', { name: 'Frontside (F1–F7)' })).toContainText('.zip');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Frontside (F1–F7)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('fretboard-steel-645mm-frontside-hammer.zip');
  const zip = await readFile((await download.path())!);
  // Stored entries: the local headers start with "PK\x03\x04", names and texts are plain bytes.
  expect(zip.subarray(0, 4).toString('latin1')).toBe('PK\x03\x04');
  const text = zip.toString('utf8');
  for (const name of [
    '2-1-fretboard-frontside-8mm-ball-end-mill.cnc',
    '2-2-fretboard-frontside-0-6mm-flat-end-mill.cnc',
    '2-3-fretboard-frontside-6mm-flat-end-mill.cnc',
  ]) {
    expect(text).toContain(name);
  }
  expect(text).toContain('N25 T18 M6\nN30 S24000 M3\nN35 G17 G90 G94\nN40 G54\n');
  expect(text.match(/\(F2 Fret Slots\)/g)).toHaveLength(1);
  expect(text).not.toContain('G28');
});

test('downloads the current parameters as a preset file', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await page.getByLabel('Number of frets', { exact: true }).fill('22');
  await page.getByRole('banner').getByRole('button', { name: 'Export' }).click();
  await page.getByRole('menuitem', { name: 'Preset (JSON)' }).click();
  const dialog = page.getByRole('dialog', { name: 'Download as preset' });
  await dialog.getByLabel('Name').fill('Steel 22');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('steel-22.json');
  const preset = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(preset).toMatchObject({ version: 1, id: 'steel-22', params: { fretCount: 22 } });
});
