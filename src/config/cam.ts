import { z } from 'zod';
import raw from './cam.json';

/**
 * CAM configuration: fixture / work coordinate system, stock and material limits. The operations
 * themselves are defined in cam-strategy.json. Fixture coordinates are machine WCS (mm), as
 * measured in the Fusion reference setups. See docs/design.md §8.3.
 */
const point = z.object({ x: z.number(), y: z.number() });
const positive = z.number().positive();
const nonNegative = z.number().nonnegative();

export const camConfigSchema = z.object({
  version: z.literal(1),
  units: z.literal('mm'),
  wcs: z.object({
    workOffset: z.string().regex(/^G5[4-9]$/),
    programNumber: z.number().int().positive(),
  }),
  machine: z.object({
    /** Rapid traverse rate (mm/min), only used to estimate machining times. */
    rapidFeedrate: positive,
  }),
  fixture: z.object({
    name: z.string().min(1),
    sizeX: positive,
    sizeY: positive,
    sizeZ: positive,
    nut: point,
    boardDirection: z.literal('-Y'),
    trebleSide: z.literal('+X'),
    indexPins: z.object({
      diameter: positive,
      depthInBoard: positive,
      positions: z.array(point).min(2),
    }),
  }),
  stock: z.object({
    blankThickness: positive,
    /** The blank extends this far beyond the board's bounding box on every side. */
    sideOffset: nonNegative,
    backsideAllowance: nonNegative,
  }),
  material: z
    .object({
      name: z.string().min(1),
      facingMaxStepdown: positive,
      facingFinishingStepdown: positive,
    })
    .refine((m) => m.facingFinishingStepdown <= m.facingMaxStepdown, {
      message: 'facingFinishingStepdown must not exceed facingMaxStepdown',
    }),
});

export type CamConfig = z.infer<typeof camConfigSchema>;
export type BoardSide = 'front' | 'back';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export const CAM_CONFIG: CamConfig = camConfigSchema.parse(raw);

/**
 * Maps a point from board coordinates (§4.2: x from the centerline, + treble; y from the nut,
 * + toward the body; z from the glue face) to machine WCS coordinates.
 *
 * - front: playing surface up; z is unchanged (Z0 = fixture top = glue face).
 * - back: board flipped about its centerline; x is mirrored and z is measured down from the
 *   stock top, so `stockThickness` is required.
 */
export function boardToMachine(
  p: Point3,
  side: BoardSide,
  stockThickness = 0,
  cfg: CamConfig = CAM_CONFIG,
): Point3 {
  const { nut } = cfg.fixture;
  const y = nut.y - p.y;
  return side === 'front'
    ? { x: nut.x + p.x, y, z: p.z }
    : { x: nut.x - p.x, y, z: stockThickness - p.z };
}

/** Index pin centres in board coordinates (front side, x from the centerline, y from the nut). */
export function indexPinsOnBoard(cfg: CamConfig = CAM_CONFIG): { x: number; y: number }[] {
  const { nut, indexPins } = cfg.fixture;
  return indexPins.positions.map((p) => ({ x: p.x - nut.x, y: nut.y - p.y }));
}
