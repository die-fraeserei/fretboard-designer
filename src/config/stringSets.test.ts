import file from './string-sets.json';
import {
  gaugesFor,
  loadStringSets,
  matchingStringSet,
  STRING_SETS,
  stringSetLabel,
  stringSetsFor,
} from './stringSets';

describe('string sets', () => {
  it('converts the gauges from inches (as on string packs) to mm', () => {
    const light = STRING_SETS.find((s) => s.id === 'acoustic-12-53')!;
    expect(light.gauges).toEqual([0.3048, 0.4064, 0.6096, 0.8128, 1.0668, 1.3462]);
    expect(stringSetLabel(light, 'de')).toBe('Light (12–53)');
  });

  it('has sets for classical, steel-string and electric guitars and basses', () => {
    expect(new Set(STRING_SETS.map((s) => s.category))).toEqual(
      new Set(['classical', 'steel', 'electric', 'bass']),
    );
    expect(stringSetsFor(4).every((s) => s.category === 'bass')).toBe(true);
    expect(stringSetsFor(6).length).toBeGreaterThan(5);
  });

  it('finds the set matching some gauges', () => {
    expect(matchingStringSet([1.143, 1.651, 2.032, 2.667])?.id).toBe('bass-45-105');
    expect(matchingStringSet([1.143, 1.651, 2.032, 2.7])).toBeUndefined();
  });

  it('takes the gauges for a string count from the first set, or extends the given ones', () => {
    expect(gaugesFor(4)).toEqual(stringSetsFor(4)[0]!.gauges);
    expect(gaugesFor(8, [0.3, 0.4, 0.6, 0.8, 1, 1.2, 1.4])).toEqual([
      0.3, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.4,
    ]);
  });

  it('rejects an invalid file, naming it', () => {
    expect(() => loadStringSets({ ...file, sets: [] })).toThrow(/string-sets\.json/);
    const twice = { ...file, sets: [file.sets[0], file.sets[0]] };
    expect(() => loadStringSets(twice)).toThrow(/duplicate set ids/);
    const tooFew = { ...file, sets: [{ ...file.sets[0], gauges: [0.01, 0.02, 0.03] }] };
    expect(() => loadStringSets(tooFew)).toThrow(/gauges/);
  });
});
