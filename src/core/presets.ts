import { z } from 'zod';
import presetConfig from '../config/presets.json';
import { storedParamsSchema, type FretboardParams, type StoredParams } from './params';
import { completeStrings, type StringParams } from './stringParams';
import { validateParams } from './validation';

/**
 * Instrument presets (docs/design.md §5, iteration 13). Each preset is a JSON file
 * `src/config/presets/<id>.json`; `src/config/presets.json` lists the presets to load and their
 * order (the first is the default). Both are validated when the app starts: a missing, malformed or
 * geometrically invalid preset stops the app with an error naming the file.
 *
 * To add a preset (e.g. one downloaded with "Export → Preset"), put its file into
 * `src/config/presets/` and add its id to `presets.json`.
 */

const presetIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'lowercase letters, digits and -');

/** Labels per language; a missing language falls back to the other one. */
const labelSchema = z
  .object({ de: z.string().min(1).optional(), en: z.string().min(1).optional() })
  .strict()
  .refine((l) => l.de !== undefined || l.en !== undefined, 'needs a label in de or en');

/**
 * The geometry of a preset: all parameters except the instrument type, which is the preset id. The
 * string parameters may be missing (files from before iteration 15): six strings are assumed then.
 */
const presetParamsSchema = storedParamsSchema.omit({ instrumentType: true }).strict();

export const presetFileSchema = z
  .object({
    version: z.literal(1),
    id: presetIdSchema,
    label: labelSchema,
    params: presetParamsSchema,
  })
  .strict();

export const presetConfigSchema = z
  .object({ version: z.literal(1), presets: z.array(presetIdSchema).min(1) })
  .strict()
  .refine((c) => new Set(c.presets).size === c.presets.length, 'duplicate preset ids');

export type PresetFile = z.infer<typeof presetFileSchema>;
export type PresetId = string;

export interface InstrumentPreset {
  id: PresetId;
  label: PresetFile['label'];
  params: FretboardParams;
}

const message = (e: z.ZodError) =>
  e.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');

/**
 * Loads the presets listed in the config from the given files (keyed by path, as returned by
 * `import.meta.glob`). Throws on the first problem, naming the file.
 */
export function loadPresets(config: unknown, files: Record<string, unknown>): InstrumentPreset[] {
  const parsedConfig = presetConfigSchema.safeParse(config);
  if (!parsedConfig.success) {
    throw new Error(`Invalid src/config/presets.json: ${message(parsedConfig.error)}`);
  }
  const byId = new Map(
    Object.entries(files).map(([path, data]) => [path.replace(/^.*\/|\.json$/g, ''), data]),
  );
  return parsedConfig.data.presets.map((id) => {
    const name = `src/config/presets/${id}.json`;
    if (!byId.has(id)) {
      // A common slip: the file was renamed, so its name no longer matches its id.
      const misnamed = Object.entries(files).find(
        ([, data]) => (data as { id?: unknown } | null)?.id === id,
      );
      const hint = misnamed
        ? ` (src/config/presets/${misnamed[0].replace(/^.*\//, '')} has the id "${id}": rename it to ${id}.json)`
        : '';
      throw new Error(`Preset "${id}" is listed in presets.json, but ${name} is missing${hint}`);
    }
    const parsed = presetFileSchema.safeParse(byId.get(id));
    if (!parsed.success) throw new Error(`Invalid preset ${name}: ${message(parsed.error)}`);
    const file = parsed.data;
    if (file.id !== id) throw new Error(`Invalid preset ${name}: id "${file.id}" must be "${id}"`);
    const params: FretboardParams = completeStrings({ instrumentType: id, ...file.params });
    const issues = validateParams(params);
    if (issues.length > 0) {
      const list = issues.map((i) => `${i.field} (${i.code})`).join(', ');
      throw new Error(`Invalid preset ${name}: ${list}`);
    }
    return { id, label: file.label, params };
  });
}

const PRESET_FILES = import.meta.glob<unknown>('../config/presets/*.json', {
  eager: true,
  import: 'default',
});

const PRESET_LIST = loadPresets(presetConfig, PRESET_FILES);

export const PRESETS: ReadonlyMap<PresetId, InstrumentPreset> = new Map(
  PRESET_LIST.map((p) => [p.id, p]),
);

export const presetIds: PresetId[] = PRESET_LIST.map((p) => p.id);

/** The first preset of the config. */
export const DEFAULT_PRESET: PresetId = presetIds[0]!;

export function isPresetId(id: string): boolean {
  return PRESETS.has(id);
}

/** A fresh, mutable copy of a preset's parameters, optionally with overrides. */
export function paramsFromPreset(
  id: PresetId,
  overrides: Partial<FretboardParams> = {},
): FretboardParams {
  const preset = PRESETS.get(id);
  if (!preset) throw new Error(`unknown preset "${id}"`);
  return { ...preset.params, ...overrides };
}

/** The label of a preset in the given language, falling back to the other language. */
export function presetLabel(id: PresetId, language: string): string {
  const label = PRESETS.get(id)?.label;
  if (!label) return id;
  return (language.startsWith('en') ? label.en : label.de) ?? label.en ?? label.de ?? id;
}

/** Turns a preset name into an id / file name: "Meine Jumbo 25½" → "meine-jumbo-25". */
export function presetIdFromName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * The preset file for the current parameters ("Export → Preset"), in the same format as the
 * built-in presets. The name is used as the label in both languages. Returns null if the name
 * gives no usable id.
 */
export function presetFileFor(params: FretboardParams, name: string): PresetFile | null {
  const id = presetIdFromName(name);
  if (!presetIdSchema.safeParse(id).success) return null;
  const label = name.trim();
  // Spread in the order of the schema, so the file reads like the built-in ones.
  const geometry = Object.fromEntries(
    Object.keys(presetParamsSchema.shape).map((k) => [k, params[k as keyof FretboardParams]]),
  ) as PresetFile['params'];
  return { version: 1, id, label: { de: label, en: label }, params: geometry };
}

export function serializePreset(file: PresetFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * Completes stored or shared params (§5): missing string parameters (data from before iteration 15)
 * come from the preset the design was derived from, or are the defaults.
 */
export function completeStoredParams(p: StoredParams): FretboardParams {
  const preset = PRESETS.get(p.instrumentType);
  const defaults: StringParams | undefined = preset && {
    stringCount: preset.params.stringCount,
    stringSpacing: preset.params.stringSpacing,
    stringGauges: preset.params.stringGauges,
  };
  return completeStrings(p, defaults);
}
