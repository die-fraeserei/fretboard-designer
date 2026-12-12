import { z } from 'zod';
import file from './string-sets.json';
import { MAX_STRINGS, MIN_STRINGS } from '../core/params';
import { toMm } from '../core/units';

/**
 * String sets (docs/design.md §6.3, iteration 15) from `src/config/string-sets.json`: common sets for
 * classical, steel-string and electric guitars and basses. The gauges are listed as on string packs:
 * from string 1 (the highest, treble) to the lowest, in the file's unit (inches). Choosing a set fills
 * the gauge fields, which can then be changed freely. Validated when the app starts.
 */

export const STRING_SET_CATEGORIES = ['classical', 'steel', 'electric', 'bass'] as const;
export type StringSetCategory = (typeof STRING_SET_CATEGORIES)[number];

const setSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    category: z.enum(STRING_SET_CATEGORIES),
    label: z.object({ de: z.string().min(1), en: z.string().min(1) }).strict(),
    gauges: z.array(z.number().positive().max(0.25)).min(MIN_STRINGS).max(MAX_STRINGS),
  })
  .strict();

export const stringSetsFileSchema = z
  .object({ version: z.literal(1), unit: z.enum(['in', 'mm']), sets: z.array(setSchema).min(1) })
  .strict()
  .refine((f) => new Set(f.sets.map((s) => s.id)).size === f.sets.length, 'duplicate set ids');

export interface StringSet {
  id: string;
  category: StringSetCategory;
  label: { de: string; en: string };
  /** Gauges in mm, from string 1 (treble) to the lowest string. */
  gauges: number[];
}

/** Parses the file and converts the gauges to mm; throws with the file name on an invalid file. */
export function loadStringSets(data: unknown): StringSet[] {
  const parsed = stringSetsFileSchema.safeParse(data);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid src/config/string-sets.json: ${msg}`);
  }
  const { unit, sets } = parsed.data;
  // Round to 1/10000 mm so inch values convert back exactly.
  const mm = (v: number) => Math.round(toMm(v, unit) * 1e4) / 1e4;
  return sets.map((s) => ({ ...s, gauges: s.gauges.map(mm) }));
}

export const STRING_SETS: readonly StringSet[] = loadStringSets(file);

export function stringSetsFor(count: number): StringSet[] {
  return STRING_SETS.filter((s) => s.gauges.length === count);
}

/** The set whose gauges equal these, if any (within 1/1000 mm). */
export function matchingStringSet(gauges: readonly number[]): StringSet | undefined {
  return STRING_SETS.find(
    (s) =>
      s.gauges.length === gauges.length &&
      s.gauges.every((g, i) => Math.abs(g - gauges[i]!) < 1e-3),
  );
}

export function stringSetLabel(set: StringSet, language: string): string {
  return language.startsWith('de') ? set.label.de : set.label.en;
}

/**
 * Gauges for a string count: the first set with that many strings, or else the given gauges
 * shortened or extended (by repeating the lowest string) to the count.
 */
export function gaugesFor(count: number, current: readonly number[] = []): number[] {
  const set = stringSetsFor(count)[0];
  if (set) return [...set.gauges];
  const base = current.length > 0 ? [...current] : [...STRING_SETS[0]!.gauges];
  while (base.length < count) base.push(base[base.length - 1]!);
  return base.slice(0, count);
}
