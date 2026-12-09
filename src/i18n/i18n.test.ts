import en from './locales/en.json';
import de from './locales/de.json';
import { PARAM_KEYS, VALIDATION_CODES } from '../core/params';
import { presetIds } from '../core/presets';

type Tree = { [key: string]: string | Tree };

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
  );
}

const enKeys = new Set(keys(en));

describe('locales', () => {
  it('German has no keys that are missing in English (English is the source)', () => {
    expect(keys(de).filter((k) => !enKeys.has(k))).toEqual([]);
  });

  it('English has a label for every parameter', () => {
    expect(PARAM_KEYS.filter((k) => !enKeys.has(`params.${k}`))).toEqual([]);
  });

  it('English has a message for every validation code', () => {
    expect(VALIDATION_CODES.filter((c) => !enKeys.has(`validation.${c}`))).toEqual([]);
  });

  it('English has a label for every preset', () => {
    expect(presetIds.filter((id) => !enKeys.has(`presets.${id}`))).toEqual([]);
  });
});
