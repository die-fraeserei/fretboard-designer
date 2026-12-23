import { z } from 'zod';
import raw from './side-dots.json';

/**
 * Defaults of the side dots (iteration 24, docs/design.md §6.13). All lengths in mm.
 * - `diameter`, `depth`: of a new dot; a dot without a depth of its own uses `depth`.
 * - `spacing`: centre to centre of the dots at one fret; `offset`: from the fret to the nearest dot
 *   centre when the dots are aligned left or right.
 * - `pattern`: the frets that get dots when the side dots are switched on, with the number of dots
 *   (only the frets the board has).
 */
export const sideDotConfigSchema = z.object({
  version: z.literal(1),
  diameter: z.number().positive(),
  depth: z.number().positive(),
  spacing: z.number().positive(),
  offset: z.number().nonnegative(),
  pattern: z.array(
    z.object({ fret: z.number().int().positive(), dots: z.number().int().min(1).max(4) }),
  ),
});

export type SideDotConfig = z.infer<typeof sideDotConfigSchema>;

export const SIDE_DOT_CONFIG: SideDotConfig = sideDotConfigSchema.parse(raw);
