import type { Page } from '@playwright/test';

/**
 * Starts with the advanced parameters switched on (iteration 18): most tests edit parameters that
 * the standard view hides. Stored before the app loads, like the user's own setting.
 */
export async function withAdvancedParameters(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem(
      'fretboard-designer.panel',
      JSON.stringify({ state: { advanced: true }, version: 1 }),
    ),
  );
}
