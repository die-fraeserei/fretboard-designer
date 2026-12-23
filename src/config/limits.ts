import { z } from 'zod';
import raw from './limits.json';

/**
 * Woodworking limits that the parameters must respect (iteration 16). All lengths in mm.
 * - `minThickness`, `maxThickness`: the range of the edge thickness (iteration 20).
 * - `minZeroFretNutDistance`: the least distance from the zero fret to the nut, so the wood between
 *   them does not break when the fret is hammered in.
 * - Index pins (iteration 19): `minPinDepth` the shallowest pin hole; `minPinWoodAbove` the wood
 *   left above a pin hole at the edge thickness (the deepest hole is `thickness − minPinWoodAbove`);
 *   `minPinEdgeWall` the wood between a hole and the board edge or end; `minPinGap` the wood
 *   between two holes; `minPinSlotWood` the wood between a hole and a fret slot above it (less only
 *   gives a warning).
 * - `maxFanAngle` (iteration 22): the steepest fret of a fanned board, in degrees against the
 *   perpendicular to the centreline.
 * - Side dots (iteration 24): `minSideDotDepth` the shallowest dot hole; `minSideDotEdgeWall` the
 *   wood between a dot hole and the top face, the glue face, a fret slot or another dot.
 */
export const limitsSchema = z.object({
  version: z.literal(1),
  minThickness: z.number().positive(),
  maxThickness: z.number().positive(),
  minZeroFretNutDistance: z.number().positive(),
  minPinDepth: z.number().positive(),
  minPinWoodAbove: z.number().positive(),
  minPinEdgeWall: z.number().nonnegative(),
  minPinGap: z.number().nonnegative(),
  minPinSlotWood: z.number().nonnegative(),
  maxFanAngle: z.number().positive().max(80),
  minSideDotDepth: z.number().positive(),
  minSideDotEdgeWall: z.number().nonnegative(),
});

export type Limits = z.infer<typeof limitsSchema>;

export const LIMITS: Limits = limitsSchema.parse(raw);
