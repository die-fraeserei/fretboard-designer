import { paramsFromPreset } from './presets';
import { decodeDesignHash, encodeDesignHash } from './share';

describe('share (URL hash)', () => {
  it('round-trips a design', () => {
    const design = {
      params: paramsFromPreset('steel', { scaleLength: 628.65 }),
      unit: 'in' as const,
    };
    const hash = encodeDesignHash(design);
    expect(hash).toMatch(/^#design=[A-Za-z0-9_-]+$/);
    expect(decodeDesignHash(hash)).toEqual(design);
    expect(decodeDesignHash(hash.slice(1))).toEqual(design);
  });

  it('round-trips non-ASCII content', () => {
    const design = {
      params: paramsFromPreset('nylon', { instrumentType: 'Gitarre ä' }),
      unit: 'mm' as const,
    };
    expect(decodeDesignHash(encodeDesignHash(design))).toEqual(design);
  });

  it.each([
    '',
    '#',
    '#other=abc',
    '#design=',
    '#design=!!!',
    '#design=bm90IGpzb24', // "not json"
    `#design=${btoa(JSON.stringify({ v: 2, unit: 'mm', params: {} }))}`,
  ])('rejects %j', (hash) => {
    expect(decodeDesignHash(hash)).toBeNull();
  });

  it('rejects structurally invalid params', () => {
    const hash = encodeDesignHash({ params: paramsFromPreset('nylon'), unit: 'mm' });
    const tampered = JSON.parse(
      atob(hash.slice('#design='.length).replace(/-/g, '+').replace(/_/g, '/')),
    );
    tampered.params.scaleLength = 'long';
    expect(decodeDesignHash(`#design=${btoa(JSON.stringify(tampered))}`)).toBeNull();
  });
});
