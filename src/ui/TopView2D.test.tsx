import { DEFAULT_DISPLAY, type DisplayOptions } from '../state/displayStore';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { paramsFromPreset } from '../core/presets';
import type { BoardPins } from '../core/pins';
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

  it('labels the measures with numbers in the selected unit, the unit once', () => {
    renderView(paramsFromPreset('nylon'), 'in');
    expect(screen.getByTestId('dim-length')).toHaveTextContent(/^17\.641$/);
    expect(screen.getByTestId('dim-width-nut')).toHaveTextContent(/^2\.047$/);
    expect(document.querySelector('.unit-note')).toHaveTextContent(/^in$/);
  });

  it('shows the three groups of measures (iteration 18)', () => {
    const g = renderView(paramsFromPreset('steel'));
    expect(screen.getByTestId('dim-width-12')).toHaveTextContent(/^54\.0$/);
    expect(screen.getByTestId('dim-width-end')).toHaveTextContent(g.stations.end.width.toFixed(1));
    const fromNut = screen.getByTestId('measures-from-nut').querySelectorAll('text');
    expect([...fromNut].map((t) => t.textContent)).toEqual(g.frets.map((f) => f.y.toFixed(1)));
    const spacing = screen.getByTestId('measures-spacing').querySelectorAll('text');
    expect(spacing).toHaveLength(20);
    expect(spacing[0]).toHaveTextContent('36.2');
    expect(spacing[11]).toHaveTextContent('19.2');
    expect(screen.queryByTestId('dim-head-end')).not.toBeInTheDocument();
  });

  it('keeps the board in place when measures are switched off', () => {
    const view = () => screen.getByTestId('top-view').getAttribute('viewBox');
    renderView(paramsFromPreset('steel'));
    const all = view();
    cleanup();
    renderView(paramsFromPreset('steel'), 'mm', {
      ...DEFAULT_DISPLAY,
      measuresOverview: false,
      measuresFromNut: false,
      measuresSpacing: false,
    });
    expect(view()).toBe(all);
    expect(screen.queryByTestId('measures-overview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('measures-from-nut')).not.toBeInTheDocument();
    expect(screen.queryByTestId('measures-spacing')).not.toBeInTheDocument();
  });

  it('emphasises the labels of the hovered fret', () => {
    renderView(paramsFromPreset('steel'));
    fireEvent.mouseEnter(screen.getAllByTestId('fret-hit')[11]!);
    const active = [...document.querySelectorAll('.top-view text.active')].map(
      (t) => t.textContent,
    );
    expect(active).toEqual(['12', '322.5', '19.2']);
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
      measuresOverview: false,
      measuresFromNut: false,
      measuresSpacing: false,
    });
    const lines = screen.getAllByTestId('string');
    expect(lines.map((l) => Number(l.getAttribute('stroke-width')))).toEqual(
      g.strings.map((s) => Math.max(s.gauge, 0.35)),
    );
    expect(screen.queryByTestId('centerline')).not.toBeInTheDocument();
    expect(screen.queryByTestId('measures-overview')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.fret-number')).toHaveLength(0);
  });

  it('hides the strings when they are switched off', () => {
    renderView(paramsFromPreset('steel'), 'mm', { ...DEFAULT_DISPLAY, strings: false });
    expect(screen.queryByTestId('string')).not.toBeInTheDocument();
    expect(screen.getByTestId('centerline')).toBeInTheDocument();
    expect(screen.getByTestId('measures-overview')).toBeInTheDocument();
  });

  it('draws the nut slot and the zero-fret slot, and measures from the head end', () => {
    const g = renderView(paramsFromPreset('steel', { zeroFret: true, nutSlot: true }));
    expect(screen.getAllByTestId('fret-slot')).toHaveLength(21);
    const points = screen.getByTestId('nut-slot').getAttribute('points')!.split(' ');
    expect(points.map((pt) => Number(pt.split(',')[1]))).toEqual([-7.8, -7.8, -3, -3]);
    expect(screen.getByTestId('dim-length')).toHaveTextContent(g.length.toFixed(1));
    // The head end as a magnified detail with a chain: nut slot 4.8, zero fret to nut 3.0.
    expect(screen.getByTestId('dim-head-slot')).toHaveTextContent(/^4\.8$/);
    expect(screen.getByTestId('dim-head-zero')).toHaveTextContent(/^3\.0$/);
    expect(screen.queryByTestId('dim-head-ext')).not.toBeInTheDocument();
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

describe('bottom view (iteration 19)', () => {
  const draw = (pins?: BoardPins, unit: 'mm' | 'in' = 'mm') => {
    const p = paramsFromPreset('nylon');
    const r = computeFretboard(p);
    if (!r.ok) throw new Error('invalid params');
    render(<TopView2D params={p} geometry={r.geometry} unit={unit} pins={pins} />);
    return r.geometry;
  };
  const pins = (positions: { x: number; y: number }[]): BoardPins => ({
    mode: 'free',
    diameter: 6,
    depth: 3,
    positions,
  });

  it('is only drawn with the pins of a job', () => {
    draw();
    expect(screen.queryByTestId('bottom-view')).toBeNull();
  });

  it('draws each pin with its distances from the nut and the centerline, seen from below', () => {
    draw(
      pins([
        { x: 10, y: 40 },
        { x: -12.5, y: 300 },
      ]),
    );
    const view = screen.getByTestId('bottom-view');
    expect(view).toHaveTextContent('Bottom side · seen from below');
    const circles = view.querySelectorAll('circle.pin');
    expect(circles).toHaveLength(2);
    // Seen from below the treble side (+x) is at the bottom of the screen.
    expect(circles[0]).toHaveAttribute('cx', '40');
    expect(circles[0]).toHaveAttribute('cy', '10');
    expect(screen.getAllByTestId('pin-nut-distance').map((e) => e.textContent)).toEqual([
      '40.0',
      '300.0',
    ]);
    expect(screen.getAllByTestId('pin-center-distance').map((e) => e.textContent)).toEqual([
      '10.0',
      '12.5',
    ]);
  });

  it('says so when there are no pins', () => {
    draw(pins([]));
    expect(screen.getByTestId('bottom-view')).toHaveTextContent(
      'No index pins: the backside is only faced',
    );
  });
});

describe('head-end detail (iteration 20)', () => {
  it('sets the 12th fret number in bold', () => {
    renderView(paramsFromPreset('nylon'));
    const twelve = [...document.querySelectorAll('.fret-number')].find(
      (t) => t.textContent === '12',
    );
    expect(twelve).toHaveClass('octave');
    expect(document.querySelectorAll('.fret-number.octave')).toHaveLength(1);
  });

  it('measures the wood before the nut slot, the slot and the zero fret to the nut', () => {
    renderView(paramsFromPreset('steel', { zeroFret: true, nutSlot: true, nutSlotExtension: 3 }));
    const detail = screen.getByTestId('dim-head-end');
    expect([...detail.querySelectorAll('text')].map((t) => t.textContent)).toEqual([
      '3.0',
      '4.8',
      '3.0',
    ]);
    expect(screen.getByTestId('dim-head-ext')).toHaveTextContent(/^3\.0$/);
  });

  it('shows only the zero fret to nut distance without a nut slot', () => {
    renderView(paramsFromPreset('nylon', { zeroFret: true }));
    expect(screen.getByTestId('dim-head-zero')).toHaveTextContent(/^3\.0$/);
    expect(screen.queryByTestId('dim-head-slot')).not.toBeInTheDocument();
  });

  it('is part of the overview measures', () => {
    renderView(paramsFromPreset('steel', { nutSlot: true }), 'mm', {
      ...DEFAULT_DISPLAY,
      measuresOverview: false,
    });
    expect(screen.queryByTestId('dim-head-end')).not.toBeInTheDocument();
  });
});
