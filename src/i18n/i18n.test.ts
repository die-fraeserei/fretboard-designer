import en from './locales/en.json';
import de from './locales/de.json';
import { PARAM_KEYS, VALIDATION_CODES } from '../core/params';
import { presetIds } from '../core/presets';
import { MATERIALS } from '../config/cam';
import { JOB_LENGTH_KEYS, JOB_VALIDATION_CODES } from '../core/jobParams';
import { DEFAULT_LANGUAGE, initialLanguage, LANGUAGE_STORAGE_KEY } from '.';

type Tree = { [key: string]: string | Tree };

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
  );
}

const enKeys = new Set(keys(en));

describe('initial language', () => {
  it('is German when nothing is stored', () => {
    localStorage.clear();
    expect(DEFAULT_LANGUAGE).toBe('de');
    expect(initialLanguage()).toBe('de');
  });

  it('is the stored language if it is supported', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    expect(initialLanguage()).toBe('en');
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
    expect(initialLanguage()).toBe('de');
  });
});

describe('locales', () => {
  it('German has no keys that are missing in English (English is the source)', () => {
    expect(keys(de).filter((k) => !enKeys.has(k))).toEqual([]);
  });

  it('German translates every English key', () => {
    const deKeys = new Set(keys(de));
    expect([...enKeys].filter((k) => !deKeys.has(k))).toEqual([]);
  });

  it('translations keep the placeholders of the English text', () => {
    const placeholders = (text: string) =>
      [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    const lookup = (tree: Tree, key: string) =>
      key
        .split('.')
        .reduce<string | Tree | undefined>(
          (node, part) => (typeof node === 'object' ? node[part] : undefined),
          tree,
        );
    for (const key of keys(de)) {
      const source = lookup(en, key);
      const target = lookup(de, key);
      if (typeof source !== 'string' || typeof target !== 'string') continue;
      expect(placeholders(target), key).toEqual(placeholders(source));
    }
  });

  it('English has a label for every parameter', () => {
    expect(PARAM_KEYS.filter((k) => !enKeys.has(`params.${k}`))).toEqual([]);
  });

  it('English has a message for every validation code', () => {
    expect(VALIDATION_CODES.filter((c) => !enKeys.has(`validation.${c}`))).toEqual([]);
  });

  it('English has labels for the job fields, materials and job validation codes', () => {
    expect(JOB_LENGTH_KEYS.filter((k) => !enKeys.has(`job.${k}`))).toEqual([]);
    expect(MATERIALS.filter((m) => !enKeys.has(`materials.${m.id}`)).map((m) => m.id)).toEqual([]);
    expect(JOB_VALIDATION_CODES.filter((c) => !enKeys.has(`validation.${c}`))).toEqual([]);
  });

  it('English has a label for every preset', () => {
    expect(presetIds.filter((id) => !enKeys.has(`presets.${id}`))).toEqual([]);
  });
});
