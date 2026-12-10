import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { LANGUAGE_STORAGE_KEY } from './i18n';

describe('App', () => {
  it('renders the title, the parameter form and the top view', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Fretboard Designer' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Fretboard parameters' })).toBeInTheDocument();
    expect(screen.getByTestId('top-view')).toBeInTheDocument();
  });

  it('switches the language to German and remembers it', async () => {
    render(<App />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /language/i }), 'de');
    expect(screen.getByRole('heading', { name: 'Griffbrett-Designer' })).toBeInTheDocument();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('de');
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
    await userEvent.click(screen.getByRole('radio', { name: 'inch' }));
    const scale = screen.getByLabelText('Scale length');
    expect(scale).toHaveValue('25.5906');
    expect(screen.getByTestId('board-length')).toHaveTextContent('17.641 in');

    await userEvent.clear(scale);
    await userEvent.type(scale, '25.5');
    await userEvent.tab();
    expect(scale).toHaveValue('25.5');
    await userEvent.click(screen.getByRole('radio', { name: 'mm' }));
    expect(screen.getByLabelText('Scale length')).toHaveValue('647.7');
  });
});
