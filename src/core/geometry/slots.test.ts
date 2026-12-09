import fc from 'fast-check';
import { paramsFromPreset } from '../presets';
import { validParamsArb } from '../test-utils';
import { halfWidthAt } from './outline';
import { slotBottomZ, slots } from './slots';
import { surfaceZ } from './surface';

describe('slots', () => {
  it('creates one through slot per fret, ending at the board edges', () => {
    const p = paramsFromPreset('nylon');
    const s = slots(p);
    expect(s).toHaveLength(19);
    for (const slot of s) {
      expect(slot).toMatchObject({ kind: 'fret', width: 0.6, depth: 2.5, blind: false });
      expect(slot.xMax).toBeCloseTo(halfWidthAt(p, slot.y), 12);
      expect(slot.xMin).toBeCloseTo(-halfWidthAt(p, slot.y), 12);
    }
  });

  it('stops blind slots bindingWidth inside the narrower slot edge', () => {
    const p = paramsFromPreset('steel', { blindBinding: true, bindingWidth: 2 });
    const first = slots(p)[0]!;
    const hwNarrow = halfWidthAt(p, first.y - 0.3);
    expect(first.blind).toBe(true);
    expect(first.xMax).toBeCloseTo(hwNarrow - 2, 12);
    expect(first.xMin).toBeCloseTo(-(hwNarrow - 2), 12);
  });

  it('follows the radius: the slot bottom is a constant depth below the surface', () => {
    const p = paramsFromPreset('steel');
    const slot = slots(p)[11]!;
    for (const x of [slot.xMin, -10, 0, 7, slot.xMax]) {
      expect(surfaceZ(p, x, slot.y) - slotBottomZ(p, slot, x)).toBeCloseTo(2.5, 12);
    }
    expect(slotBottomZ(p, slot, slot.xMax)).toBeCloseTo(2.5, 9); // edge: T − depth
  });

  it('has no slots on a fretless board, unless fret lines are enabled', () => {
    expect(slots(paramsFromPreset('nylon', { fretless: true }))).toEqual([]);
    const lines = slots(
      paramsFromPreset('nylon', {
        fretless: true,
        fretLines: true,
        fretLineWidth: 0.8,
        fretLineDepth: 1.2,
      }),
    );
    expect(lines).toHaveLength(19);
    expect(lines[0]).toMatchObject({ kind: 'fretLine', width: 0.8, depth: 1.2 });
  });

  it('property: slots lie within the board and keep at least the binding width to the edges', () => {
    fc.assert(
      fc.property(validParamsArb, (p) => {
        for (const s of slots(p)) {
          const hwMin = Math.min(
            halfWidthAt(p, s.y - s.width / 2),
            halfWidthAt(p, s.y + s.width / 2),
          );
          if (s.blind) {
            expect(hwMin - s.xMax).toBeGreaterThanOrEqual(p.bindingWidth - 1e-9);
            expect(s.xMin + hwMin).toBeGreaterThanOrEqual(p.bindingWidth - 1e-9);
          }
          expect(s.xMax).toBeLessThanOrEqual(halfWidthAt(p, s.y) + 1e-9);
          expect(s.xMin).toBeCloseTo(-s.xMax, 12);
          expect(slotBottomZ(p, s, s.xMax)).toBeGreaterThan(0);
        }
      }),
    );
  });
});
