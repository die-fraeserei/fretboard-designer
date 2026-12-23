import { withoutStrings } from './test-utils';
import presetConfig from '../config/presets.json';
import steelFile from '../config/presets/steel.json';
import {
  DEFAULT_PRESET,
  loadPresets,
  PRESETS,
  paramsFromPreset,
  presetFileFor,
  presetFileSchema,
  presetIdFromName,
  presetIds,
  presetLabel,
  serializePreset,
} from './presets';
import { validateParams } from './validation';
import { fretboardParamsSchema } from './params';

const BUILT_IN = ['nylon', 'steel', 'steel-multiscale', 'bass'];

describe('presets', () => {
  it('provides nylon and steel-string guitar and bass presets', () => {
    // Own presets may be listed after the built-in ones.
    expect(presetIds.slice(0, BUILT_IN.length)).toEqual(BUILT_IN);
  });

  it('multiscale preset: 26.5″ bass, 25.5″ treble, fret 7 perpendicular (iteration 22)', () => {
    expect(paramsFromPreset('steel-multiscale')).toMatchObject({
      multiscale: true,
      scaleBass: 673.1,
      scaleTreble: 647.7,
      perpendicularFret: 7,
      fretCount: 20,
      widthAtNut: 44,
      widthAt12: 54,
    });
  });

  it('nylon preset matches the specification', () => {
    expect(paramsFromPreset('nylon')).toMatchObject({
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
    expect(paramsFromPreset('steel')).toMatchObject({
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
    expect(paramsFromPreset('bass')).toMatchObject({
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
    expect(PRESETS.get('nylon')!.params.fretCount).toBe(19);
  });
});

describe('preset files', () => {
  const files = (extra: Record<string, unknown> = {}) => ({
    '../config/presets/steel.json': steelFile,
    ...extra,
  });
  const config = (ids: string[]) => ({ version: 1, presets: ids });

  it('loads the presets in the order of the config; the first is the default', () => {
    expect(presetIds).toEqual(presetConfig.presets);
    expect(DEFAULT_PRESET).toBe('nylon');
  });

  it('labels every built-in preset in German and English', () => {
    for (const id of BUILT_IN) {
      expect(PRESETS.get(id)!.label).toEqual({ de: expect.any(String), en: expect.any(String) });
    }
    expect(presetLabel('steel', 'de')).toBe('Westerngitarre (Stahlsaiten)');
    expect(presetLabel('steel', 'en')).toBe('Steel-string guitar');
  });

  it('falls back to the other language for a missing label', () => {
    const file = { ...steelFile, id: 'only-en', label: { en: 'Only English' } };
    const [p] = loadPresets(config(['only-en']), { '../config/presets/only-en.json': file });
    expect(p!.label).toEqual({ en: 'Only English' });
  });

  it('only loads the presets listed in the config', () => {
    const extra = { '../config/presets/other.json': { ...steelFile, id: 'other' } };
    expect(loadPresets(config(['steel']), files(extra)).map((p) => p.id)).toEqual(['steel']);
  });

  it('rejects a listed preset without a file, naming it', () => {
    expect(() => loadPresets(config(['steel', 'jumbo']), files())).toThrow(
      'Preset "jumbo" is listed in presets.json, but src/config/presets/jumbo.json is missing',
    );
  });

  it('assumes six strings for a file without string parameters (before iteration 15)', () => {
    const params = withoutStrings(steelFile.params);
    const [preset] = loadPresets(
      config(['steel']),
      files({ '../config/presets/steel.json': { ...steelFile, params } }),
    );
    expect(preset!.params.stringCount).toBe(6);
    expect(preset!.params.stringSpacing).toBe('equal');
    expect(preset!.params.stringGauges).toHaveLength(6);
  });

  it('points to a file whose name does not match its id', () => {
    const files = { '../config/presets/martind-28.json': { ...steelFile, id: 'martin-d28' } };
    expect(() => loadPresets(config(['martin-d28']), files)).toThrow(
      'Preset "martin-d28" is listed in presets.json, but src/config/presets/martin-d28.json is missing ' +
        '(src/config/presets/martind-28.json has the id "martin-d28": rename it to martin-d28.json)',
    );
  });

  it('rejects malformed files, a wrong id and invalid geometry, naming the file', () => {
    const bad = (file: unknown) => () =>
      loadPresets(config(['steel']), { '../config/presets/steel.json': file });
    expect(bad({ ...steelFile, params: { ...steelFile.params, scaleLength: 'x' } })).toThrow(
      /Invalid preset src\/config\/presets\/steel.json: params.scaleLength/,
    );
    expect(bad({ ...steelFile, params: { ...steelFile.params, colour: 'red' } })).toThrow(
      /steel.json/,
    );
    expect(bad({ ...steelFile, label: {} })).toThrow(/needs a label in de or en/);
    expect(bad({ ...steelFile, id: 'nylon' })).toThrow(/id "nylon" must be "steel"/);
    expect(bad({ ...steelFile, params: { ...steelFile.params, fretSlotDepth: 9 } })).toThrow(
      /steel.json: fretSlotDepth/,
    );
  });

  it('rejects an invalid config', () => {
    expect(() => loadPresets(config(['steel', 'steel']), files())).toThrow(/duplicate preset ids/);
    expect(() => loadPresets({ version: 2, presets: [] }, files())).toThrow(
      /Invalid src\/config\/presets.json/,
    );
  });
});

describe('downloading a preset', () => {
  it('derives the id from the name', () => {
    expect(presetIdFromName('Meine Jumbo 25½"')).toBe('meine-jumbo-25');
    expect(presetIdFromName('Größe Übung')).toBe('groesse-uebung');
    expect(presetIdFromName('Café crème')).toBe('cafe-creme');
    expect(presetIdFromName(' ?! ')).toBe('');
  });

  it('writes the current geometry in the preset format, loadable like a built-in preset', () => {
    const params = paramsFromPreset('steel', { scaleLength: 648, fretCount: 21 });
    const file = presetFileFor(params, 'My Jumbo')!;
    expect(file.id).toBe('my-jumbo');
    expect(file.label).toEqual({ de: 'My Jumbo', en: 'My Jumbo' });
    expect(file.params).not.toHaveProperty('instrumentType');
    expect(Object.keys(file.params)).toEqual(Object.keys(steelFile.params));
    const text = serializePreset(file);
    expect(text.endsWith('}\n')).toBe(true);
    const parsed = presetFileSchema.parse(JSON.parse(text));
    const [loaded] = loadPresets(
      { version: 1, presets: ['my-jumbo'] },
      { '../config/presets/my-jumbo.json': parsed },
    );
    expect(loaded!.params).toEqual({ ...params, instrumentType: 'my-jumbo' });
  });

  it('refuses a name without letters or digits', () => {
    expect(presetFileFor(paramsFromPreset('steel'), '  ')).toBeNull();
  });
});
