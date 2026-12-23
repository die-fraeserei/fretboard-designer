import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { z } from 'zod';
import {
  defaultJobParams,
  jobParamsSchema,
  materialStepdowns,
  sanitizeJob,
  type JobLengthKey,
  type JobParams,
} from '../core/jobParams';
import {
  MAX_SIDE_DOTS_PER_FRET,
  storedParamsSchema,
  type FretboardParams,
  type ParamKey,
  type SideDot,
  type SideDotFret,
  type WidthMode,
} from '../core/params';
import { dotHeight, newSideDot, newSideDotFret, standardSideDots } from '../core/sideDots';
import { spreadsFromWidths, widthsFromSpreads } from '../core/geometry/widths';
import {
  completeStoredParams,
  DEFAULT_PRESET,
  isPresetId,
  paramsFromPreset,
  type PresetId,
} from '../core/presets';
import { gaugesFor, STRING_SETS } from '../config/stringSets';
import { decodeDesignHash, encodeDesignHash } from '../core/share';
import {
  MAX_GRID_PINS,
  MAX_PINS,
  MIN_PINS,
  sameGridPoint,
  type GridPoint,
  type PinSettings,
} from '../core/pins';
import type { LengthUnit } from '../core/units';

export const STORAGE_KEY = 'fretboard-designer.design';

/** Radius used when switching a flat board to radiused (16"). */
export const DEFAULT_RADIUS = 406.4;

export interface DesignState {
  params: FretboardParams;
  unit: LengthUnit;
  /** Material & blank parameters of the CAM job (they do not change the geometry). */
  job: JobParams;
  setParam: <K extends ParamKey>(key: K, value: FretboardParams[K]) => void;
  /**
   * Switches how the width is defined. The board stays the same: the spreads are computed from the
   * widths, or the widths from the spreads.
   */
  setWidthMode: (mode: WidthMode) => void;
  /** Changes the string count; the gauges come from the first set with that many strings. */
  setStringCount: (count: number) => void;
  /** Fills the gauges from a string set (`src/config/string-sets.json`). */
  applyStringSet: (id: string) => void;
  /** Changes the gauge of one string (index 0 = string 1, treble). */
  setGauge: (index: number, gauge: number) => void;
  /** Switches between a flat board and a (single) radius, keeping both ends consistent. */
  setFlat: (flat: boolean) => void;
  /**
   * Switches fanned frets on or off (iteration 22). On: the treble scale takes the scale length and
   * the bass scale keeps its difference to it (1″ if there is none), and index pins at fret pairs or
   * free positions fall back to the fixture's pins. Off: the scale length takes the treble scale.
   */
  setMultiscale: (on: boolean) => void;
  applyPreset: (id: PresetId) => void;
  setUnit: (unit: LengthUnit) => void;
  setJobValue: (key: JobLengthKey, value: number) => void;
  setFixture: (id: string) => void;
  /** Selects a material and takes over its facing stepdowns. */
  setMaterial: (id: string) => void;
  /** Changes index pin settings (iteration 19). */
  setPins: (pins: Partial<PinSettings>) => void;
  /** Sets the number of free pins (1–8): new pins are added after the last, extra ones dropped. */
  setPinCount: (count: number) => void;
  /** Picks or drops a grid point (iteration 23); at most 8 are picked. */
  toggleGridPin: (point: GridPoint) => void;
  /** Switches the side dots on or off (iteration 24); on without dots fills the standard pattern. */
  setSideDots: (on: boolean) => void;
  /** Replaces the side dots with the standard pattern. */
  resetSideDots: () => void;
  /** Sets the number of dots at a fret (0–4): 0 removes the fret, new dots copy the last one. */
  setSideDotCount: (fret: number, count: number) => void;
  /** Changes the alignment, offset or spacing of a fret's dots. */
  setSideDotFret: (fret: number, change: Partial<Omit<SideDotFret, 'fret' | 'dots'>>) => void;
  /**
   * Changes one dot. A new position keeps the dot where it is: its distance is taken from its
   * current height unless the change gives one.
   */
  setSideDot: (fret: number, index: number, change: Partial<SideDot>) => void;
}

/** The params with the side dot entries changed by `f`, sorted by fret. */
function withSideDotFrets(
  params: FretboardParams,
  f: (frets: SideDotFret[]) => SideDotFret[],
): { params: FretboardParams } {
  return {
    params: { ...params, sideDotFrets: f(params.sideDotFrets).sort((a, b) => a.fret - b.fret) },
  };
}

export function initialDesign(): Pick<DesignState, 'params' | 'unit' | 'job'> {
  return { params: paramsFromPreset(DEFAULT_PRESET), unit: 'mm', job: defaultJobParams() };
}

const persistedSchema = z.object({
  // Designs stored before iteration 15 have no string parameters: they are completed.
  params: storedParamsSchema,
  unit: z.enum(['mm', 'in']),
  // Missing in data stored before iteration 11: the defaults are used then.
  job: jobParamsSchema.optional(),
});

export const useDesignStore = create<DesignState>()(
  persist(
    (set) => ({
      ...initialDesign(),
      setParam: (key, value) => set((s) => ({ params: { ...s.params, [key]: value } })),
      setWidthMode: (widthMode) =>
        set((s) => ({
          params:
            widthMode === 'strings'
              ? { ...s.params, widthMode, ...spreadsFromWidths(s.params) }
              : { ...s.params, widthMode, ...widthsFromSpreads(s.params) },
        })),
      setStringCount: (count) =>
        set((s) => ({
          params: {
            ...s.params,
            stringCount: count,
            stringGauges: gaugesFor(count, s.params.stringGauges),
          },
        })),
      applyStringSet: (id) =>
        set((s) => {
          const stringSet = STRING_SETS.find((x) => x.id === id);
          if (!stringSet) return {};
          return {
            params: {
              ...s.params,
              stringCount: stringSet.gauges.length,
              stringGauges: [...stringSet.gauges],
            },
          };
        }),
      setGauge: (index, gauge) =>
        set((s) => ({
          params: {
            ...s.params,
            stringGauges: s.params.stringGauges.map((g, i) => (i === index ? gauge : g)),
          },
        })),
      setFlat: (flat) =>
        set((s) => {
          const radius = s.params.radiusAtNut ?? s.params.radiusAt12 ?? DEFAULT_RADIUS;
          return {
            params: {
              ...s.params,
              radiusAtNut: flat ? null : radius,
              radiusAt12: flat ? null : (s.params.radiusAt12 ?? radius),
            },
          };
        }),
      setMultiscale: (on) =>
        set((s) => {
          const p = s.params;
          if (!on) return { params: { ...p, multiscale: false, scaleLength: p.scaleTreble } };
          const fan = p.scaleBass > p.scaleTreble ? p.scaleBass - p.scaleTreble : 25.4;
          const custom = s.job.pinMode === 'pairs' || s.job.pinMode === 'free';
          return {
            params: {
              ...p,
              multiscale: true,
              scaleTreble: p.scaleLength,
              scaleBass: p.scaleLength + fan,
            },
            job: custom ? { ...s.job, pinMode: 'default' as const } : s.job,
          };
        }),
      applyPreset: (id) => set({ params: paramsFromPreset(id) }),
      setUnit: (unit) => set({ unit }),
      setJobValue: (key, value) => set((s) => ({ job: { ...s.job, [key]: value } })),
      setFixture: (fixture) => set((s) => ({ job: sanitizeJob({ ...s.job, fixture }) })),
      setPins: (pins) => set((s) => ({ job: { ...s.job, ...pins } })),
      setPinCount: (count) =>
        set((s) => {
          const n = Math.min(MAX_PINS, Math.max(MIN_PINS, Math.round(count)));
          const pins = s.job.pinPositions.slice(0, n);
          while (pins.length < n) {
            // A new pin goes 50 mm after the last one, on the centerline.
            const last = pins[pins.length - 1];
            pins.push({ x: 0, y: last ? last.y + 50 : 50 });
          }
          return { job: { ...s.job, pinPositions: pins } };
        }),
      toggleGridPin: (point) =>
        set((s) => {
          const grid = s.job.pinGrid;
          const picked = grid.some((p) => sameGridPoint(p, point));
          if (!picked && grid.length >= MAX_GRID_PINS) return s;
          return {
            job: {
              ...s.job,
              pinGrid: picked
                ? grid.filter((p) => !sameGridPoint(p, point))
                : [...grid, { col: point.col, row: point.row }],
            },
          };
        }),
      setSideDots: (on) =>
        set((s) => ({
          params: {
            ...s.params,
            sideDots: on,
            sideDotFrets:
              on && s.params.sideDotFrets.length === 0
                ? standardSideDots(s.params)
                : s.params.sideDotFrets,
          },
        })),
      resetSideDots: () =>
        set((s) => ({ params: { ...s.params, sideDotFrets: standardSideDots(s.params) } })),
      setSideDotCount: (fret, count) =>
        set((s) =>
          withSideDotFrets(s.params, (frets) => {
            const n = Math.max(0, Math.min(MAX_SIDE_DOTS_PER_FRET, Math.round(count)));
            const others = frets.filter((f) => f.fret !== fret);
            if (n === 0) return others;
            const entry = frets.find((f) => f.fret === fret) ?? newSideDotFret(s.params, fret, 0);
            const last = entry.dots.at(-1) ?? newSideDot(s.params);
            const dots = Array.from({ length: n }, (_, i) => entry.dots[i] ?? { ...last });
            return [...others, { ...entry, dots }];
          }),
        ),
      setSideDotFret: (fret, change) =>
        set((s) =>
          withSideDotFrets(s.params, (frets) =>
            frets.map((f) => (f.fret === fret ? { ...f, ...change } : f)),
          ),
        ),
      setSideDot: (fret, index, change) =>
        set((s) =>
          withSideDotFrets(s.params, (frets) =>
            frets.map((f) => {
              if (f.fret !== fret) return f;
              const dots = f.dots.map((d, i) => {
                if (i !== index) return d;
                const next = { ...d, ...change };
                if (change.position && change.distance === undefined) {
                  const z = dotHeight(s.params, d);
                  next.distance = change.position === 'front' ? s.params.thickness - z : z;
                }
                return next;
              });
              return { ...f, dots };
            }),
          ),
        ),
      setMaterial: (material) =>
        set((s) => ({ job: sanitizeJob({ ...s.job, material, ...materialStepdowns(material) }) })),
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ params: s.params, unit: s.unit, job: s.job }),
      // Never trust stored data: anything that does not match the schema is discarded.
      merge: (persisted, current) => {
        const parsed = persistedSchema.safeParse(persisted);
        if (!parsed.success) return current;
        const { job, params, unit } = parsed.data;
        return {
          ...current,
          params: completeStoredParams(params),
          unit,
          job: job ? sanitizeJob(job) : defaultJobParams(),
        };
      },
    },
  ),
);

/** The preset the current params were derived from, if it still exists. */
export function currentPresetId(params: FretboardParams): PresetId | null {
  return isPresetId(params.instrumentType) ? params.instrumentType : null;
}

/** True if the params differ from their preset's defaults. */
export function isModified(params: FretboardParams): boolean {
  const id = currentPresetId(params);
  if (!id) return true;
  const preset = paramsFromPreset(id);
  return (Object.keys(preset) as ParamKey[]).some(
    (k) => JSON.stringify(preset[k]) !== JSON.stringify(params[k]),
  );
}

/**
 * Keeps the URL hash in sync with the design (so the address bar is always a shareable link) and
 * loads a design from the hash on startup. A design in the URL takes precedence over localStorage.
 */
export function initUrlSync(win: Window = window): () => void {
  const fromUrl = decodeDesignHash(win.location.hash);
  if (fromUrl) {
    useDesignStore.setState({
      params: fromUrl.params,
      unit: fromUrl.unit,
      job: fromUrl.job ? sanitizeJob(fromUrl.job) : defaultJobParams(),
    });
  }

  const write = (s: Pick<DesignState, 'params' | 'unit' | 'job'>) => {
    const hash = encodeDesignHash({ params: s.params, unit: s.unit, job: s.job });
    if (win.location.hash !== hash) {
      win.history.replaceState(null, '', `${win.location.pathname}${win.location.search}${hash}`);
    }
  };
  write(useDesignStore.getState());
  return useDesignStore.subscribe(write);
}
