import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const PANEL_STORAGE_KEY = 'fretboard-designer.panel';

/**
 * The parameter panel's "Advanced parameters" switch (iteration 18, §3.2). Off, the panel shows the
 * standard parameters only. A view preference: kept in localStorage, not in the design.
 */
interface PanelState {
  advanced: boolean;
  setAdvanced: (on: boolean) => void;
}

const storedSchema = z.object({ advanced: z.boolean() });

export const usePanelStore = create<PanelState>()(
  persist(
    (set) => ({
      advanced: false,
      setAdvanced: (advanced) => set({ advanced }),
    }),
    {
      name: PANEL_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ advanced: s.advanced }),
      merge: (persisted, current) => {
        const parsed = storedSchema.safeParse(persisted);
        return parsed.success ? { ...current, advanced: parsed.data.advanced } : current;
      },
    },
  ),
);
