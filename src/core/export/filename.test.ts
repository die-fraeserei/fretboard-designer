import { paramsFromPreset } from '../presets';
import { exportFilename } from './filename';

describe('exportFilename', () => {
  it('names files after type, scale and unit', () => {
    expect(exportFilename(paramsFromPreset('steel'), 'mm', 'dxf')).toBe(
      'fretboard-steel-645mm.dxf',
    );
    expect(exportFilename(paramsFromPreset('nylon'), 'in', 'stl')).toBe(
      'fretboard-nylon-25.5906in.stl',
    );
  });

  it('sanitizes unusual instrument types', () => {
    const p = paramsFromPreset('nylon', { instrumentType: ' My Bass/5 ' });
    expect(exportFilename(p, 'mm', 'dxf')).toBe('fretboard-my-bass-5-650mm.dxf');
    expect(exportFilename(paramsFromPreset('nylon', { instrumentType: '' }), 'mm', 'dxf')).toBe(
      'fretboard-custom-650mm.dxf',
    );
  });
});
