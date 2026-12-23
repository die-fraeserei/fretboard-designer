import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeFretboard } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { paramsFromPreset } from '../core/presets';
import { standardSideDots } from '../core/sideDots';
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
    await userEvent.click(item('Frontside (F1–F7)'));
    const [name, data] = spy.mock.calls[0]!;
    expect(name).toBe('fretboard-steel-25.3937in-frontside.nc');
    expect(data).toContain('\nG20\n');
    expect(data).toContain('T18 M6');
  });

  it('switches the G-code to the Hammer HNC: a .zip with one .cnc file per tool', async () => {
    const spy = spyDownload();
    renderMenu();
    await openMenu();
    const machine = screen.getByRole('group', { name: 'Machine' });
    expect(within(machine).getByRole('menuitemradio', { name: 'MASSO' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await userEvent.click(within(machine).getByRole('menuitemradio', { name: 'Hammer HNC' }));
    expect(screen.getByRole('group', { name: 'G-code (Hammer HNC)' })).toBeInTheDocument();
    expect(item('Backside (B1–B3)')).toHaveTextContent('.zip');
    expect(screen.getByText(/One \.cnc file per tool/)).toBeInTheDocument();
    await userEvent.click(item('Backside (B1–B3)'));
    const [name, data, mime] = spy.mock.calls[0]!;
    expect(name).toBe('fretboard-steel-645mm-backside-hammer.zip');
    expect(mime).toBe('application/zip');
    const text = new TextDecoder().decode(data as Uint8Array);
    expect(text).toContain('1-1-fretboard-backside-25mm-face-mill.cnc');
    expect(text).toContain('1-2-fretboard-backside-6mm-flat-end-mill.cnc');
    expect(text).toContain('N25 T22 M6');
    expect(text).toContain('G0 G43 Z');
  });

  it('keeps the menu open and shows CAM issues instead of downloading', async () => {
    const spy = spyDownload();
    renderMenu({ ...steel, fretSlotWidth: 0.5 });
    await openMenu();
    await userEvent.click(item('Frontside (F1–F7)'));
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

describe('ExportMenu index pins (iteration 19)', () => {
  it('offers the fixture hole pattern only for own pin positions', async () => {
    const spy = spyDownload();
    const { unmount } = renderMenu();
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Fixture pin holes (DXF)' })).toBeNull();
    unmount();
    useDesignStore.getState().setPins({ pinMode: 'pairs' });
    renderMenu();
    await openMenu();
    await userEvent.click(item('Fixture pin holes (DXF)'));
    expect(spy).toHaveBeenCalledOnce();
    const [name, content] = spy.mock.calls[0]!;
    expect(name).toMatch(/fixture-pins\.dxf$/);
    expect(content).toContain('PIN_HOLES');
  });

  it('offers the drilling jig as DXF and G-code for every pin mode with holes (iteration 23)', async () => {
    useDesignStore.getState().setPins({ pinMode: 'none' });
    const spy = spyDownload();
    const { unmount } = renderMenu();
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Drilling jig (DXF)' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Drilling jig (J1–J2)' })).toBeNull();
    unmount();
    useDesignStore.getState().setPins({ pinMode: 'grid' });
    renderMenu();
    await openMenu();
    expect(item('Drilling jig (J1–J2)')).toHaveAttribute(
      'title',
      expect.stringContaining('from 5.00 mm plywood on the spoilboard'),
    );
    await userEvent.click(item('Drilling jig (DXF)'));
    await openMenu();
    await userEvent.click(item('Drilling jig (J1–J2)'));
    expect(spy).toHaveBeenCalledTimes(2);
    const [dxfName, dxf] = spy.mock.calls[0]!;
    expect(dxfName).toMatch(/drilling-jig\.dxf$/);
    expect(dxf).toContain('JIG_OUTLINE');
    const [ncName, nc] = spy.mock.calls[1]!;
    expect(ncName).toMatch(/drilling-jig\.nc$/);
    expect(nc).toContain('(J1 Jig Holes)');
  });

  it('offers the side-dot program while there are side dots (iteration 24)', async () => {
    const spy = spyDownload();
    const { unmount } = renderMenu();
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Side dots (S1)' })).toBeNull();
    unmount();
    const withDots = { ...steel, sideDots: true, sideDotFrets: standardSideDots(steel) };
    renderMenu(withDots);
    await openMenu();
    await userEvent.click(item('Side dots (S1)'));
    const [name, content] = spy.mock.calls[0]!;
    expect(name).toMatch(/side-dots\.nc$/);
    expect(content).toContain('(S1 Side Dots)');
  });

  it('refuses G-code while the index pins are invalid', async () => {
    useDesignStore.getState().setPins({ pinMode: 'free', pinPositions: [{ x: 0, y: 1 }] });
    const spy = spyDownload();
    renderMenu();
    await openMenu();
    await userEvent.click(item('Frontside (F1–F7)'));
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('The index pin settings are invalid');
  });
});

describe('ExportMenu preset', () => {
  const openDialog = async () => {
    await openMenu();
    await userEvent.click(item('Preset (JSON)'));
    return screen.getByRole('dialog', { name: 'Download as preset' });
  };

  it('asks for a name and downloads the geometry as <id>.json', async () => {
    const spy = spyDownload();
    renderMenu({ ...steel, scaleLength: 648 });
    const dialog = await openDialog();
    const name = within(dialog).getByLabelText('Name');
    expect(name).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Download' })).toBeDisabled();
    await userEvent.type(name, 'Meine Jumbo');
    expect(dialog).toHaveTextContent('File: meine-jumbo.json');
    expect(dialog).toHaveTextContent('add "meine-jumbo" to the list in src/config/presets.json');
    await userEvent.keyboard('{Enter}');
    const [file, text, mime] = spy.mock.calls[0]!;
    expect(file).toBe('meine-jumbo.json');
    expect(mime).toBe('application/json');
    const preset = JSON.parse(text as string);
    expect(preset).toMatchObject({
      version: 1,
      id: 'meine-jumbo',
      label: { de: 'Meine Jumbo', en: 'Meine Jumbo' },
      params: { scaleLength: 648, widthAtNut: 44 },
    });
    expect(preset.params).not.toHaveProperty('instrumentType');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('warns when the id is a preset that exists and refuses names without letters', async () => {
    renderMenu();
    const dialog = await openDialog();
    const name = within(dialog).getByLabelText('Name');
    await userEvent.type(name, 'Steel');
    expect(dialog).toHaveTextContent('A preset with the id "steel" already exists');
    await userEvent.clear(name);
    await userEvent.type(name, '?!');
    expect(dialog).toHaveTextContent('The name needs at least one letter or digit.');
    expect(within(dialog).getByRole('button', { name: 'Download' })).toBeDisabled();
  });

  it('closes on Escape and returns the focus to the Export button', async () => {
    const spy = spyDownload();
    renderMenu();
    await openDialog();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toHaveFocus();
    expect(spy).not.toHaveBeenCalled();
  });
});
