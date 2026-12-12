import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_DISPLAY, DISPLAY_STORAGE_KEY, useDisplayStore } from '../state/displayStore';
import { DisplayPanel } from './DisplayPanel';

describe('DisplayPanel', () => {
  it('switches the reference elements and remembers them', async () => {
    render(<DisplayPanel />);
    const names = ['Strings', 'Centreline', 'Fret numbers', 'Measures'];
    for (const name of names) expect(screen.getByRole('checkbox', { name })).toBeChecked();
    expect(screen.getByText(/Also applies to the DXF export/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Measures' }));
    expect(useDisplayStore.getState().display.measures).toBe(false);
    expect(JSON.parse(localStorage.getItem(DISPLAY_STORAGE_KEY)!).state.display.measures).toBe(
      false,
    );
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
