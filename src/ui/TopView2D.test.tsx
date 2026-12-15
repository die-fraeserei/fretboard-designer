import { DEFAULT_DISPLAY, type DisplayOptions } from '../state/displayStore';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { paramsFromPreset } from '../core/presets';
import { TopView2D } from './TopView2D';

function renderView(
  params: FretboardParams,
  unit: 'mm' | 'in' = 'mm',
  display: DisplayOptions = DEFAULT_DISPLAY,
) {
  const r = computeFretboard(params);
  if (!r.ok) throw new Error('invalid params');
  render(<TopView2D params={params} geometry={r.geometry} unit={unit} display={display} />);
  return r.geometry;
}

function renderLength(preset: string): number {
  const r = computeFretboard(paramsFromPreset(preset));
  if (!r.ok) throw new Error('invalid params');
  return r.geometry.length;
}

describe('TopView2D', () => {
  it('draws the outline, one slot per fret and all strings', () => {
    const g = renderView(paramsFromPreset('nylon'));
    expect(screen.getByTestId('board-outline').getAttribute('points')).toBe(
      g.outline.map((p) => `${p.x},${p.y}`).join(' '),
    );
    expect(screen.getAllByTestId('fret-slot')).toHaveLength(19);
    expect(screen.getAllByTestId('string')).toHaveLength(6);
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

  it('shows the measures of a fret on hover and hides them when the pointer leaves', () => {
    renderView(paramsFromPreset('steel'));
    const hits = screen.getAllByTestId('fret-hit');
    expect(hits).toHaveLength(20);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.mouseEnter(hits[11]!);
    const card = screen.getByRole('tooltip');
    expect(within(card).getByText('Fret 12')).toBeInTheDocument();
    expect(card).toHaveTextContent('From nut322.50 mm');
    expect(card).toHaveTextContent('From previous fret19.18 mm');
    expect(card).toHaveTextContent('Width54.00 mm');
    expect(card).toHaveTextContent('Radius406.50 mm');
    expect(card).toHaveTextContent('Crown thickness5.90 mm');
    expect(hits[11]).toHaveAttribute('aria-describedby', card.id);
    expect(document.querySelector('.fret-highlight')).not.toBeNull();
    fireEvent.mouseLeave(hits[11]!);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(document.querySelector('.fret-highlight')).toBeNull();
  });

  it('shows the card on keyboard focus, in the display unit', async () => {
    renderView(paramsFromPreset('nylon'), 'in');
    await userEvent.tab();
    expect(document.activeElement).toHaveAttribute('aria-label', 'Fret 1');
    const card = screen.getByRole('tooltip');
    expect(card).toHaveTextContent('Fret 1');
    expect(card).toHaveTextContent('Radiusflat');
    expect(card).toHaveTextContent(/From nut1\.\d{3} in/);
    await userEvent.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent('Fret 2');
  });

  it('covers the fret positions of a fretless board', () => {
    renderView(paramsFromPreset('nylon', { fretless: true }));
    expect(screen.queryAllByTestId('fret-slot')).toHaveLength(0);
    fireEvent.focus(screen.getAllByTestId('fret-hit')[4]!);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Fret 5');
  });

  it('draws the strings at their gauge and hides what the display panel switches off', () => {
    const g = renderView(paramsFromPreset('steel'), 'mm', {
      strings: true,
      centerline: false,
      fretNumbers: false,
      measures: false,
    });
    const lines = screen.getAllByTestId('string');
    expect(lines.map((l) => Number(l.getAttribute('stroke-width')))).toEqual(
      g.strings.map((s) => Math.max(s.gauge, 0.35)),
    );
    expect(screen.queryByTestId('centerline')).not.toBeInTheDocument();
    expect(screen.queryByTestId('measures')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.fret-number')).toHaveLength(0);
  });

  it('hides the strings when they are switched off', () => {
    renderView(paramsFromPreset('steel'), 'mm', { ...DEFAULT_DISPLAY, strings: false });
    expect(screen.queryByTestId('string')).not.toBeInTheDocument();
    expect(screen.getByTestId('centerline')).toBeInTheDocument();
    expect(screen.getByTestId('measures')).toBeInTheDocument();
  });

  it('draws the nut slot and the zero-fret slot, and measures from the head end', () => {
    const g = renderView(paramsFromPreset('steel', { zeroFret: true, nutSlot: true }));
    expect(screen.getAllByTestId('fret-slot')).toHaveLength(21);
    const points = screen.getByTestId('nut-slot').getAttribute('points')!.split(' ');
    expect(points.map((pt) => Number(pt.split(',')[1]))).toEqual([-7.8, -7.8, -3, -3]);
    expect(screen.getByTestId('dim-length')).toHaveTextContent(`${g.length.toFixed(2)} mm`);
    expect(g.length).toBeCloseTo(renderLength('steel') + 7.8, 9);
  });

  it('labels the zero fret 0 and shows its slot depth and distance to the nut on hover', () => {
    renderView(paramsFromPreset('steel', { zeroFret: true, zeroFretSlotDepth: 3, nutSlot: true }));
    expect(screen.getByTestId('fret-number-0')).toHaveTextContent('0');
    const zone = screen.getByLabelText('Fret 0');
    fireEvent.mouseEnter(zone);
    const card = screen.getByTestId('fret-card');
    expect(within(card).getByText('Zero fret (0)')).toBeInTheDocument();
    expect(card).toHaveTextContent('Slot depth3.00 mm');
    expect(card).toHaveTextContent('Distance to nut3.00 mm');
    fireEvent.mouseLeave(zone);
    expect(screen.queryByTestId('fret-card')).not.toBeInTheDocument();
  });

  it('measures the zero fret to the head end without a nut slot', () => {
    renderView(paramsFromPreset('steel', { zeroFret: true, zeroFretNutDistance: 10 }));
    fireEvent.mouseEnter(screen.getByLabelText('Fret 0'));
    expect(screen.getByTestId('fret-card')).toHaveTextContent('Distance to nut10.00 mm');
  });
});
