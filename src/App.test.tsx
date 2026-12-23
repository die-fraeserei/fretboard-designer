import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { LANGUAGE_STORAGE_KEY } from './i18n';
import { useDesignStore } from './state/designStore';
import { usePanelStore } from './state/panelStore';

/** Picks a display unit from the header menu (the export panel has its own unit choice). */
async function displayUnit(name: string) {
  await userEvent.click(screen.getByRole('button', { name: /^Units: / }));
  await userEvent.click(screen.getByRole('menuitemradio', { name }));
}

describe('App', () => {
  it('renders the title, the parameter form and the top view', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Fretboard Designer' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Fretboard parameters' })).toBeInTheDocument();
    expect(screen.getByTestId('top-view')).toBeInTheDocument();
  });

  it('switches the language to German and remembers it', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Language: English' }));
    // German comes first, the UK flag stands for English.
    expect(screen.getAllByRole('menuitemradio').map((i) => i.textContent)).toEqual([
      'Deutsch',
      'English',
    ]);
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Deutsch' }));
    expect(screen.getByRole('heading', { name: 'Griffbrett-Designer' })).toBeInTheDocument();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('de');
    expect(screen.getByRole('button', { name: 'Sprache: Deutsch' })).toBeInTheDocument();
  });

  it('has the export menu in the header and the footer at the bottom', () => {
    render(<App />);
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('button', { name: 'Export' })).toBeInTheDocument();
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'die-fraeserei.de' })).toHaveAttribute(
      'href',
      'https://die-fraeserei.de',
    );
    expect(footer).toHaveTextContent(/Made with 🤎 by die-fraeserei\.de/);
    expect(
      within(footer).getByRole('link', { name: "String Pluckery's Fretboard Designer" }),
    ).toHaveAttribute('href', 'https://lab.stringpluckery.com/');
    expect(footer).toHaveTextContent("Inspired by String Pluckery's Fretboard Designer");
    expect(footer).toHaveTextContent(`v${__APP_VERSION__}`);
  });

  it('updates the drawing when a parameter changes', async () => {
    render(<App />);
    expect(screen.getAllByTestId('fret-slot')).toHaveLength(19);
    const frets = screen.getByLabelText('Number of frets');
    await userEvent.clear(frets);
    await userEvent.type(frets, '21');
    expect(screen.getAllByTestId('fret-slot')).toHaveLength(21);
    await userEvent.click(screen.getByRole('tab', { name: 'Dimensions' }));
    expect(screen.getByTestId('fret-count')).toHaveTextContent('21');
  });

  it('shows validation errors at the field and instead of the drawing', async () => {
    usePanelStore.setState({ advanced: true });
    render(<App />);
    const depth = screen.getByLabelText('Fret slot depth');
    await userEvent.clear(depth);
    await userEvent.type(depth, '6');
    expect(depth).toHaveAttribute('aria-invalid', 'true');
    expect(depth).toHaveAccessibleDescription('Must be less than the edge thickness (5.00 mm).');
    expect(screen.queryByTestId('top-view')).not.toBeInTheDocument();
    expect(screen.getByTestId('invalid-design')).toHaveTextContent('Fret slot depth');
  });

  it('switches units: values are shown in inches, stored in mm', async () => {
    render(<App />);
    await displayUnit('inch');
    const scale = screen.getByLabelText('Scale length');
    expect(scale).toHaveValue('25.5906');
    await userEvent.click(screen.getByRole('tab', { name: 'Dimensions' }));
    expect(screen.getByTestId('board-length')).toHaveTextContent('17.641 in');

    await userEvent.clear(scale);
    await userEvent.type(scale, '25.5');
    await userEvent.tab();
    expect(scale).toHaveValue('25.5');
    await displayUnit('mm');
    expect(screen.getByLabelText('Scale length')).toHaveValue('647.7');
  });
});

describe('App view tabs', () => {
  it('orders the tabs Top view, 3D view, Dimensions, CAM', () => {
    render(<App />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Top view',
      '3D view',
      'Dimensions',
      'CAM',
    ]);
  });

  it('shows the measures at every fret in the Dimensions tab', async () => {
    useDesignStore.getState().applyPreset('steel');
    render(<App />);
    await userEvent.click(screen.getByRole('tab', { name: 'Dimensions' }));
    const table = screen.getByTestId('fret-table');
    const twelfth = within(table).getByRole('row', { name: /^12 / });
    expect(twelfth).toHaveTextContent('322.50 mm');
    expect(twelfth).toHaveTextContent('54.00 mm');
    expect(twelfth).toHaveTextContent('406.50 mm');
    expect(twelfth).toHaveTextContent('5.90 mm');
    expect(screen.getByTestId('max-crown')).toHaveTextContent('6.04 mm');
  });

  it('shows the top view by default and switches to the (lazy) 3D view', async () => {
    render(<App />);
    expect(screen.getByRole('tab', { name: 'Top view' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: '3D view' }));
    expect(await screen.findByTestId('view-3d-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('top-view')).not.toBeInTheDocument();
  });

  it('shows profiles at nut, 12th fret and board end, but not below the CAM tab', async () => {
    useDesignStore.getState().applyPreset('steel');
    render(<App />);
    expect(screen.getByTestId('crown-nut')).toHaveTextContent(/^5\.6$/);
    expect(screen.getByTestId('crown-end')).toHaveTextContent(/^6\.0$/);
    expect(screen.getByTestId('width-twelfth')).toHaveTextContent(/^54\.0$/);
    expect(screen.getByTestId('section-nut')).toHaveTextContent('R 406.5');
    await userEvent.click(screen.getByRole('tab', { name: 'CAM' }));
    expect(screen.queryByTestId('section-nut')).not.toBeInTheDocument();
  });

  it('shows the Fixture tab only in the Grid pin mode (iteration 23)', async () => {
    useDesignStore.getState().applyPreset('steel');
    useDesignStore.getState().setPins({ pinMode: 'grid' });
    render(<App />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Top view',
      '3D view',
      'Dimensions',
      'Fixture',
      'CAM',
    ]);
    await userEvent.click(screen.getByRole('tab', { name: 'Fixture' }));
    expect(screen.getByTestId('fixture-view')).toBeInTheDocument();
    expect(screen.queryByTestId('section-nut')).not.toBeInTheDocument();
    // Picking a point adds a pin; leaving the Grid mode hides the tab and shows the top view.
    await userEvent.click(screen.getByTestId('grid-point-0_15'));
    expect(useDesignStore.getState().job.pinGrid).toHaveLength(5);
    act(() => useDesignStore.getState().setPins({ pinMode: 'default' }));
    expect(screen.queryByRole('tab', { name: 'Fixture' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Top view' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('top-view')).toBeInTheDocument();
  });

  it('labels a flat board as flat in the profiles', () => {
    render(<App />);
    expect(screen.getByTestId('section-nut')).toHaveTextContent('flat');
  });
});
