import { expect, test } from '@playwright/test';
import { withAdvancedParameters } from './advanced';

test('on a laptop the parameters scroll on their own and the views stay in place', async ({
  page,
}) => {
  await withAdvancedParameters(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  const view = page.getByTestId('top-view');
  const before = (await view.boundingBox())!.y;
  const aside = page.locator('aside');
  // The advanced panel is taller than the window: the panel scrolls, the page does not.
  expect(await aside.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await aside.hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => aside.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect((await view.boundingBox())!.y).toBe(before);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('on a phone the three profiles stack', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const nut = (await page.getByTestId('section-nut').boundingBox())!;
  const twelfth = (await page.getByTestId('section-twelfth').boundingBox())!;
  const end = (await page.getByTestId('section-end').boundingBox())!;
  expect(twelfth.y).toBeGreaterThan(nut.y + nut.height - 1);
  expect(end.y).toBeGreaterThan(twelfth.y + twelfth.height - 1);
  expect(Math.abs(twelfth.x - nut.x)).toBeLessThan(1);
});
