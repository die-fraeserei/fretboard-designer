import { paramsFromPreset } from '../core/presets';
import { decodeDesignHash, encodeDesignHash } from '../core/share';
import {
  DEFAULT_RADIUS,
  STORAGE_KEY,
  initUrlSync,
  initialDesign,
  isModified,
  useDesignStore,
} from './designStore';

describe('designStore', () => {
  beforeEach(() => {
    useDesignStore.setState(initialDesign());
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('starts with the nylon preset in mm', () => {
    expect(useDesignStore.getState().params).toEqual(paramsFromPreset('nylon'));
    expect(useDesignStore.getState().unit).toBe('mm');
  });

  it('sets single parameters and marks the design as modified', () => {
    useDesignStore.getState().setParam('scaleLength', 640);
    const { params } = useDesignStore.getState();
    expect(params.scaleLength).toBe(640);
    expect(isModified(params)).toBe(true);
  });

  it('applying a preset replaces all parameters', () => {
    useDesignStore.getState().setParam('scaleLength', 640);
    useDesignStore.getState().applyPreset('steel');
    expect(useDesignStore.getState().params).toEqual(paramsFromPreset('steel'));
    expect(isModified(useDesignStore.getState().params)).toBe(false);
  });

  it('switches flat ↔ radiused, keeping both ends consistent', () => {
    const { setFlat } = useDesignStore.getState();
    setFlat(false);
    expect(useDesignStore.getState().params).toMatchObject({
      radiusAtNut: DEFAULT_RADIUS,
      radiusAt12: DEFAULT_RADIUS,
    });
    useDesignStore.getState().setParam('radiusAt12', 500);
    setFlat(true);
    expect(useDesignStore.getState().params).toMatchObject({ radiusAtNut: null, radiusAt12: null });
  });

  it('persists params and unit to localStorage', () => {
    useDesignStore.getState().setUnit('in');
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(stored.state.unit).toBe('in');
    expect(stored.state.params.scaleLength).toBe(650);
  });

  it('discards invalid persisted data on rehydration', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { params: { scaleLength: 'x' }, unit: 'cm' }, version: 1 }),
    );
    await useDesignStore.persist.rehydrate();
    expect(useDesignStore.getState().params).toEqual(paramsFromPreset('nylon'));
    expect(useDesignStore.getState().unit).toBe('mm');
  });

  it('loads a design from the URL hash and keeps the hash in sync', () => {
    const shared = { params: paramsFromPreset('steel', { fretCount: 22 }), unit: 'in' as const };
    window.history.replaceState(null, '', `/${encodeDesignHash(shared)}`);
    const stop = initUrlSync();
    expect(useDesignStore.getState().params.fretCount).toBe(22);
    expect(useDesignStore.getState().unit).toBe('in');

    useDesignStore.getState().setParam('fretCount', 21);
    expect(decodeDesignHash(window.location.hash)).toEqual({
      params: { ...shared.params, fretCount: 21 },
      unit: 'in',
    });
    stop();
  });

  it('ignores an invalid hash and writes the current design', () => {
    window.history.replaceState(null, '', '/#design=garbage');
    const stop = initUrlSync();
    expect(useDesignStore.getState().params).toEqual(paramsFromPreset('nylon'));
    expect(decodeDesignHash(window.location.hash)).toEqual(initialDesign());
    stop();
  });
});
