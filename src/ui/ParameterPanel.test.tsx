import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { paramsFromPreset } from '../core/presets';
import { useDesignStore } from '../state/designStore';
import { ParameterPanel } from './ParameterPanel';

const params = () => useDesignStore.getState().params;

describe('ParameterPanel', () => {
  it('shows the nylon preset values', () => {
    render(<ParameterPanel issues={[]} />);
    expect(screen.getByLabelText('Scale length')).toHaveValue('650');
    expect(screen.getByLabelText('Width at nut')).toHaveValue('52');
    expect(screen.getByLabelText('Flat (no radius)')).toBeChecked();
    expect(screen.queryByLabelText('Radius at nut')).not.toBeInTheDocument();
  });

  it('applies a preset', async () => {
    render(<ParameterPanel issues={[]} />);
    await userEvent.selectOptions(screen.getByLabelText('Instrument type'), 'steel');
    expect(params()).toEqual(paramsFromPreset('steel'));
    expect(screen.getByLabelText('Radius at nut')).toHaveValue('406.5');
    expect(screen.getByLabelText('Flat (no radius)')).not.toBeChecked();
  });

  it('marks modified designs and resets them', async () => {
    render(<ParameterPanel issues={[]} />);
    expect(screen.queryByText('Modified from preset.')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Extra length after last fret'), '0');
    expect(params().extraLength).toBe(150);
    await userEvent.click(screen.getByRole('button', { name: 'Reset to preset' }));
    expect(params().extraLength).toBe(15);
  });

  it('accepts a decimal comma and keeps partial input while typing', async () => {
    render(<ParameterPanel issues={[]} />);
    const width = screen.getByLabelText('Fret slot width');
    await userEvent.clear(width);
    await userEvent.type(width, '0,');
    expect(width).toHaveValue('0,');
    await userEvent.type(width, '55');
    expect(params().fretSlotWidth).toBe(0.55);
  });

  it('flags non-numeric input without changing the model', async () => {
    render(<ParameterPanel issues={[]} />);
    const scale = screen.getByLabelText('Scale length');
    await userEvent.clear(scale);
    await userEvent.type(scale, 'abc');
    expect(scale).toHaveAttribute('aria-invalid', 'true');
    expect(scale).toHaveAccessibleDescription('Please enter a number.');
    expect(params().scaleLength).toBe(650);
    await userEvent.tab();
    expect(scale).toHaveValue('650');
  });

  it('shows radius fields when switching to a radiused board', async () => {
    render(<ParameterPanel issues={[]} />);
    await userEvent.click(screen.getByLabelText('Flat (no radius)'));
    expect(screen.getByLabelText('Radius at nut')).toHaveValue('406.4');
    expect(screen.getByLabelText('Radius at 12th fret')).toHaveValue('406.4');
  });

  it('shows binding width only with blind binding, and fret line fields only when fretless', async () => {
    render(<ParameterPanel issues={[]} />);
    expect(screen.queryByLabelText('Blind binding width')).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Blind binding'));
    expect(screen.getByLabelText('Blind binding width')).toHaveValue('2');

    await userEvent.click(screen.getByLabelText('Fretless'));
    expect(screen.queryByLabelText('Fret slot width')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Fret line width')).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Fret lines (fretless)'));
    expect(screen.getByLabelText('Fret line width')).toHaveValue('0.6');
    expect(params()).toMatchObject({ fretless: true, fretLines: true, blindBinding: true });
  });

  it('displays validation messages in the current unit', () => {
    useDesignStore.setState({ unit: 'in' });
    render(
      <ParameterPanel
        issues={[{ field: 'fretSlotDepth', code: 'slotDepthTooDeep', values: { max: 5 } }]}
      />,
    );
    expect(screen.getByLabelText('Fret slot depth')).toHaveAccessibleDescription(
      'Must be less than the edge thickness (0.197 in).',
    );
  });
});
