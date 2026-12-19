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
    await userEvent.click(screen.getByRole('radio', { name: 'Frontside (F1–F7)' }));
    expect((await scene()).dataset.ops).toBe('F1b,F2,F3,F4,F5,F6');
    expect(screen.getByRole('checkbox', { name: /F2 Fret Slots – T18 Ø 0.60 mm/ })).toBeChecked();
  });

  it('hides an operation when its checkbox is cleared', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('checkbox', { name: /B2 Index Pins/ }));
    expect((await scene()).dataset.ops).toBe('B1,B3');
  });

  it('simulates only the selected operations', async () => {
    renderPanel();
    const slider = screen.getByRole('slider', { name: 'Toolpath progress' });
    const allSeconds = Number(slider.getAttribute('max'));
    const allSegments = Number((await scene()).dataset.cursor);
    await userEvent.click(screen.getByRole('checkbox', { name: /B1 Planer/ }));
    // Without the planer the program time and the toolpath are shorter; the listing stays whole.
    expect(Number(slider.getAttribute('max'))).toBeLessThan(allSeconds);
    expect(Number((await scene()).dataset.cursor)).toBeLessThan(allSegments);
    await userEvent.click(screen.getByRole('button', { name: 'Back to start' }));
    await userEvent.click(screen.getByRole('button', { name: 'Step forward' }));
    // The first move of the simulation belongs to B2: its line comes after the planer's.
    const line = Number(currentLine()!.querySelector('.line-number')!.textContent);
    const b2 = within(listing())
      .getAllByRole('listitem')
      .findIndex((li) => /\(B2 Index Pins\)$/.test(li.textContent ?? ''));
    expect(line).toBeGreaterThan(b2 + 1);
  });

  it('resets the camera with the reset view button', async () => {
    renderPanel();
    expect((await scene()).dataset.resets).toBe('0');
    await userEvent.click(screen.getByRole('button', { name: 'Reset view' }));
    expect((await scene()).dataset.resets).toBe('1');
  });

  it('scrubs the playback position over the machining time and highlights the G-code line', async () => {
    renderPanel();
    const slider = screen.getByRole('slider', { name: 'Toolpath progress' });
    const totalSeconds = Number(slider.getAttribute('max'));
    expect(totalSeconds).toBeGreaterThan(60);
    const total = Number((await scene()).dataset.cursor);
    expect(total).toBeGreaterThan(50);
    fireEvent.change(slider, { target: { value: String(totalSeconds / 2) } });
    const half = Number((await scene()).dataset.cursor);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(total);
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^\d+:\d\d \/ \d+:\d\d$/),
    );
    const line = currentLine();
    expect(line).toBeDefined();
    expect(screen.getByText(/^Line \d+ of \d+$/)).toHaveTextContent(
      `Line ${line!.querySelector('.line-number')!.textContent} of`,
    );
    // Stepping goes from segment end to segment end.
    await userEvent.click(screen.getByRole('button', { name: 'Step forward' }));
    expect((await scene()).dataset.cursor).toBe(String(half + 1));
    await userEvent.click(screen.getByRole('button', { name: 'Step back' }));
    expect((await scene()).dataset.cursor).toBe(String(half));
    await userEvent.click(screen.getByRole('button', { name: 'Back to start' }));
    expect((await scene()).dataset.cursor).toBe('0');
    expect((await scene()).dataset.head).toBe('');
  });

  it('jumps to a G-code line when it is clicked', async () => {
    renderPanel();
    const items = within(listing()).getAllByRole('listitem');
    const target = items.find((li) => li.textContent?.endsWith('T1 M6'))!;
    await userEvent.click(target);
    expect(target).toHaveAttribute('aria-current', 'true');
    expect(Number((await scene()).dataset.cursor)).toBeGreaterThan(0);
  });

  it('plays the toolpath at the real machining time times the speed factor', () => {
    vi.useFakeTimers();
    try {
      renderPanel();
      const time = () => screen.getByTestId('cam-time').textContent!.split(' / ')[0];
      const speed = screen.getByRole('combobox', { name: 'Playback speed' });
      expect(speed).toHaveValue('25');
      fireEvent.change(speed, { target: { value: '1' } });
      fireEvent.click(screen.getByRole('button', { name: 'Back to start' }));
      expect(time()).toBe('0:00');
      fireEvent.click(screen.getByRole('button', { name: 'Play' }));
      expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
      // 1×: 10 s of playback are 10 s of machining.
      act(() => vi.advanceTimersByTime(10_000));
      expect(time()).toBe('0:10');
      // The tool moves along the segment in progress and the current feed is shown.
      expect(screen.getByTestId('cam-scene-stub').dataset.head).not.toBe('');
      expect(screen.getByTestId('cam-feed')).toHaveTextContent(
        /^(F \d+ mm\/min|Rapid 5000 mm\/min)$/,
      );
      // 10×: 1 s more is 10 s more.
      fireEvent.change(speed, { target: { value: '10' } });
      act(() => vi.advanceTimersByTime(1_000));
      expect(time()).toBe('0:20');
      fireEvent.change(speed, { target: { value: '500' } });
      act(() => vi.advanceTimersByTime(60_000));
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
      expect(time()).toBe(screen.getByTestId('cam-time').textContent!.split(' / ')[1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows CAM issues instead of the preview', async () => {
    renderPanel({ ...paramsFromPreset('steel'), fretSlotWidth: 0.5 });
    await userEvent.click(screen.getByRole('radio', { name: 'Frontside (F1–F7)' }));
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
    const browser = screen.getByRole('navigation', { name: 'Operations' });
    const front = within(browser).getByRole('button', { name: 'Operations of Frontside (F1–F7)' });
    expect(front).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(front);
    expect(front).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('checkbox', { name: /F2 Fret Slots/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'Frontside (F1–F7)' }));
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
    const total = (await scene()).dataset.cursor;
    fireEvent.change(slider, { target: { value: '3' } });
    expect((await scene()).dataset.cursor).not.toBe(total);
    await userEvent.click(screen.getByRole('button', { name: 'To the end' }));
    expect((await scene()).dataset.cursor).toBe(total);
    expect(slider).toHaveValue(slider.getAttribute('max'));
    expect(screen.getByRole('tab', { name: 'G-code (mm)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Statistics' }));
    expect(screen.queryByRole('list', { name: 'G-code (mm)' })).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Statistics' })).toHaveTextContent('16000 rpm');
  });
});
