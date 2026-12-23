import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import { paramsFromPreset } from '../core/presets';
import { useDesignStore } from '../state/designStore';
import { usePanelStore } from '../state/panelStore';
import { Dimensions } from './Dimensions';
import { ParameterPanel } from './ParameterPanel';
import { TopView2D } from './TopView2D';

/** Fanned frets in the UI (iteration 22). */
const state = () => useDesignStore.getState();

function fannedBoard() {
  const r = computeFretboard(paramsFromPreset('steel-multiscale'));
  if (!r.ok) throw new Error('invalid');
  return r;
}

describe('multiscale parameters (iteration 22, mockup P1)', () => {
  beforeEach(() => usePanelStore.setState({ advanced: true }));

  it('keeps the switch at the top of the section and swaps the scale fields', async () => {
    state().applyPreset('steel');
    render(<ParameterPanel issues={[]} />);
    const section = screen.getByTestId('section-scale');
    const first = section.querySelector('.section-body > *');
    expect(first).toHaveTextContent('Multiscale');
    expect(screen.getByLabelText('Scale length')).toBeInTheDocument();
    expect(screen.queryByLabelText('Scale bass')).not.toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('Multiscale'));
    expect(section.querySelector('.section-body > *')).toHaveTextContent('Multiscale');
    expect(screen.queryByLabelText('Scale length')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Scale bass')).toHaveValue('670.4');
    expect(screen.getByLabelText('Scale treble')).toHaveValue('645');
    expect(screen.getByLabelText('Perpendicular fret')).toHaveValue('7');
  });

  it('keeps the values when switched off and on again', () => {
    state().applyPreset('steel-multiscale');
    state().setMultiscale(false);
    expect(state().params).toMatchObject({ multiscale: false, scaleLength: 647.7 });
    state().setMultiscale(true);
    expect(state().params).toMatchObject({ scaleBass: 673.1, scaleTreble: 647.7 });
  });

  it('shows the multiscale errors at their fields', () => {
    state().applyPreset('steel-multiscale');
    render(
      <ParameterPanel
        issues={[{ field: 'scaleBass', code: 'fanTooSteep', values: { angle: 47.2, max: 45 } }]}
      />,
    );
    expect(screen.getByTestId('section-scale')).toHaveTextContent(
      'The frets fan out by 47.2°, more than 45°',
    );
  });

  it('offers the fixture pins, the grid or none and falls back from fret pairs', async () => {
    state().applyPreset('steel');
    state().setPins({ pinMode: 'pairs' });
    state().setMultiscale(true);
    expect(state().job.pinMode).toBe('default');
    const r = fannedBoard();
    render(<ParameterPanel issues={[]} board={{ params: r.params, geometry: r.geometry }} />);
    const option = (name: string) => screen.getByRole('option', { name }) as HTMLOptionElement;
    expect(option('Fret pairs').disabled).toBe(true);
    expect(option('Free').disabled).toBe(true);
    expect(option('None').disabled).toBe(false);
    // The grid works on fanned boards (iteration 23).
    expect(option('Grid').disabled).toBe(false);
    expect(screen.getByTestId('pin-mode')).toHaveValue('default');
    expect(screen.getByTestId('section-pins')).toHaveTextContent(
      'fret pairs and free positions are not available; the grid is',
    );
  });
});

describe('fanned board views (iteration 22, mockup M-E1)', () => {
  it('draws slanted slots and measures both edges along the edge', () => {
    const { params, geometry: g } = fannedBoard();
    render(<TopView2D params={params} geometry={g} unit="mm" />);
    const slots = screen.getAllByTestId('fret-slot');
    expect(slots).toHaveLength(20);
    expect(slots[0]!.tagName).toBe('polygon');
    for (const id of ['fan-measures-treble', 'fan-measures-bass']) {
      const side = screen.getByTestId(id);
      expect(within(side).getByTestId('measures-spacing').children).toHaveLength(20);
      expect(within(side).getByTestId('measures-from-nut').children).toHaveLength(20);
    }
    const treble = screen.getByTestId('fan-measures-treble');
    const bass = screen.getByTestId('fan-measures-bass');
    // Fret 12 lies at half the scale on each edge (along the edge).
    const at12 = (el: HTMLElement) => within(el).getByTestId('measures-from-nut').children[11];
    expect(at12(treble)).toHaveTextContent(g.edgeMarks.treble[12]!.fromNut.toFixed(1));
    expect(at12(bass)).toHaveTextContent(g.edgeMarks.bass[12]!.fromNut.toFixed(1));
    expect(screen.getByTestId('perpendicular-fret-mark')).toHaveTextContent('⊥ 7');
  });

  it('explains the perpendicular fret marker with the parameter help on hover', async () => {
    const { params, geometry: g } = fannedBoard();
    const user = userEvent.setup();
    render(<TopView2D params={params} geometry={g} unit="mm" />);
    const label = screen.getByRole('button', { name: 'Help: Perpendicular fret' });
    expect(label).toHaveTextContent('⊥ 7');
    await user.hover(label);
    // At once, without the ⓘ buttons' delay.
    const card = screen.getByRole('tooltip');
    expect(card).toHaveTextContent('Perpendicular fret');
    expect(card).toHaveTextContent('The fret that stands perpendicular to the centreline');
    expect(within(card).getByRole('img', { name: 'Perpendicular fret' })).toBeInTheDocument();
    await user.unhover(label);
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
  });

  it('switches the rows on both edges with the existing toggles', () => {
    const { params, geometry: g } = fannedBoard();
    const display = {
      strings: true,
      centerline: true,
      fretNumbers: true,
      measuresOverview: true,
      measuresFromNut: false,
      measuresSpacing: true,
    };
    render(<TopView2D params={params} geometry={g} unit="mm" display={display} />);
    expect(screen.queryAllByTestId('measures-from-nut')).toHaveLength(0);
    expect(screen.getAllByTestId('measures-spacing')).toHaveLength(2);
  });

  it('lists the distances along both edges in the Dimensions tab', () => {
    const { params, geometry: g } = fannedBoard();
    render(<Dimensions params={params} geometry={g} unit="mm" />);
    const table = screen.getByTestId('fret-table');
    expect(table).toHaveTextContent('From nut, treble');
    expect(table).toHaveTextContent('From nut, bass');
    expect(screen.getByTestId('scale-bass')).toHaveTextContent('673.10 mm');
    expect(screen.getByTestId('perpendicular-fret')).toHaveTextContent('7');
  });
});
