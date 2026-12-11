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
import { fretboardParamsSchema, type FretboardParams, type ParamKey } from '../core/params';
import { DEFAULT_PRESET, isPresetId, paramsFromPreset, type PresetId } from '../core/presets';
import { decodeDesignHash, encodeDesignHash } from '../core/share';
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
  /** Switches between a flat board and a (single) radius, keeping both ends consistent. */
  setFlat: (flat: boolean) => void;
  applyPreset: (id: PresetId) => void;
  setUnit: (unit: LengthUnit) => void;
  setJobValue: (key: JobLengthKey, value: number) => void;
  setFixture: (id: string) => void;
  /** Selects a material and takes over its facing stepdowns. */
  setMaterial: (id: string) => void;
}

export function initialDesign(): Pick<DesignState, 'params' | 'unit' | 'job'> {
  return { params: paramsFromPreset(DEFAULT_PRESET), unit: 'mm', job: defaultJobParams() };
}

const persistedSchema = z.object({
  params: fretboardParamsSchema,
  unit: z.enum(['mm', 'in']),
  // Missing in data stored before iteration 11: the defaults are used then.
  job: jobParamsSchema.optional(),
});

export const useDesignStore = create<DesignState>()(
  persist(
    (set) => ({
      ...initialDesign(),
      setParam: (key, value) => set((s) => ({ params: { ...s.params, [key]: value } })),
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
      applyPreset: (id) => set({ params: paramsFromPreset(id) }),
      setUnit: (unit) => set({ unit }),
      setJobValue: (key, value) => set((s) => ({ job: { ...s.job, [key]: value } })),
      setFixture: (fixture) => set((s) => ({ job: sanitizeJob({ ...s.job, fixture }) })),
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
        const { job, ...rest } = parsed.data;
        return { ...current, ...rest, job: job ? sanitizeJob(job) : defaultJobParams() };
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
  return (Object.keys(preset) as ParamKey[]).some((k) => preset[k] !== params[k]);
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
