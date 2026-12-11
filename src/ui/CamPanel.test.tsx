import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { paramsFromPreset } from '../core/presets';
import { useDesignStore } from '../state/designStore';
import { CamPanel } from './CamPanel';

function renderPanel(params: FretboardParams = paramsFromPreset('steel')) {
  const r = computeFretboard(params);
  if (!r.ok) throw new Error('invalid');
  return render(<CamPanel params={params} geometry={r.geometry} unit="mm" />);
}

const scene = async () => screen.findByTestId('cam-scene-stub');
const listing = () => screen.getByRole('list', { name: 'G-code (mm)' });
const currentLine = () =>
  within(listing())
    .getAllByRole('listitem')
    .find((li) => li.getAttribute('aria-current'));

describe('CamPanel', () => {
  it('shows the backside program by default with all operations', async () => {
    renderPanel();
    expect(screen.getByRole('radio', { name: 'Backside (B1–B3)' })).toBeChecked();
    expect((await scene()).dataset.ops).toBe('B1,B2,B3');
    expect(within(listing()).getAllByRole('listitem')[0]).toHaveTextContent('(1001)');
    await userEvent.click(screen.getByRole('tab', { name: 'Statistics' }));
    const stats = screen.getByRole('table', { name: 'Statistics' });
    expect(within(stats).getByRole('rowheader', { name: 'B1 Planer' })).toBeInTheDocument();
    expect(within(stats).getByText('2 tool changes')).toBeInTheDocument();
    expect(stats).toHaveTextContent('T22 face mill Ø 25.00 mm · 16000 rpm');
  });

  it('switches to the frontside program', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('radio', { name: 'Frontside (F1–F6)' }));
    expect((await scene()).dataset.ops).toBe('F1b,F2,F3,F4,F5,F6');
    expect(screen.getByRole('checkbox', { name: /F2 Fret Slots – T18 Ø 0.60 mm/ })).toBeChecked();
  });

  it('hides an operation when its checkbox is cleared', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('checkbox', { name: /B2 Index Pins/ }));
    expect((await scene()).dataset.ops).toBe('B1,B3');
  });

  it('scrubs the playback position and highlights the G-code line', async () => {
    renderPanel();
    const slider = screen.getByRole('slider', { name: 'Toolpath progress' });
    const total = Number(slider.getAttribute('max'));
    expect((await scene()).dataset.cursor).toBe(String(total));
    fireEvent.change(slider, { target: { value: '3' } });
    expect((await scene()).dataset.cursor).toBe('3');
    const line = currentLine();
    expect(line).toBeDefined();
    expect(screen.getByText(/^Line \d+ of \d+$/)).toHaveTextContent(
      `Line ${line!.querySelector('.line-number')!.textContent} of`,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Step forward' }));
    expect((await scene()).dataset.cursor).toBe('4');
    await userEvent.click(screen.getByRole('button', { name: 'Step back' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to start' }));
    expect((await scene()).dataset.cursor).toBe('0');
  });

  it('jumps to a G-code line when it is clicked', async () => {
    renderPanel();
    const items = within(listing()).getAllByRole('listitem');
    const target = items.find((li) => li.textContent?.endsWith('T1 M6'))!;
    await userEvent.click(target);
    expect(target).toHaveAttribute('aria-current', 'true');
    expect(Number((await scene()).dataset.cursor)).toBeGreaterThan(0);
  });

  it('plays the toolpath from the start', async () => {
    vi.useFakeTimers();
    try {
      renderPanel();
      fireEvent.click(screen.getByRole('button', { name: 'Back to start' }));
      fireEvent.click(screen.getByRole('button', { name: 'Play' }));
      expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(500));
      const cursor = Number(screen.getByTestId('cam-scene-stub').dataset.cursor);
      expect(cursor).toBeGreaterThan(0);
      act(() => vi.advanceTimersByTime(60_000));
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows CAM issues instead of the preview', async () => {
    renderPanel({ ...paramsFromPreset('steel'), fretSlotWidth: 0.5 });
    await userEvent.click(screen.getByRole('radio', { name: 'Frontside (F1–F6)' }));
    expect(screen.getByRole('alert')).toHaveTextContent('wider than the slot');
    expect(screen.queryByTestId('cam-scene-stub')).not.toBeInTheDocument();
  });

  it('names the selected fixture', () => {
    renderPanel();
    expect(screen.getByTestId('cam-fixture')).toHaveTextContent(
      'Fixture: Fretboard_Fixture v1 (150 × 534.51 mm)',
    );
  });

  it('shows the invalid material & blank settings instead of the preview', () => {
    useDesignStore.setState((s) => ({ job: { ...s.job, facingMaxStepdown: 0 } }));
    renderPanel();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The material & blank settings are invalid',
    );
    expect(screen.queryByTestId('cam-scene-stub')).not.toBeInTheDocument();
  });

  it('uses the blank thickness of the job', async () => {
    useDesignStore.setState((s) => ({ job: { ...s.job, blankThickness: 6 } }));
    renderPanel();
    expect(screen.getByRole('alert')).toHaveTextContent('The blank (6.00 mm) is thinner');
  });

  it('lists both setups in the browser; only the selected one can be edited', async () => {
    renderPanel();
    const browser = screen.getByRole('navigation', { name: 'Browser' });
    const front = within(browser).getByRole('button', { name: 'Operations of Frontside (F1–F6)' });
    expect(front).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(front);
    expect(front).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('checkbox', { name: /F2 Fret Slots/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'Frontside (F1–F6)' }));
    expect(screen.getByRole('checkbox', { name: /F2 Fret Slots/ })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: /B2 Index Pins/ })).toBeDisabled();
    // Collapsing hides the operations of a setup.
    await userEvent.click(
      within(browser).getByRole('button', { name: 'Operations of Backside (B1–B3)' }),
    );
    expect(screen.queryByRole('checkbox', { name: /B2 Index Pins/ })).not.toBeInTheDocument();
  });

  it('jumps to the end and switches between G-code and statistics', async () => {
    renderPanel();
    const slider = screen.getByRole('slider', { name: 'Toolpath progress' });
    fireEvent.change(slider, { target: { value: '3' } });
    await userEvent.click(screen.getByRole('button', { name: 'To the end' }));
    expect((await scene()).dataset.cursor).toBe(slider.getAttribute('max'));
    expect(screen.getByRole('tab', { name: 'G-code (mm)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Statistics' }));
    expect(screen.queryByRole('list', { name: 'G-code (mm)' })).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Statistics' })).toHaveTextContent('16000 rpm');
  });
});
