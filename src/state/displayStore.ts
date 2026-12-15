import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const DISPLAY_STORAGE_KEY = 'fretboard-designer.display';

/**
 * What the top view shows (iteration 15, §3.2), switched in its display panel. The DXF export
 * contains the same reference elements, so it matches the view. The 3D view follows `strings`.
 * The measures come in three groups (iteration 18): the overview (length, widths, zero fret), the
 * distance of each fret to the nut, and the spacing between neighbouring frets.
 * A view preference: kept in localStorage, not in the design or the share link.
 */
export const DISPLAY_KEYS = [
  'strings',
  'centerline',
  'fretNumbers',
  'measuresOverview',
  'measuresFromNut',
  'measuresSpacing',
] as const;
export type DisplayKey = (typeof DISPLAY_KEYS)[number];
export type DisplayOptions = Record<DisplayKey, boolean>;

/** The switches of the measures, shown as a group in the display panel. */
export const MEASURE_KEYS = ['measuresOverview', 'measuresFromNut', 'measuresSpacing'] as const;

export const DEFAULT_DISPLAY: DisplayOptions = {
  strings: true,
  centerline: true,
  fretNumbers: true,
  measuresOverview: true,
  measuresFromNut: true,
  measuresSpacing: true,
};

const displaySchema = z.object({
  strings: z.boolean(),
  centerline: z.boolean(),
  fretNumbers: z.boolean(),
  measuresOverview: z.boolean(),
  measuresFromNut: z.boolean(),
  measuresSpacing: z.boolean(),
}) satisfies z.ZodType<DisplayOptions>;

/** Stored before iteration 18: one switch for all measures. */
const displaySchemaV1 = z.object({
  strings: z.boolean(),
  centerline: z.boolean(),
  fretNumbers: z.boolean(),
  measures: z.boolean(),
});

/** Reads stored display options; the single measures switch of older data applies to all groups. */
export function parseStoredDisplay(stored: unknown): DisplayOptions | null {
  const parsed = displaySchema.safeParse(stored);
  if (parsed.success) return parsed.data;
  const old = displaySchemaV1.safeParse(stored);
  if (!old.success) return null;
  const { measures, ...rest } = old.data;
  return {
    ...rest,
    measuresOverview: measures,
    measuresFromNut: measures,
    measuresSpacing: measures,
  };
}

interface DisplayState {
  display: DisplayOptions;
  setDisplay: (key: DisplayKey, on: boolean) => void;
}

export const useDisplayStore = create<DisplayState>()(
  persist(
    (set) => ({
      display: { ...DEFAULT_DISPLAY },
      setDisplay: (key, on) => set((s) => ({ display: { ...s.display, [key]: on } })),
    }),
    {
      name: DISPLAY_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ display: s.display }),
      merge: (persisted, current) => {
        const display = parseStoredDisplay((persisted as { display?: unknown } | null)?.display);
        return display ? { ...current, display } : current;
      },
    },
  ),
);
