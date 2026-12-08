import en from './locales/en.json';
import de from './locales/de.json';

type Tree = { [key: string]: string | Tree };

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
  );
}

describe('locales', () => {
  it('German has no keys that are missing in English (English is the source)', () => {
    const enKeys = new Set(keys(en));
    expect(keys(de).filter((k) => !enKeys.has(k))).toEqual([]);
  });
});
