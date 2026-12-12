import { render, screen } from '@testing-library/react';
import { StartupError } from './StartupError';

describe('StartupError', () => {
  it('shows the message of the configuration error', () => {
    render(<StartupError error={new Error('Invalid preset src/config/presets/x.json: id')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The app could not start');
    expect(screen.getByText('Invalid preset src/config/presets/x.json: id')).toBeInTheDocument();
  });
});
