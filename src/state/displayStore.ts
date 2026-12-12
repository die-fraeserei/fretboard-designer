import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const DISPLAY_STORAGE_KEY = 'fretboard-designer.display';

/**
 * What the top view shows (iteration 15, §3.2), switched in its display panel. The DXF export
 * contains the same reference elements, so it matches the view. The 3D view follows `strings`.
 * A view preference: kept in localStorage, not in the design or the share link.
 */
export const DISPLAY_KEYS = ['strings', 'centerline', 'fretNumbers', 'measures'] as const;
export type DisplayKey = (typeof DISPLAY_KEYS)[number];
export type DisplayOptions = Record<DisplayKey, boolean>;

export const DEFAULT_DISPLAY: DisplayOptions = {
  strings: true,
  centerline: true,
  fretNumbers: true,
  measures: true,
};

const displaySchema = z.object({
  strings: z.boolean(),
  centerline: z.boolean(),
  fretNumbers: z.boolean(),
  measures: z.boolean(),
}) satisfies z.ZodType<DisplayOptions>;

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
        const parsed = displaySchema.safeParse(
          (persisted as { display?: unknown } | null)?.display,
        );
        return parsed.success ? { ...current, display: parsed.data } : current;
      },
    },
  ),
);
