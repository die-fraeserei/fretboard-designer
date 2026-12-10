import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import { paramsFromPreset } from '../core/presets';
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
