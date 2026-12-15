import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { paramsFromPreset } from '../core/presets';
import { useDesignStore } from '../state/designStore';
import { usePanelStore } from '../state/panelStore';
import { ParameterPanel } from './ParameterPanel';

const params = () => useDesignStore.getState().params;

// Most tests cover the full panel: they switch the advanced parameters on (iteration 18).
const showAdvanced = () => usePanelStore.setState({ advanced: true });

describe('ParameterPanel standard and advanced parameters (iteration 18)', () => {
  it('shows only the standard parameters until the switch is on, and remembers it', async () => {
    render(<ParameterPanel issues={[]} />);
    const visible = (label: string) => screen.queryByLabelText(label) !== null;
    expect(visible('Fretboard type')).toBe(true);
    expect(visible('Scale length')).toBe(true);
    expect(visible('Number of frets')).toBe(true);
    expect(visible('Width at nut')).toBe(true);
    expect(visible('Flat (no radius)')).toBe(true);
    expect(visible('Extra length after last fret')).toBe(false);
    expect(visible('Width from')).toBe(false);
    expect(visible('Edge to bass string')).toBe(false);
    for (const id of ['slots', 'head', 'material']) {
      expect(screen.queryByTestId(`section-${id}`)).not.toBeInTheDocument();
    }
    expect(screen.getByTestId('section-widths')).toHaveTextContent(/^Width/);

    await userEvent.click(screen.getByLabelText('Advanced parameters'));
    expect(usePanelStore.getState().advanced).toBe(true);
    expect(JSON.parse(localStorage.getItem('fretboard-designer.panel')!).state.advanced).toBe(true);
    expect(visible('Extra length after last fret')).toBe(true);
    expect(visible('Width from')).toBe(true);
    for (const id of ['slots', 'head', 'material']) {
      expect(screen.getByTestId(`section-${id}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId('section-widths')).toHaveTextContent(/^Width & strings/);
  });

  it('shows the string spreads instead of the widths when the strings define the width', () => {
    useDesignStore.getState().setWidthMode('strings');
    render(<ParameterPanel issues={[]} />);
    expect(screen.getByLabelText('Spread at nut')).toBeInTheDocument();
    expect(screen.queryByLabelText('Width at nut')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Number of strings')).not.toBeInTheDocument();
  });

  it('shows a hidden parameter while it has an error', () => {
    render(<ParameterPanel issues={[{ field: 'fretSlotDepth', code: 'slotDepthTooDeep' }]} />);
    expect(screen.getByTestId('section-slots')).toBeInTheDocument();
    expect(screen.getByLabelText('Fret slot depth')).toBeInTheDocument();
    expect(screen.queryByTestId('section-material')).not.toBeInTheDocument();
  });
});

describe('ParameterPanel', () => {
  beforeEach(showAdvanced);

  it('shows the nylon preset values', () => {
    render(<ParameterPanel issues={[]} />);
    expect(screen.getByLabelText('Scale length')).toHaveValue('650');
    expect(screen.getByLabelText('Width at nut')).toHaveValue('52');
    expect(screen.getByLabelText('Flat (no radius)')).toBeChecked();
    expect(screen.queryByLabelText('Radius at nut')).not.toBeInTheDocument();
  });

  it('applies a preset', async () => {
    render(<ParameterPanel issues={[]} />);
    await userEvent.selectOptions(screen.getByLabelText('Fretboard type'), 'steel');
    expect(params()).toEqual(paramsFromPreset('steel'));
    expect(screen.getByLabelText('Radius at nut')).toHaveValue('406.5');
    expect(screen.getByLabelText('Flat (no radius)')).not.toBeChecked();
  });

  it('marks modified designs and resets them', async () => {
    render(<ParameterPanel issues={[]} />);
    expect(screen.queryByText('Modified from preset')).not.toBeInTheDocument();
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

describe('ParameterPanel sections', () => {
  beforeEach(showAdvanced);

  const section = (id: string) => screen.getByTestId(`section-${id}`) as HTMLDetailsElement;

  it('collapses the fret slot section by default and shows a summary', () => {
    render(<ParameterPanel issues={[]} />);
    expect(section('scale').open).toBe(true);
    expect(section('slots').open).toBe(false);
    expect(section('slots').querySelector('summary')).toHaveTextContent('Fret slots0.6 × 2.5 mm');
  });

  it('remembers the open state of a section', async () => {
    const { unmount } = render(<ParameterPanel issues={[]} />);
    section('slots').open = true;
    fireEvent(section('slots'), new Event('toggle'));
    expect(localStorage.getItem('fretboard-designer.section.slots')).toBe('open');
    unmount();
    render(<ParameterPanel issues={[]} />);
    expect(section('slots').open).toBe(true);
  });

  it('keeps a section with an error open', () => {
    render(
      <ParameterPanel
        issues={[{ field: 'fretSlotDepth', code: 'slotDepthTooDeep', values: { max: 5 } }]}
      />,
    );
    expect(section('slots').open).toBe(true);
    section('slots').open = false;
    fireEvent(section('slots'), new Event('toggle'));
    expect(section('slots').open).toBe(true);
    expect(localStorage.getItem('fretboard-designer.section.slots')).toBeNull();
  });

  it('focuses the input when the field frame is clicked', () => {
    render(<ParameterPanel issues={[]} />);
    const input = screen.getByLabelText('Scale length');
    fireEvent.mouseDown(input.closest('.field')!);
    expect(input).toHaveFocus();
  });
});

describe('ParameterPanel material & blank', () => {
  beforeEach(showAdvanced);

  const section = () => screen.getByTestId('section-material') as HTMLDetailsElement;

  it('is collapsed by default and summarises material and blank thickness', () => {
    render(<ParameterPanel issues={[]} maxCrownThickness={5} />);
    expect(section().open).toBe(false);
    expect(section().querySelector('summary')).toHaveTextContent('Material & blankEbony · 9 mm');
    expect(screen.getByLabelText('Fixture')).toHaveDisplayValue('Fretboard_Fixture v1');
  });

  it('takes the stepdowns of the selected material', async () => {
    render(<ParameterPanel issues={[]} maxCrownThickness={5} />);
    await userEvent.selectOptions(screen.getByLabelText('Material'), 'maple');
    expect(screen.getByLabelText('Facing stepdown')).toHaveValue('1.5');
    expect(screen.getByLabelText('Finishing stepdown')).toHaveValue('0.5');
    expect(useDesignStore.getState().job.material).toBe('maple');
  });

  it('opens and shows an error when the blank is too thin for the board', () => {
    useDesignStore.setState((s) => ({ job: { ...s.job, blankThickness: 6 } }));
    render(<ParameterPanel issues={[]} maxCrownThickness={6.04} />);
    expect(section().open).toBe(true);
    expect(screen.getByLabelText('Blank thickness')).toHaveAccessibleDescription(
      'Must be at least the crown thickness plus the allowance (7.04 mm).',
    );
  });

  it('rejects a finishing stepdown larger than the facing stepdown', async () => {
    render(<ParameterPanel issues={[]} maxCrownThickness={5} />);
    const finishing = screen.getByLabelText('Finishing stepdown');
    await userEvent.clear(finishing);
    await userEvent.type(finishing, '2');
    expect(finishing).toHaveAccessibleDescription(
      'Must not be larger than the facing stepdown (1.00 mm).',
    );
  });

  it('has a help button for every field, which does not focus or toggle the field', async () => {
    render(<ParameterPanel issues={[]} />);
    for (const name of [
      'Fretboard type',
      'Scale length',
      'Flat (no radius)',
      'Fixture',
      'Blank thickness',
    ])
      expect(screen.getByRole('button', { name: `Help: ${name}` })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Help: Scale length' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Scale length');
    expect(screen.getByRole('textbox', { name: 'Scale length' })).not.toHaveFocus();

    const flat = () => screen.getByRole('checkbox', { name: 'Flat (no radius)' });
    await userEvent.click(screen.getByRole('button', { name: 'Help: Flat (no radius)' }));
    expect(flat()).toBeChecked();
    await userEvent.keyboard('{Escape}');
    // The label still toggles the switch.
    await userEvent.click(screen.getByText('Flat (no radius)'));
    expect(flat()).not.toBeChecked();
  });

  it('shows either the widths or the string parameters, depending on the width mode', async () => {
    useDesignStore.getState().applyPreset('steel');
    render(<ParameterPanel issues={[]} />);
    const mode = screen.getByRole('combobox', { name: 'Width from' });
    expect(mode).toHaveDisplayValue('Fixed widths');
    expect(screen.getByRole('textbox', { name: 'Width at nut' })).toHaveValue('44');
    expect(screen.queryByRole('textbox', { name: 'Spread at nut' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'String set' })).not.toBeInTheDocument();

    await userEvent.selectOptions(mode, 'strings');
    expect(screen.queryByRole('textbox', { name: 'Width at nut' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Spread at nut' })).toHaveValue('35');
    expect(screen.getByRole('textbox', { name: 'Spread at saddle' })).toHaveValue('55');
    expect(screen.getByRole('combobox', { name: 'String set' })).toBeInTheDocument();
    // Edge distances belong to both modes.
    expect(screen.getByRole('textbox', { name: 'Edge to bass string' })).toBeInTheDocument();
  });

  it('edits the strings: count, set, single gauges and spacing', async () => {
    useDesignStore.getState().applyPreset('steel');
    useDesignStore.getState().setWidthMode('strings');
    render(<ParameterPanel issues={[]} />);
    const set = screen.getByRole('combobox', { name: 'String set' });
    expect(set).toHaveDisplayValue('Light (12–53)');
    expect(screen.getAllByRole('textbox', { name: /^String \d$/ })).toHaveLength(6);
    expect(screen.getByRole('textbox', { name: 'String 1' })).toHaveValue('0.305');

    await userEvent.selectOptions(set, 'electric-10-46');
    expect(params().stringGauges[5]).toBeCloseTo(1.1684, 6);

    await userEvent.clear(screen.getByRole('textbox', { name: 'String 1' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'String 1' }), '0.3');
    expect(params().stringGauges[0]).toBe(0.3);
    expect(set).toHaveDisplayValue('Custom gauges');

    const count = screen.getByRole('textbox', { name: 'Number of strings' });
    await userEvent.clear(count);
    await userEvent.type(count, '4');
    expect(screen.getAllByRole('textbox', { name: /^String \d$/ })).toHaveLength(4);
    expect(set).toHaveDisplayValue('4-string medium (45–105)');

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Distribution' }),
      'compensated',
    );
    expect(params().stringSpacing).toBe('compensated');
  });

  it('shows string problems below the gauges', () => {
    useDesignStore.getState().applyPreset('steel');
    useDesignStore.getState().setWidthMode('strings');
    render(<ParameterPanel issues={[{ field: 'stringGauges', code: 'stringsTooTight' }]} />);
    expect(screen.getByText(/The strings touch/)).toBeInTheDocument();
  });
});

describe('ParameterPanel nut & zero fret (iteration 16)', () => {
  beforeEach(showAdvanced);

  const section = () => screen.getByTestId('section-head') as HTMLDetailsElement;
  const box = (name: string) => screen.getByRole('checkbox', { name });
  const field = (name: string) => screen.queryByRole('textbox', { name });

  it('is collapsed with a summary and shows the sizes of what is switched on', async () => {
    useDesignStore.getState().applyPreset('steel');
    render(<ParameterPanel issues={[]} />);
    expect(section().open).toBe(false);
    expect(section().querySelector('summary')).toHaveTextContent('Nut & zero fretNone');
    expect(field('Distance to nut')).not.toBeInTheDocument();
    expect(field('Nut slot width')).not.toBeInTheDocument();

    await userEvent.click(box('Zero fret'));
    expect(field('Distance to nut')).toHaveValue('3');
    // Shows the fret slot depth, and follows it, until a depth of its own is entered.
    expect(field('Zero-fret slot depth')).toHaveValue('2.5');
    expect(params().zeroFretSlotDepth).toBeNull();
    act(() => useDesignStore.getState().setParam('fretSlotDepth', 2.8));
    expect(field('Zero-fret slot depth')).toHaveValue('2.8');
    await userEvent.clear(field('Zero-fret slot depth')!);
    await userEvent.type(field('Zero-fret slot depth')!, '3');
    expect(params().zeroFretSlotDepth).toBe(3);

    await userEvent.click(box('Nut slot'));
    expect(field('Nut slot width')).toHaveValue('4.8');
    expect(field('Nut slot depth')).toHaveValue('3');
    expect(field('Extension before nut slot')).toHaveValue('0');
    expect(section().querySelector('summary')).toHaveTextContent('Zero fret · Nut slot');
  });

  it('has no zero fret on a fretless board, and opens with an error', () => {
    useDesignStore.getState().applyPreset('steel');
    useDesignStore.getState().setParam('fretless', true);
    useDesignStore.getState().setParam('nutSlot', true);
    render(
      <ParameterPanel
        issues={[{ field: 'nutSlotWidth', code: 'nutSlotTooNarrow', values: { min: 2 } }]}
      />,
    );
    expect(screen.queryByRole('checkbox', { name: 'Zero fret' })).not.toBeInTheDocument();
    expect(section().open).toBe(true);
    expect(screen.getByText(/at least 2.00 mm wide/)).toBeInTheDocument();
  });
});
