import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { computeFretboard } from '../core/fretboard';
import { useDesignStore } from '../state/designStore';
import { usePanelStore } from '../state/panelStore';
import { SideDotsView } from './SideDotsView';

const state = () => useDesignStore.getState();
const fret = (n: number) => state().params.sideDotFrets.find((f) => f.fret === n);

/** The tab with the current design, re-rendered on every change (as in the app). */
function Harness() {
  const params = useDesignStore((s) => s.params);
  const r = computeFretboard(params);
  if (!r.ok) throw new Error('invalid');
  return <SideDotsView params={r.params} geometry={r.geometry} unit="mm" />;
}
const renderView = () => render(<Harness />);

describe('side dots (iteration 24)', () => {
  beforeEach(() => {
    usePanelStore.setState({ advanced: false });
    state().applyPreset('steel');
  });

  it('shows the Side dots tab only while the switch is on', async () => {
    render(<App />);
    expect(screen.queryByRole('tab', { name: 'Side dots' })).not.toBeInTheDocument();
    const section = screen.getByTestId('section-sidedots') as HTMLDetailsElement;
    expect(section).toHaveTextContent('Off');
    await userEvent.click(within(section).getByText('Side dots', { selector: 'summary *' }));
    await userEvent.click(within(section).getByRole('checkbox', { name: 'Side dots' }));
    expect(state().params.sideDots).toBe(true);
    expect(screen.getByTestId('side-dot-note')).toHaveTextContent(
      '9 dots at 8 frets on the bass edge.',
    );
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Top view',
      '3D view',
      'Dimensions',
      'Side dots',
      'CAM',
    ]);
    await userEvent.click(screen.getByRole('tab', { name: 'Side dots' }));
    expect(screen.getByTestId('side-dots-overview')).toBeInTheDocument();
    expect(screen.queryByTestId('section-nut')).not.toBeInTheDocument();
    act(() => state().setSideDots(false));
    expect(screen.queryByRole('tab', { name: 'Side dots' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Top view' })).toHaveAttribute('aria-selected', 'true');
  });

  it('edits the dots of the selected fret', async () => {
    state().setSideDots(true);
    renderView();
    // Fret 12 is selected first: two centred dots with their measures.
    expect(screen.getByTestId('side-dot-editor')).toHaveTextContent(
      'Fret 12 · between fret 11 and 12',
    );
    expect(screen.getAllByTestId('side-dot')).toHaveLength(9 + 2);
    expect(screen.getAllByTestId('side-dot-height')).toHaveLength(2);
    // The centre line of the edge in both drawings.
    expect(screen.getAllByTestId('side-dots-centerline')).toHaveLength(2);
    // And in the detail the middle between the frets.
    expect(screen.getAllByTestId('side-dots-fret-middle')).toHaveLength(1);
    expect(screen.getByTestId('side-dot-offset')).toBeDisabled();

    await userEvent.click(screen.getByTestId('overview-fret-4'));
    expect(screen.getByTestId('overview-fret-4')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('side-dot-count')).toHaveValue('0');
    await userEvent.selectOptions(screen.getByTestId('side-dot-count'), '3');
    expect(fret(4)!.dots).toHaveLength(3);
    await userEvent.selectOptions(screen.getByTestId('side-dot-align'), 'left');
    expect(screen.getByText('From fret 3')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('side-dot-offset'), { target: { value: '6' } });
    expect(fret(4)).toMatchObject({ align: 'left', offset: 6 });

    await userEvent.selectOptions(screen.getByTestId('side-dot-1-position'), 'front');
    expect(screen.getByTestId('side-dot-1-distance')).toBeEnabled();
    fireEvent.change(screen.getByTestId('side-dot-1-distance'), { target: { value: '1.5' } });
    fireEvent.change(screen.getByTestId('side-dot-2-depth'), { target: { value: '3' } });
    expect(fret(4)!.dots[1]).toMatchObject({ position: 'front', distance: 1.5 });
    expect(fret(4)!.dots[2]!.depth).toBe(3);
    fireEvent.change(screen.getByTestId('side-dot-2-depth'), { target: { value: '' } });
    expect(fret(4)!.dots[2]!.depth).toBeNull();
  });

  it('shows the problems at the fields', () => {
    state().setSideDots(true);
    state().setSideDot(12, 1, { diameter: 4.5 });
    state().setSideDotFret(12, { spacing: 2 });
    renderView();
    expect(screen.getByTestId('side-dot-errors')).toHaveTextContent(
      'Dot 2: The hole must keep 0.50 mm of wood to the top and the glue face.',
    );
    expect(screen.getByTestId('side-dot-editor')).toHaveTextContent(
      'The dots must keep 0.50 mm of wood between them.',
    );
    expect(screen.getByTestId('side-dot-1-diameter')).toHaveAttribute('aria-invalid', 'true');
  });
});
