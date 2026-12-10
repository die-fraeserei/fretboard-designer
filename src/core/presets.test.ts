import { PRESETS, paramsFromPreset, presetIds } from './presets';
import { validateParams } from './validation';
import { fretboardParamsSchema } from './params';

describe('presets', () => {
  it('provides nylon and steel-string guitar and bass presets', () => {
    expect(presetIds).toEqual(['nylon', 'steel', 'bass']);
  });

  it('nylon preset matches the specification', () => {
    expect(PRESETS.nylon.params).toMatchObject({
      scaleLength: 650,
      fretCount: 19,
      widthAtNut: 52,
      widthAt12: 62,
      radiusAtNut: null,
      radiusAt12: null,
      fretSlotWidth: 0.6,
      fretSlotDepth: 2.5,
      extraLength: 15,
      thickness: 5,
    });
  });

  it('steel preset matches the specification', () => {
    expect(PRESETS.steel.params).toMatchObject({
      scaleLength: 645,
      widthAtNut: 44,
      widthAt12: 54,
      thickness: 5,
      fretCount: 20,
      extraLength: 15,
      radiusAtNut: 406.5,
      radiusAt12: 406.5,
      fretSlotDepth: 2.5,
    });
  });

  it('bass preset is a 34" Precision-style board', () => {
    expect(PRESETS.bass.params).toMatchObject({
      scaleLength: 864,
      fretCount: 20,
      widthAtNut: 41.3,
      widthAt12: 55,
      radiusAtNut: 241.3,
      radiusAt12: 241.3,
      thickness: 5,
    });
  });

  it.each(presetIds)('%s preset is valid and matches the schema', (id) => {
    const p = paramsFromPreset(id);
    expect(validateParams(p)).toEqual([]);
    expect(fretboardParamsSchema.parse(p)).toEqual(p);
    expect(p.instrumentType).toBe(id);
  });

  it('paramsFromPreset returns an independent copy with overrides', () => {
    const p = paramsFromPreset('nylon', { fretCount: 20 });
    expect(p.fretCount).toBe(20);
    expect(PRESETS.nylon.params.fretCount).toBe(19);
  });
});
