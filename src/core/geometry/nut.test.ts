import { computeFretboard, type FretboardGeometry } from '../fretboard';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { completeParams } from '../stringParams';
import { validateParams } from '../validation';
import { boardStart } from './outline';
import { crownRiseAt, crownThicknessAt } from './surface';

function geometryOf(p: FretboardParams): FretboardGeometry {
  const r = computeFretboard(p);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.geometry;
}

const codes = (p: FretboardParams) => validateParams(p).map((i) => `${i.field}:${i.code}`);

describe('zero fret and nut slot (iteration 16)', () => {
  const steel = paramsFromPreset('steel');

  it('extends the board before the scale origin', () => {
    expect(boardStart(steel)).toBe(0);
    expect(boardStart({ ...steel, nutSlot: true })).toBe(-4.8);
    // The nut stands against the head end, 3 mm before the zero fret …
    expect(boardStart({ ...steel, zeroFret: true })).toBe(-3);
    // … or sits in the nut slot, whose front face is 3 mm before it.
    expect(boardStart({ ...steel, zeroFret: true, nutSlot: true })).toBeCloseTo(-7.8, 12);
    // A fretless board has no zero fret.
    expect(boardStart({ ...steel, zeroFret: true, fretless: true })).toBe(0);

    const plain = geometryOf(steel);
    const g = geometryOf({ ...steel, zeroFret: true });
    expect(g.start).toBe(-3);
    expect(g.end).toBe(plain.end);
    expect(g.length).toBeCloseTo(plain.length + 3, 9);
    expect(g.outline[0]!.y).toBe(-3);
    // The frets do not move: y = 0 stays the scale origin.
    expect(g.frets).toEqual(plain.frets);
  });

  it('adds the zero-fret slot at y = 0, with its own depth if set', () => {
    const g = geometryOf({ ...steel, zeroFret: true });
    expect(g.slots).toHaveLength(steel.fretCount + 1);
    expect(g.slots[0]).toMatchObject({ fret: 0, y: 0, width: 0.6, depth: steel.fretSlotDepth });
    const own = geometryOf({ ...steel, zeroFret: true, zeroFretSlotDepth: 3 });
    expect(own.slots[0]!.depth).toBe(3);
    expect(own.slots[1]!.depth).toBe(steel.fretSlotDepth);
  });

  it('places the nut slot at the scale origin, or the distance to the nut before a zero fret', () => {
    const alone = geometryOf({ ...steel, nutSlot: true }).nutSlot!;
    expect(alone).toMatchObject({ yStart: -4.8, yEnd: 0, depth: 3 });
    // Depth below the crown at the front face, flat bottom.
    expect(alone.bottomZ).toBeCloseTo(crownThicknessAt(steel, 0) - 3, 12);

    const withZero = geometryOf({ ...steel, nutSlot: true, zeroFret: true }).nutSlot!;
    expect(withZero.yStart).toBeCloseTo(-7.8, 12);
    expect(withZero.yEnd).toBe(-3);
    expect(geometryOf(steel).nutSlot).toBeNull();
  });

  it('validates the sizes', () => {
    const zero = { ...steel, zeroFret: true };
    const nut = { ...steel, nutSlot: true };
    // At least 2.5 mm (limits.json), with or without a nut slot.
    expect(codes({ ...zero, zeroFretNutDistance: 2.5 })).toEqual([]);
    for (const p of [zero, { ...zero, nutSlot: true }]) {
      expect(validateParams({ ...p, zeroFretNutDistance: 2.4 })).toEqual([
        { field: 'zeroFretNutDistance', code: 'zeroFretTooClose', values: { min: 2.5 } },
      ]);
    }
    expect(codes({ ...zero, zeroFretSlotDepth: 0 })).toEqual(['zeroFretSlotDepth:mustBePositive']);
    expect(codes({ ...zero, zeroFretSlotDepth: 6 })).toEqual([
      'zeroFretSlotDepth:slotDepthTooDeep',
    ]);
    // Narrower than the 2 mm cutter of operation F7.
    expect(validateParams({ ...nut, nutSlotWidth: 1.5 })).toEqual([
      { field: 'nutSlotWidth', code: 'nutSlotTooNarrow', values: { min: 2 } },
    ]);
    expect(codes({ ...nut, nutSlotWidth: 2 })).toEqual([]);
    expect(codes({ ...nut, nutSlotDepth: 0 })).toEqual(['nutSlotDepth:mustBePositive']);
    expect(codes({ ...nut, nutSlotDepth: crownRiseAt(steel, 0) })).toEqual([
      'nutSlotDepth:nutSlotTooShallow',
    ]);
    expect(codes({ ...nut, nutSlotDepth: crownThicknessAt(steel, 0) })).toEqual([
      'nutSlotDepth:slotDepthTooDeep',
    ]);
    // Switched off, the sizes are not checked.
    expect(codes({ ...steel, nutSlotWidth: 0, zeroFretNutDistance: 0 })).toEqual([]);
  });

  it('completes data from before: no zero fret, no nut slot', () => {
    const old: Partial<FretboardParams> = { ...steel };
    for (const k of [
      'zeroFret',
      'zeroFretNutDistance',
      'zeroFretSlotDepth',
      'nutSlot',
      'nutSlotWidth',
      'nutSlotDepth',
    ] as const) {
      delete old[k];
    }
    expect(completeParams(old as FretboardParams)).toEqual(steel);
  });

  it('leaves wood before the nut slot with an extension', () => {
    const alone = geometryOf({ ...steel, nutSlot: true, nutSlotExtension: 3 });
    expect(alone.start).toBeCloseTo(-7.8, 12);
    expect(alone.nutSlot).toMatchObject({ yEnd: 0, headWall: true });
    expect(alone.nutSlot!.yStart).toBeCloseTo(-4.8, 12);
    expect(geometryOf({ ...steel, nutSlot: true }).nutSlot!.headWall).toBe(false);

    // With a zero fret, the nut slot stays 3 mm before it; the board gets longer.
    const g = geometryOf({ ...steel, zeroFret: true, nutSlot: true, nutSlotExtension: 3 });
    expect(g.start).toBeCloseTo(-10.8, 12);
    expect(g.nutSlot!.yStart).toBeCloseTo(-7.8, 12);
    expect(g.nutSlot!.yEnd).toBe(-3);
    expect(codes({ ...steel, nutSlot: true, nutSlotExtension: -1 })).toEqual([
      'nutSlotExtension:mustNotBeNegative',
    ]);
  });
});
