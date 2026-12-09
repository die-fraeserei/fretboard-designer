import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from './i18n';
import { App } from './App';

describe('App', () => {
  afterEach(async () => {
    // Unmount first: changing the language re-renders every mounted component that uses translations,
    // which would happen outside act() and trigger React warnings.
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders the title in English', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Fretboard Designer' })).toBeInTheDocument();
  });

  it('switches the language to German', async () => {
    render(<App />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /language/i }), 'de');
    expect(screen.getByRole('heading', { name: 'Griffbrett-Designer' })).toBeInTheDocument();
  });
});
