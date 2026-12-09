import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GeometryDebug } from './GeometryDebug';

describe('GeometryDebug', () => {
  it('shows the nylon preset by default and switches to steel', async () => {
    render(<GeometryDebug />);
    expect(screen.getByTestId('fret-count')).toHaveTextContent('19');
    expect(screen.getByTestId('board-length')).toHaveTextContent('448.09 mm');
    expect(screen.getByTestId('max-crown')).toHaveTextContent('5.00 mm');

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Instrument type' }),
      'steel',
    );
    expect(screen.getByTestId('fret-count')).toHaveTextContent('20');
    expect(screen.getByTestId('board-length')).toHaveTextContent('456.84 mm');
    expect(screen.getByTestId('max-crown')).toHaveTextContent('6.04 mm');
  });
});
