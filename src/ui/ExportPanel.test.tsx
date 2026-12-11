import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import { paramsFromPreset } from '../core/presets';
import { useDesignStore } from '../state/designStore';
import { ExportPanel } from './ExportPanel';
import * as download from './download';

describe('ExportPanel', () => {
  const params = paramsFromPreset('steel');
  const r = computeFretboard(params);
  if (!r.ok) throw new Error('invalid');

  it('downloads a DXF in the display unit by default', async () => {
    const spy = vi.spyOn(download, 'downloadFile').mockImplementation(() => {});
    render(<ExportPanel params={params} geometry={r.geometry} unit="mm" />);
    await userEvent.click(screen.getByRole('button', { name: 'Download DXF (2D)' }));
    expect(spy).toHaveBeenCalledWith(
      'fretboard-steel-645mm.dxf',
      expect.stringContaining('AC1009'),
      'application/dxf',
    );
  });

  it('downloads an STL in the chosen export unit', async () => {
    const spy = vi.spyOn(download, 'downloadFile').mockImplementation(() => {});
    render(<ExportPanel params={params} geometry={r.geometry} unit="mm" />);
    await userEvent.click(screen.getByRole('radio', { name: 'inch' }));
    await userEvent.click(screen.getByRole('button', { name: 'Download STL (3D)' }));
    const [name, data, mime] = spy.mock.calls[0]!;
    expect(name).toBe('fretboard-steel-25.3937in.stl');
    expect(data).toBeInstanceOf(Uint8Array);
    expect(mime).toBe('model/stl');
  });
});

describe('ExportPanel G-code', () => {
  const steel = paramsFromPreset('steel');
  const steelGeometry = () => {
    const r = computeFretboard(steel);
    if (!r.ok) throw new Error('invalid');
    return r.geometry;
  };

  it('downloads the backside program', async () => {
    const spy = vi.spyOn(download, 'downloadFile').mockImplementation(() => {});
    render(<ExportPanel params={steel} geometry={steelGeometry()} unit="mm" />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Download G-code: backside (B1–B3)' }),
    );
    const [name, data, mime] = spy.mock.calls[0]!;
    expect(name).toBe('fretboard-steel-645mm-backside.nc');
    expect(data).toContain('T22 M6');
    expect(data).toContain('(B3 Rough Contour)');
    expect(mime).toBe('text/plain');
  });

  it('downloads the frontside program in the export unit', async () => {
    const spy = vi.spyOn(download, 'downloadFile').mockImplementation(() => {});
    render(<ExportPanel params={steel} geometry={steelGeometry()} unit="mm" />);
    await userEvent.click(screen.getByRole('radio', { name: 'inch' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Download G-code: frontside (F1–F6)' }),
    );
    const [name, data] = spy.mock.calls[0]!;
    expect(name).toBe('fretboard-steel-25.3937in-frontside.nc');
    expect(data).toContain('\nG20\n');
    expect(data).toContain('T18 M6');
  });

  it('shows CAM issues instead of downloading', async () => {
    const params = { ...steel, fretSlotWidth: 0.5 };
    const r = computeFretboard(params);
    if (!r.ok) throw new Error('invalid');
    const spy = vi.spyOn(download, 'downloadFile').mockImplementation(() => {});
    render(<ExportPanel params={params} geometry={r.geometry} unit="mm" />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Download G-code: frontside (F1–F6)' }),
    );
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tool T18 (0.60 mm) is wider than the slot (0.50 mm).',
    );
  });

  it('refuses G-code while the material & blank settings are invalid', async () => {
    useDesignStore.setState((st) => ({ job: { ...st.job, blankThickness: -1 } }));
    const spy = vi.spyOn(download, 'downloadFile').mockImplementation(() => {});
    render(<ExportPanel params={steel} geometry={steelGeometry()} unit="mm" />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Download G-code: backside (B1–B3)' }),
    );
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The material & blank settings are invalid',
    );
  });
});
