import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { LANGUAGE_STORAGE_KEY } from './i18n';
import { useDesignStore } from './state/designStore';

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

  it('shows the profiles before the export section', () => {
    render(<App />);
    const profiles = screen.getByRole('heading', { name: 'Profiles' });
    const exportHeading = screen.getByRole('heading', { name: 'Export' });
    expect(
      profiles.compareDocumentPosition(exportHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('updates the drawing when a parameter changes', async () => {
    render(<App />);
    expect(screen.getAllByTestId('fret-slot')).toHaveLength(19);
    const frets = screen.getByLabelText('Number of frets');
    await userEvent.clear(frets);
    await userEvent.type(frets, '21');
    expect(screen.getAllByTestId('fret-slot')).toHaveLength(21);
    expect(screen.getByTestId('fret-count')).toHaveTextContent('21');
  });

  it('shows validation errors at the field and instead of the drawing', async () => {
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
  it('shows the top view by default and switches to the (lazy) 3D view', async () => {
    render(<App />);
    expect(screen.getByRole('tab', { name: 'Top view' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: '3D view' }));
    expect(await screen.findByTestId('view-3d-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('top-view')).not.toBeInTheDocument();
  });

  it('shows profiles at nut, 12th fret and board end', () => {
    useDesignStore.getState().applyPreset('steel');
    render(<App />);
    expect(screen.getByTestId('section-nut')).toHaveTextContent('Crown: 5.60 mm');
    expect(screen.getByTestId('section-end')).toHaveTextContent('Crown: 6.04 mm');
    expect(screen.getByTestId('section-twelfth')).toHaveTextContent('Width 54.00 mm');
  });
});
