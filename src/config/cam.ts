import { z } from 'zod';
import raw from './cam.json';
import type { PinSettings } from '../core/pins';

/**
 * CAM configuration: fixture / work coordinate system, stock and material limits. The operations
 * themselves are defined in cam-strategy.json. Fixture coordinates are machine WCS (mm), as
 * measured in the Fusion reference setups. See docs/design.md §8.3.
 */
const point = z.object({ x: z.number(), y: z.number() });
const positive = z.number().positive();
const nonNegative = z.number().nonnegative();

export const fixtureSchema = z.object({
  /** Stable id, referenced by the job parameters (`JobParams.fixture`). */
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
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
  /**
   * The grid of index pin holes (iteration 23): centred on the fixture, a point at the centre,
   * `pitch` apart. Grid pins have their own diameter and tool; a tool smaller than the pin bores
   * the holes helically (`helix`: stepdown per turn and feed).
   */
  pinGrid: z.object({
    pitch: positive,
    pinDiameter: positive,
    toolNumber: z.number().int().positive(),
    toolDiameter: positive,
    helix: z.object({ stepdown: positive, feed: positive }),
    /** Grid points picked by default: column (X) and row (Y) from the fixture centre. */
    defaultPoints: z
      .array(z.object({ col: z.number().int(), row: z.number().int() }))
      .min(2)
      .max(8),
  }),
});

const stepdownsSchema = z
  .object({ facingMaxStepdown: positive, facingFinishingStepdown: positive })
  .refine((m) => m.facingFinishingStepdown <= m.facingMaxStepdown, {
    message: 'facingFinishingStepdown must not exceed facingMaxStepdown',
  });

export const materialSchema = z
  .object({ id: z.string().regex(/^[a-z][a-z0-9-]*$/) })
  .and(stepdownsSchema);

/** The file `cam.json`: fixtures and materials to choose from, and the job defaults (§8.3, §8.11). */
export const camFileSchema = z
  .object({
    version: z.literal(2),
    units: z.literal('mm'),
    wcs: z.object({
      workOffset: z.string().regex(/^G5[4-9]$/),
      programNumber: z.number().int().positive(),
    }),
    machine: z.object({
      /** Rapid traverse rate (mm/min), only used to estimate machining times. */
      rapidFeedrate: positive,
      /** Highest cutting feed (mm/min) the machine runs; faster feeds are capped (iteration 17). */
      maxCuttingFeedrate: positive,
    }),
    fixtures: z.array(fixtureSchema).min(1),
    materials: z.array(materialSchema).min(1),
    /** The glue-up drilling jig (iteration 23): plywood thickness. */
    jig: z.object({ thickness: positive }),
    /** The side dots (iteration 24): the helical bore of dots wider than the tool. */
    sideDots: z.object({ helix: z.object({ stepdown: positive, feed: positive }) }),
    stock: z.object({
      /** The blank extends this far beyond the board's bounding box on every side. */
      sideOffset: nonNegative,
    }),
    jobDefaults: z.object({
      fixture: z.string(),
      material: z.string(),
      blankThickness: positive,
      backsideAllowance: nonNegative,
    }),
  })
  .superRefine((f, ctx) => {
    const dup = (ids: string[]) => ids.find((id, i) => ids.indexOf(id) !== i);
    const fixtureDup = dup(f.fixtures.map((x) => x.id));
    if (fixtureDup) ctx.addIssue({ code: 'custom', message: `duplicate fixture ${fixtureDup}` });
    const materialDup = dup(f.materials.map((x) => x.id));
    if (materialDup) ctx.addIssue({ code: 'custom', message: `duplicate material ${materialDup}` });
    if (f.machine.maxCuttingFeedrate > f.machine.rapidFeedrate) {
      ctx.addIssue({ code: 'custom', message: 'maxCuttingFeedrate exceeds rapidFeedrate' });
    }
    if (!f.fixtures.some((x) => x.id === f.jobDefaults.fixture)) {
      ctx.addIssue({ code: 'custom', message: `unknown default fixture ${f.jobDefaults.fixture}` });
    }
    if (!f.materials.some((x) => x.id === f.jobDefaults.material)) {
      ctx.addIssue({
        code: 'custom',
        message: `unknown default material ${f.jobDefaults.material}`,
      });
    }
  });

export type CamFile = z.infer<typeof camFileSchema>;
export type Fixture = z.infer<typeof fixtureSchema>;
export type Material = z.infer<typeof materialSchema>;

/**
 * The configuration of one CAM job, as used by the operations: the selected fixture, the stock
 * (blank thickness from the job, side offset from the file) and the facing stepdowns of the
 * material. Built by `camConfigFor` (core/jobParams.ts) from the job parameters.
 */
export interface CamConfig {
  units: 'mm';
  wcs: CamFile['wcs'];
  machine: CamFile['machine'];
  fixture: Fixture;
  stock: { blankThickness: number; sideOffset: number; backsideAllowance: number };
  material: { name: string; facingMaxStepdown: number; facingFinishingStepdown: number };
  /** The index pins of the job (iteration 19). */
  pins: PinSettings;
  /** The glue-up drilling jig (iteration 23). */
  jig: CamFile['jig'];
  /** The side dots (iteration 24). */
  sideDots: CamFile['sideDots'];
}

export const CAM_FILE: CamFile = camFileSchema.parse(raw);
export const FIXTURES: readonly Fixture[] = CAM_FILE.fixtures;
export const MATERIALS: readonly Material[] = CAM_FILE.materials;

/** Builds a CamConfig from explicit choices (unknown ids fall back to the first entry). */
export function buildCamConfig(
  choice: {
    fixture: string;
    material: string;
    blankThickness: number;
    backsideAllowance: number;
    facingMaxStepdown?: number;
    facingFinishingStepdown?: number;
  } & Partial<PinSettings>,
): CamConfig {
  const fixture = FIXTURES.find((f) => f.id === choice.fixture) ?? FIXTURES[0]!;
  const pinDefaults = defaultPinSettings(fixture);
  const material = MATERIALS.find((m) => m.id === choice.material) ?? MATERIALS[0]!;
  return {
    units: CAM_FILE.units,
    wcs: CAM_FILE.wcs,
    machine: CAM_FILE.machine,
    jig: CAM_FILE.jig,
    sideDots: CAM_FILE.sideDots,
    fixture,
    stock: {
      blankThickness: choice.blankThickness,
      sideOffset: CAM_FILE.stock.sideOffset,
      backsideAllowance: choice.backsideAllowance,
    },
    material: {
      name: material.id,
      facingMaxStepdown: choice.facingMaxStepdown ?? material.facingMaxStepdown,
      facingFinishingStepdown: choice.facingFinishingStepdown ?? material.facingFinishingStepdown,
    },
    pins: {
      pinMode: choice.pinMode ?? pinDefaults.pinMode,
      pinDepth: choice.pinDepth ?? pinDefaults.pinDepth,
      pinPairs: choice.pinPairs ?? pinDefaults.pinPairs,
      pinPositions: choice.pinPositions ?? pinDefaults.pinPositions,
      pinGrid: choice.pinGrid ?? pinDefaults.pinGrid,
    },
  };
}

/**
 * Default pin settings (iteration 19): the fixture's pins at its hole depth. The fret pairs and
 * free positions start from examples: frets 0–1 and 11–12 at 10 and 12 mm, and the fixture's pins.
 */
export function defaultPinSettings(fixture: Fixture = FIXTURES[0]!): PinSettings {
  const { nut, indexPins } = fixture;
  return {
    pinMode: 'default',
    pinDepth: indexPins.depthInBoard,
    pinPairs: [
      { fretA: 0, fretB: 1, distance: 10 },
      { fretA: 11, fretB: 12, distance: 12 },
    ],
    // The fixture's pins as a starting point for free positions, rounded to 0.01 mm for the table.
    pinPositions: indexPins.positions.map((p) => ({
      x: Math.round((p.x - nut.x) * 100) / 100,
      y: Math.round((nut.y - p.y) * 100) / 100,
    })),
    pinGrid: fixture.pinGrid.defaultPoints.map((p) => ({ ...p })),
  };
}

export type BoardSide = 'front' | 'back';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** The configuration with the job defaults of cam.json. */
export const CAM_CONFIG: CamConfig = buildCamConfig(CAM_FILE.jobDefaults);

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

/**
 * The fixture's index pin centres in board coordinates (front side, x from the centerline, y from
 * the nut). The pins of a job are `boardPins` (core/pins.ts).
 */
export function indexPinsOnBoard(cfg: CamConfig = CAM_CONFIG): { x: number; y: number }[] {
  const { nut, indexPins } = cfg.fixture;
  // Rounded to 1 µm, so 13.65 stays 13.65 and is not shown as 13.6 (floating-point difference).
  const um = (v: number) => Math.round(v * 1000) / 1000;
  return indexPins.positions.map((p) => ({ x: um(p.x - nut.x), y: um(nut.y - p.y) }));
}
