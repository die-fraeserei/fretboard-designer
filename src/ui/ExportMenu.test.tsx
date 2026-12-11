import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { paramsFromPreset } from '../core/presets';
import type { LengthUnit } from '../core/units';
import { useDesignStore } from '../state/designStore';
import * as download from './download';
import { ExportMenu } from './ExportMenu';

const steel = paramsFromPreset('steel');

function renderMenu(params: FretboardParams = steel, unit: LengthUnit = 'mm') {
  return render(<ExportMenu result={computeFretboard(params)} unit={unit} />);
}
const openMenu = () => userEvent.click(screen.getByRole('button', { name: 'Export' }));
const item = (name: string) => screen.getByRole('menuitem', { name });
const spyDownload = () => vi.spyOn(download, 'downloadFile').mockImplementation(() => {});

describe('ExportMenu', () => {
  it('opens a menu with the export unit, the CAD files and the G-code programs', async () => {
    renderMenu();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await openMenu();
    expect(screen.getByRole('button', { name: 'Export' })).toHaveAttribute('aria-expanded', 'true');
    const unit = screen.getByRole('group', { name: 'Export unit' });
    expect(unit).toHaveTextContent('mm');
    expect(screen.getByRole('menuitemradio', { name: 'mm' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('group', { name: 'CAD' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'G-code (MASSO)' })).toBeInTheDocument();
    // The first download gets the focus.
    expect(item('DXF – top view (2D)')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(item('STL – 3D mesh')).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toHaveFocus();
  });

  it('downloads a DXF in the display unit and closes', async () => {
    const spy = spyDownload();
    renderMenu();
    await openMenu();
    await userEvent.click(item('DXF – top view (2D)'));
    expect(spy).toHaveBeenCalledWith(
      'fretboard-steel-645mm.dxf',
      expect.stringContaining('AC1009'),
      'application/dxf',
    );
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('downloads an STL in the chosen export unit, keeping the menu open while choosing', async () => {
    const spy = spyDownload();
    renderMenu();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'inch' }));
    expect(screen.getByRole('menuitemradio', { name: 'inch' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await userEvent.click(item('STL – 3D mesh'));
    const [name, data, mime] = spy.mock.calls[0]!;
    expect(name).toBe('fretboard-steel-25.3937in.stl');
    expect(data).toBeInstanceOf(Uint8Array);
    expect(mime).toBe('model/stl');
  });

  it('follows a change of the display unit', async () => {
    const { rerender } = renderMenu();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'inch' }));
    rerender(<ExportMenu result={computeFretboard(steel)} unit="in" />);
    rerender(<ExportMenu result={computeFretboard(steel)} unit="mm" />);
    expect(screen.getByRole('menuitemradio', { name: 'mm' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('is disabled while the design is invalid', () => {
    renderMenu({ ...steel, scaleLength: -1 });
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
  });
});

describe('ExportMenu G-code', () => {
  it('downloads the backside program', async () => {
    const spy = spyDownload();
    renderMenu();
    await openMenu();
    await userEvent.click(item('Backside (B1–B3)'));
    const [name, data, mime] = spy.mock.calls[0]!;
    expect(name).toBe('fretboard-steel-645mm-backside.nc');
    expect(data).toContain('T22 M6');
    expect(data).toContain('(B3 Rough Contour)');
    expect(mime).toBe('text/plain');
  });

  it('downloads the frontside program in the export unit', async () => {
    const spy = spyDownload();
    renderMenu();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'inch' }));
    await userEvent.click(item('Frontside (F1–F6)'));
    const [name, data] = spy.mock.calls[0]!;
    expect(name).toBe('fretboard-steel-25.3937in-frontside.nc');
    expect(data).toContain('\nG20\n');
    expect(data).toContain('T18 M6');
  });

  it('keeps the menu open and shows CAM issues instead of downloading', async () => {
    const spy = spyDownload();
    renderMenu({ ...steel, fretSlotWidth: 0.5 });
    await openMenu();
    await userEvent.click(item('Frontside (F1–F6)'));
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tool T18 (0.60 mm) is wider than the slot (0.50 mm).',
    );
  });

  it('refuses G-code while the material & blank settings are invalid', async () => {
    useDesignStore.setState((st) => ({ job: { ...st.job, blankThickness: -1 } }));
    const spy = spyDownload();
    renderMenu();
    await openMenu();
    await userEvent.click(item('Backside (B1–B3)'));
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The material & blank settings are invalid',
    );
  });
});
