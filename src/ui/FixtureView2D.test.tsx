import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CAM_CONFIG } from '../config/cam';
import { computeFretboard } from '../core/fretboard';
import type { GridPoint } from '../core/pins';
import { paramsFromPreset } from '../core/presets';
import { FixtureView2D } from './FixtureView2D';

const steel = paramsFromPreset('steel');
function boardOf() {
  const r = computeFretboard(steel);
  if (!r.ok) throw new Error('invalid');
  return r;
}
const board = boardOf();

function renderView(picked: GridPoint[]) {
  const onToggle = vi.fn();
  const onClear = vi.fn();
  render(
    <FixtureView2D
      params={board.params}
      geometry={board.geometry}
      fixture={CAM_CONFIG.fixture}
      picked={picked}
      unit="mm"
      onToggle={onToggle}
      onClear={onClear}
    />,
  );
  return { onToggle, onClear };
}

describe('Fixture tab (iteration 23, mockup variant A)', () => {
  const picked = CAM_CONFIG.fixture.pinGrid.defaultPoints;

  it('shows the picked pins with their distances from the nut and the centerline', () => {
    renderView(picked);
    expect(screen.getByTestId('fixture-status')).toHaveTextContent(
      '4 of 2–8 pins · Ø 3.00 mm · T3 · click the grid points on the wood.',
    );
    expect(screen.getAllByTestId('grid-pin')).toHaveLength(4);
    // Two rows of pins share one label each.
    expect(screen.getAllByTestId('grid-pin-nut-distance').map((t) => t.textContent)).toEqual([
      '17.3',
      '347.3',
    ]);
    expect(screen.getAllByTestId('grid-pin-center-distance')[0]).toHaveTextContent('10.0');
    expect(screen.getByRole('figure')).toHaveTextContent(
      'Fretboard_Fixture v1 · 150 × 534.51 mm · grid 10 mm',
    );
  });

  it('picks points on the wood only', async () => {
    const { onToggle, onClear } = renderView(picked);
    await userEvent.click(screen.getByTestId('grid-point-1_0'));
    expect(onToggle).toHaveBeenCalledWith({ col: 1, row: 0 });
    // Column 5 is 50 mm from the centerline, beside the board: no point to click.
    expect(screen.queryByTestId('grid-point-5_0')).not.toBeInTheDocument();
    // A picked pin can be dropped with the keyboard.
    const pin = screen.getByTestId('grid-point-1_21');
    expect(pin).toHaveAttribute('aria-pressed', 'true');
    pin.focus();
    await userEvent.keyboard('{Enter}');
    expect(onToggle).toHaveBeenLastCalledWith({ col: 1, row: 21 });
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it('offers no more points once 8 pins are picked', () => {
    renderView(Array.from({ length: 8 }, (_, row) => ({ col: 0, row })));
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(8);
    expect(screen.queryAllByRole('button', { pressed: false })).toHaveLength(0);
  });

  it('cannot clear an empty selection', () => {
    renderView([]);
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled();
    expect(screen.queryAllByTestId('grid-pin')).toHaveLength(0);
  });
});
