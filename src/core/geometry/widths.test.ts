import { computeFretboard } from '../fretboard';
import { paramsFromPreset } from '../presets';
import { validateParams } from '../validation';
import { resolveWidths, spreadsFromWidths, widthsFromSpreads } from './widths';

describe('width modes', () => {
  it('converts widths to string spreads and back without changing the board', () => {
    const steel = paramsFromPreset('steel');
    // 44 − 9 at the nut; at the saddle (y = L) the width is 2 · 54 − 44 = 64, minus 9.
    expect(spreadsFromWidths(steel)).toEqual({ stringSpreadAtNut: 35, stringSpreadAtSaddle: 55 });
    expect(
      widthsFromSpreads({ ...steel, stringSpreadAtNut: 35, stringSpreadAtSaddle: 55 }),
    ).toEqual({
      widthAtNut: 44,
      widthAt12: 54,
    });
  });

  it('derives the widths from the spreads and edges in strings mode only', () => {
    const p = paramsFromPreset('steel', {
      widthMode: 'strings',
      stringSpreadAtNut: 36,
      stringSpreadAtSaddle: 56,
      widthAtNut: 1,
      widthAt12: 1,
    });
    expect(resolveWidths(p)).toMatchObject({ widthAtNut: 45, widthAt12: 55 });
    expect(resolveWidths({ ...p, widthMode: 'width' })).toMatchObject({
      widthAtNut: 1,
      widthAt12: 1,
    });

    const r = computeFretboard(p);
    if (!r.ok) throw new Error('invalid');
    expect(r.params.widthAtNut).toBe(45);
    expect(r.geometry.stations.nut.width).toBe(45);
    // The outer strings are the spread apart at the nut.
    const s = r.geometry.strings;
    expect(s[0]!.line.a.x - s[5]!.line.a.x).toBeCloseTo(36, 9);
  });

  it('reports width problems on the string spreads in strings mode', () => {
    const p = paramsFromPreset('steel', { widthMode: 'strings', stringSpreadAtNut: 0 });
    expect(validateParams(p)).toEqual([{ field: 'stringSpreadAtNut', code: 'mustBePositive' }]);
    // A saddle spread far below the nut spread tapers the board to nothing before its end.
    const narrow = { ...p, stringSpreadAtNut: 35, stringSpreadAtSaddle: -60 };
    expect(validateParams(narrow).map((i) => i.field)).toEqual(['stringSpreadAtSaddle']);
  });
});
