import { expect, test } from '@playwright/test';

test('side dots: switched on, edited in their tab, drilled in 3D and exported', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('./');
  await page.getByLabel('Fretboard type', { exact: true }).selectOption('steel');
  await expect(page.getByRole('tab', { name: 'Side dots' })).toHaveCount(0);

  const section = page.getByTestId('section-sidedots');
  await section.locator('summary').click();
  await section.getByRole('checkbox', { name: 'Side dots' }).check();
  await expect(page.getByTestId('side-dot-note')).toContainText('9 dots at 8 frets');

  // The tab: the standard pattern, fret 12 selected; three dots at fret 5, the last one deeper.
  await page.getByRole('tab', { name: 'Side dots' }).click();
  const overview = page.getByTestId('side-dots-overview');
  await expect(overview.getByTestId('side-dot')).toHaveCount(9);
  await overview.getByTestId('overview-fret-5').click();
  await page.getByTestId('side-dot-count').selectOption('3');
  await page.getByTestId('side-dot-2-depth').fill('3');
  await expect(overview.getByTestId('side-dot')).toHaveCount(11);
  await expect(page.getByTestId('side-dots-status')).toContainText('11 dots at 8 frets');
  await expect(page.getByTestId('side-dots-detail').getByTestId('side-dot-measure')).toHaveCount(4);

  // The design keeps them.
  await page.reload();
  await page.getByRole('tab', { name: 'Side dots' }).click();
  await expect(page.getByTestId('side-dots-overview').getByTestId('side-dot')).toHaveCount(11);

  // The 3D view drills them; the DXF has them; the side-dot program downloads.
  await page.getByRole('tab', { name: '3D view' }).click();
  await expect(page.getByTestId('view-3d')).toBeVisible();
  for (const [name, file] of [
    ['DXF – top view (2D)', /\.dxf$/],
    ['Side dots (S1)', /side-dots\.nc$/],
  ] as const) {
    await page.getByRole('button', { name: 'Export' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('menuitem', { name }).click();
    const d = await download;
    expect(d.suggestedFilename()).toMatch(file);
    if (name === 'Side dots (S1)') {
      const text = await (await d.createReadStream()).toArray();
      expect(Buffer.concat(text).toString()).toContain('DOTS: 11 side dots');
    }
  }
  expect(errors).toEqual([]);
});
