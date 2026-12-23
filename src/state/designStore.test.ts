import { withoutStrings } from '../core/test-utils';
import { defaultJobParams } from '../core/jobParams';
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
      // A link without job settings (created before iteration 11) gets the defaults.
      job: defaultJobParams(),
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

  it('selects a material with its stepdowns and keeps edited values otherwise', () => {
    const { setMaterial, setJobValue, setFixture } = useDesignStore.getState();
    setJobValue('blankThickness', 8);
    setMaterial('maple');
    expect(useDesignStore.getState().job).toMatchObject({
      material: 'maple',
      facingMaxStepdown: 1.5,
      facingFinishingStepdown: 0.5,
      blankThickness: 8,
    });
    setFixture('unknown');
    expect(useDesignStore.getState().job.fixture).toBe('guitar');
  });

  it('shares the job settings in the URL', () => {
    const job = { ...defaultJobParams(), material: 'rosewood', blankThickness: 8.5 };
    const shared = { params: paramsFromPreset('steel'), unit: 'mm' as const, job };
    window.history.replaceState(null, '', `/${encodeDesignHash(shared)}`);
    const stop = initUrlSync();
    expect(useDesignStore.getState().job).toEqual(job);
    stop();
  });

  it('uses the default job for data stored before iteration 11', async () => {
    // setState persists, so prepare the old stored data afterwards.
    useDesignStore.setState({ job: { ...defaultJobParams(), blankThickness: 1 } });
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { params: paramsFromPreset('steel'), unit: 'in' }, version: 1 }),
    );
    await useDesignStore.persist.rehydrate();
    expect(useDesignStore.getState().unit).toBe('in');
    expect(useDesignStore.getState().job).toEqual(defaultJobParams());
  });

  it('changes the string count, applies string sets and edits single gauges', () => {
    const store = () => useDesignStore.getState();
    store().applyPreset('steel');
    store().setStringCount(4);
    expect(store().params.stringCount).toBe(4);
    expect(store().params.stringGauges).toEqual([1.143, 1.651, 2.032, 2.667]);
    store().applyStringSet('electric-10-46');
    expect(store().params.stringCount).toBe(6);
    expect(store().params.stringGauges[0]).toBe(0.254);
    store().setGauge(0, 0.3);
    expect(store().params.stringGauges[0]).toBe(0.3);
    expect(isModified(store().params)).toBe(true);
    store().applyStringSet('acoustic-12-53');
    expect(isModified(store().params)).toBe(false);
  });

  it('completes stored designs from before iteration 15 with the strings of their preset', async () => {
    const old = withoutStrings(paramsFromPreset('steel'));
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { params: old, unit: 'mm' }, version: 1 }),
    );
    await useDesignStore.persist.rehydrate();
    expect(useDesignStore.getState().params).toEqual(paramsFromPreset('steel'));
  });

  it('switches the width mode without changing the board', () => {
    const store = () => useDesignStore.getState();
    store().applyPreset('steel');
    store().setWidthMode('strings');
    expect(store().params).toMatchObject({
      widthMode: 'strings',
      stringSpreadAtNut: 35,
      stringSpreadAtSaddle: 55,
    });
    expect(isModified(store().params)).toBe(true);
    store().setParam('stringSpreadAtNut', 37);
    store().setWidthMode('width');
    expect(store().params).toMatchObject({ widthMode: 'width', widthAtNut: 46, widthAt12: 55 });
  });
});

describe('index pin settings (iteration 19)', () => {
  it('changes the pin settings in the job', () => {
    useDesignStore.getState().setPins({ pinMode: 'pairs', pinDepth: 3 });
    expect(useDesignStore.getState().job).toMatchObject({ pinMode: 'pairs', pinDepth: 3 });
  });

  it('switches the side dots on with the standard pattern and edits them (iteration 24)', () => {
    const s = () => useDesignStore.getState();
    s().applyPreset('steel');
    s().setSideDots(true);
    expect(s().params.sideDotFrets.map((f) => f.fret)).toEqual([3, 5, 7, 9, 12, 15, 17, 19]);
    // Off and on again keeps the edited dots.
    s().setSideDotCount(5, 3);
    s().setSideDots(false);
    s().setSideDots(true);
    expect(s().params.sideDotFrets.find((f) => f.fret === 5)!.dots).toHaveLength(3);
    // A new fret, a removed one; new dots copy the last one.
    s().setSideDot(5, 0, { diameter: 3 });
    s().setSideDotCount(5, 1);
    s().setSideDotCount(5, 2);
    expect(
      s()
        .params.sideDotFrets.find((f) => f.fret === 5)!
        .dots.map((d) => d.diameter),
    ).toEqual([3, 3]);
    s().setSideDotCount(1, 1);
    s().setSideDotCount(3, 0);
    expect(
      s()
        .params.sideDotFrets.map((f) => f.fret)
        .slice(0, 3),
    ).toEqual([1, 5, 7]);
    s().setSideDotFret(1, { align: 'left', offset: 6 });
    expect(s().params.sideDotFrets[0]).toMatchObject({ fret: 1, align: 'left', offset: 6 });
    // A new position keeps the dot where it is.
    s().setSideDot(1, 0, { position: 'front' });
    expect(s().params.sideDotFrets[0]!.dots[0]).toMatchObject({ position: 'front', distance: 2.5 });
    s().setSideDot(1, 0, { distance: 1.5 });
    s().setSideDot(1, 0, { position: 'bottom' });
    expect(s().params.sideDotFrets[0]!.dots[0]).toMatchObject({
      position: 'bottom',
      distance: 3.5,
    });
    s().resetSideDots();
    expect(s().params.sideDotFrets).toHaveLength(8);
  });

  it('picks and drops grid points, at most 8 (iteration 23)', () => {
    const { toggleGridPin, setPins } = useDesignStore.getState();
    const grid = () => useDesignStore.getState().job.pinGrid;
    setPins({ pinGrid: [] });
    toggleGridPin({ col: 1, row: 2 });
    toggleGridPin({ col: -1, row: 2 });
    expect(grid()).toEqual([
      { col: 1, row: 2 },
      { col: -1, row: 2 },
    ]);
    toggleGridPin({ col: 1, row: 2 });
    expect(grid()).toEqual([{ col: -1, row: 2 }]);
    for (let row = 0; row < 10; row++) toggleGridPin({ col: 0, row });
    expect(grid()).toHaveLength(8);
  });

  it('adds pins after the last one and drops extra ones, keeping 1–8', () => {
    const { setPinCount } = useDesignStore.getState();
    const positions = () => useDesignStore.getState().job.pinPositions;
    const last = positions().at(-1)!;
    setPinCount(5);
    expect(positions()).toHaveLength(5);
    expect(positions()[4]).toEqual({ x: 0, y: last.y + 50 });
    setPinCount(20);
    expect(positions()).toHaveLength(8);
    setPinCount(0);
    expect(positions()).toHaveLength(1);
  });
});
