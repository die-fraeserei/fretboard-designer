import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_DISPLAY, DISPLAY_STORAGE_KEY, useDisplayStore } from '../state/displayStore';
import { DisplayPanel } from './DisplayPanel';

describe('DisplayPanel', () => {
  it('switches the reference elements and the measures, and remembers them', async () => {
    render(<DisplayPanel />);
    const names = [
      'Strings',
      'Centreline',
      'Fret numbers',
      'Overview',
      'Distance to nut',
      'Fret spacing',
    ];
    for (const name of names) expect(screen.getByRole('checkbox', { name })).toBeChecked();
    expect(screen.getByText('Measures')).toBeInTheDocument();
    expect(screen.getByText(/Also applies to the DXF export/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Fret spacing' }));
    expect(useDisplayStore.getState().display.measuresSpacing).toBe(false);
    expect(useDisplayStore.getState().display.measuresOverview).toBe(true);
    const stored = JSON.parse(localStorage.getItem(DISPLAY_STORAGE_KEY)!).state.display;
    expect(stored.measuresSpacing).toBe(false);
  });

  it('takes the single measures switch of older stored settings for all three groups', async () => {
    const old = { strings: true, centerline: false, fretNumbers: true, measures: false };
    localStorage.setItem(
      DISPLAY_STORAGE_KEY,
      JSON.stringify({ state: { display: old }, version: 1 }),
    );
    await useDisplayStore.persist.rehydrate();
    expect(useDisplayStore.getState().display).toEqual({
      strings: true,
      centerline: false,
      fretNumbers: true,
      measuresOverview: false,
      measuresFromNut: false,
      measuresSpacing: false,
    });
  });

  it('ignores invalid stored settings', async () => {
    localStorage.setItem(
      DISPLAY_STORAGE_KEY,
      JSON.stringify({ state: { display: { strings: 'x' } }, version: 1 }),
    );
    await useDisplayStore.persist.rehydrate();
    expect(useDisplayStore.getState().display).toEqual(DEFAULT_DISPLAY);
  });
});
