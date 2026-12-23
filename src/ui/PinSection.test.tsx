import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import { paramsFromPreset } from '../core/presets';
import { useDesignStore } from '../state/designStore';
import { usePanelStore } from '../state/panelStore';
import { ParameterPanel } from './ParameterPanel';

const job = () => useDesignStore.getState().job;

function renderPanel(preset: 'nylon' | 'steel' = 'nylon') {
  useDesignStore.getState().applyPreset(preset);
  const p = paramsFromPreset(preset);
  const r = computeFretboard(p);
  if (!r.ok) throw new Error('invalid');
  return render(<ParameterPanel issues={[]} board={{ params: r.params, geometry: r.geometry }} />);
}
const section = () => screen.getByTestId('section-pins') as HTMLDetailsElement;

describe('index pins section (iteration 19)', () => {
  beforeEach(() => usePanelStore.setState({ advanced: true }));

  it('is an advanced, collapsed section with a summary', () => {
    usePanelStore.setState({ advanced: false });
    const { unmount } = renderPanel();
    expect(screen.queryByTestId('section-pins')).not.toBeInTheDocument();
    unmount();
    usePanelStore.setState({ advanced: true });
    renderPanel();
    expect(section().open).toBe(false);
    expect(section()).toHaveTextContent('Index pins');
    expect(section()).toHaveTextContent('Default · 4 pins · 3.5 mm');
  });

  it('switches between the five modes', async () => {
    renderPanel();
    const mode = screen.getByTestId('pin-mode');
    expect(
      within(mode)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['None', 'Default', 'Fret pairs', 'Free', 'Grid']);
    await userEvent.selectOptions(mode, 'none');
    expect(job().pinMode).toBe('none');
    expect(mode).toHaveValue('none');
    expect(screen.queryByTestId('pin-depth')).not.toBeInTheDocument();
    expect(section()).toHaveTextContent(/The backside is only faced/);

    await userEvent.selectOptions(mode, 'pairs');
    expect(screen.getByTestId('pin-pair-0')).toBeInTheDocument();
    expect(screen.getByTestId('pin-pair-1')).toBeInTheDocument();
    expect(section()).toHaveTextContent(/Fixture pin holes \(DXF\)/);

    await userEvent.selectOptions(mode, 'free');
    expect(screen.getAllByRole('row')).toHaveLength(1 + job().pinPositions.length);

    // Grid (iteration 23): the points are picked in the Fixture tab; the note says how many.
    await userEvent.selectOptions(mode, 'grid');
    expect(screen.queryByTestId('pin-count')).not.toBeInTheDocument();
    expect(screen.getByTestId('pin-depth')).toBeInTheDocument();
    expect(screen.getByTestId('pin-note')).toHaveTextContent(
      'Pick the holes in the Fixture tab: 4 of 2–8 pins, Ø 3.00 mm, drilled with T3.',
    );
    expect(section()).toHaveTextContent('Grid · 4 pins · 3.5 mm');
  });

  it('lists the problems of the grid points', () => {
    useDesignStore.getState().setPins({
      pinMode: 'grid',
      pinGrid: [
        { col: 0, row: 0 },
        { col: 5, row: 0 },
      ],
    });
    renderPanel();
    expect(section().open).toBe(true);
    // Column 5 is 50 mm from the centerline: off the board.
    expect(screen.getByTestId('pin-grid-errors')).toHaveTextContent(
      'Pin 2: The hole must stay at least 1.00 mm inside the board.',
    );
    act(() => useDesignStore.getState().setPins({ pinGrid: [{ col: 0, row: 0 }] }));
    expect(screen.getByTestId('pin-grid-errors')).toHaveTextContent(
      'Pick 2 to 8 grid points in the Fixture tab.',
    );
  });

  it('edits the fret pairs', () => {
    useDesignStore.getState().setPins({ pinMode: 'pairs' });
    renderPanel();
    fireEvent.change(screen.getByTestId('pin-pair-1-b'), { target: { value: '13' } });
    fireEvent.change(screen.getByTestId('pin-pair-1-distance'), { target: { value: '14' } });
    expect(job().pinPairs[1]).toEqual({ fretA: 11, fretB: 13, distance: 14 });
  });

  it('adds and removes free pins and edits their positions', () => {
    useDesignStore.getState().setPins({ pinMode: 'free' });
    renderPanel();
    fireEvent.change(screen.getByTestId('pin-count'), { target: { value: '6' } });
    expect(job().pinPositions).toHaveLength(6);
    expect(screen.getAllByRole('row')).toHaveLength(7);
    fireEvent.change(screen.getByTestId('pin-count'), { target: { value: '12' } });
    expect(job().pinPositions).toHaveLength(8);
    fireEvent.change(screen.getByTestId('pin-count'), { target: { value: '2' } });
    expect(job().pinPositions).toHaveLength(2);
    fireEvent.change(screen.getByTestId('pin-1-y'), { target: { value: '250' } });
    fireEvent.change(screen.getByTestId('pin-1-x'), { target: { value: '-7.5' } });
    expect(job().pinPositions[1]).toEqual({ x: -7.5, y: 250 });
  });

  it('shows invalid settings at their field and opens the section', () => {
    useDesignStore.getState().setPins({
      pinMode: 'free',
      pinPositions: [
        { x: 0, y: 100 },
        { x: 0, y: 103 },
      ],
      pinDepth: 1,
    });
    renderPanel();
    expect(section().open).toBe(true);
    expect(section()).toHaveTextContent('Must be between 1.50 mm and 3.50 mm.');
    expect(section()).toHaveTextContent('Holes must be at least 1.00 mm apart.');
  });

  it('warns about a pin under a fret slot', () => {
    renderPanel('steel');
    expect(screen.getAllByRole('status')[0]).toHaveTextContent(
      'Pin 3: the cutter of fret slot 14 reaches the hole and the pin.',
    );
  });
});
