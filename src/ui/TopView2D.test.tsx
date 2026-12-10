import { render, screen } from '@testing-library/react';
import { computeFretboard } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { paramsFromPreset } from '../core/presets';
import { TopView2D } from './TopView2D';

function renderView(params: FretboardParams, unit: 'mm' | 'in' = 'mm') {
  const r = computeFretboard(params);
  if (!r.ok) throw new Error('invalid params');
  render(<TopView2D geometry={r.geometry} unit={unit} />);
  return r.geometry;
}

describe('TopView2D', () => {
  it('draws the outline, one slot per fret and both outer strings', () => {
    const g = renderView(paramsFromPreset('nylon'));
    expect(screen.getByTestId('board-outline').getAttribute('points')).toBe(
      g.outline.map((p) => `${p.x},${p.y}`).join(' '),
    );
    expect(screen.getAllByTestId('fret-slot')).toHaveLength(19);
    expect(screen.getAllByTestId('string')).toHaveLength(2);
  });

  it('draws slots in board millimetres, shortened by blind binding', () => {
    const g = renderView(paramsFromPreset('steel', { blindBinding: true }));
    const first = screen.getAllByTestId('fret-slot')[0]!;
    const slot = g.slots[0]!;
    expect(Number(first.getAttribute('x'))).toBeCloseTo(slot.xMin, 9);
    expect(Number(first.getAttribute('width'))).toBeCloseTo(slot.xMax - slot.xMin, 9);
    expect(Number(first.getAttribute('height'))).toBeCloseTo(0.6, 9);
    expect(Number(first.getAttribute('width'))).toBeLessThan(g.frets[0]!.line.b.x * 2 - 3.9);
  });

  it('draws no slots on a plain fretless board', () => {
    renderView(paramsFromPreset('nylon', { fretless: true }));
    expect(screen.queryAllByTestId('fret-slot')).toHaveLength(0);
  });

  it('labels dimensions in the selected unit', () => {
    renderView(paramsFromPreset('nylon'), 'in');
    expect(screen.getByTestId('dim-length')).toHaveTextContent('17.641 in');
    expect(screen.getByTestId('dim-width-nut')).toHaveTextContent('2.047 in');
  });
});
