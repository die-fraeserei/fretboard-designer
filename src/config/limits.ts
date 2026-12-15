import { z } from 'zod';
import raw from './limits.json';

/**
 * Woodworking limits that the parameters must respect (iteration 16). All lengths in mm.
 * - `minZeroFretNutDistance`: the least distance from the zero fret to the nut, so the wood between
 *   them does not break when the fret is hammered in.
 */
export const limitsSchema = z.object({
  version: z.literal(1),
  minZeroFretNutDistance: z.number().positive(),
});

export type Limits = z.infer<typeof limitsSchema>;

export const LIMITS: Limits = limitsSchema.parse(raw);
