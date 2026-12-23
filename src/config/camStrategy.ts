import { z } from 'zod';
import raw from './cam-strategy.json';
import { FIXTURES } from './cam';

/**
 * CAM strategy: tools, setups and operations, in machining order. This file is the single source
 * of truth for the CAM code and for the tables in docs/design.md §8.4–8.5, which are generated
 * from it (`npm run docs:cam`). All lengths in mm, feeds in mm/min.
 */
const positive = z.number().positive();
const nonNegative = z.number().nonnegative();

export const TOOL_TYPES = ['face mill', 'flat end mill', 'ball end mill'] as const;
export const OP_STRATEGIES = ['face', 'drill', 'contour2d', 'parallel', 'slot', 'pocket'] as const;

/** What an operation machines; resolved from the fretboard geometry and cam.json at runtime. */
export const OP_GEOMETRIES = [
  'stock',
  'indexPins',
  'outline',
  'surface',
  'fretSlots',
  'nutSlot',
  'edgeBodyEnd',
  'edgeNut',
  'edgeTreble',
  'edgeBass',
  // The glue-up drilling jig (iteration 23).
  'jigHoles',
  'jigOutline',
  // The side dots in the bass edge (iteration 24).
  'sideDots',
] as const;

/** Z references for depth.top / depth.bottom. */
export const DEPTH_TOPS = ['stockTop', 'holeTop', 'surface'] as const;
export const DEPTH_BOTTOMS = [
  'facingTarget',
  'pinHoleDepth',
  'fixtureTop',
  'surface',
  'slotDepth',
  'nutSlotBottom',
  'jigBottom',
  'sideDotDepth',
] as const;

const toolSchema = z.object({
  number: z.number().int().positive(),
  description: z.string().min(1),
  type: z.enum(TOOL_TYPES),
  diameter: positive,
  flutes: z.number().int().positive(),
  fluteLength: positive,
  spindleRpm: positive,
});

const operationSchema = z.object({
  /** e.g. `B1`, `F2`; variants of one step carry a letter, e.g. `F1a` / `F1b`. */
  id: z.string().regex(/^[A-Z]\d+[a-z]?$/),
  name: z.string().min(1),
  strategy: z.enum(OP_STRATEGIES),
  tool: z.number().int().positive(),
  description: z.string().min(1),
  geometry: z.enum(OP_GEOMETRIES),
  /** Roughing operations may leave stock; final operations must cut to size (§8.6). */
  roughing: z.boolean().default(false),
  enabled: z.boolean().default(true),
  /** Only run the operation for flat or for radiused boards. */
  when: z.enum(['always', 'flat', 'radiused']).default('always'),
  feeds: z.object({
    cutting: positive.optional(),
    plunge: positive.optional(),
    ramp: positive.optional(),
    entry: positive.optional(),
  }),
  depth: z.object({
    top: z.enum(DEPTH_TOPS),
    bottom: z.enum(DEPTH_BOTTOMS),
    /** Max depth per Z level; 'material' takes the facing stepdowns from cam.json; omitted = one level. */
    stepdown: z.union([positive, z.literal('material')]).optional(),
    /** A last, thinner level at the bottom (finishing step), below the roughing levels. */
    finishingStepdown: positive.optional(),
    /** Split the depth into equal levels. */
    even: z.boolean().default(false),
    /** Added to the bottom reference, e.g. -0.1 to cut 0.1 below the fixture top. */
    bottomOffset: z.number().default(0),
  }),
  stepover: positive.optional(),
  passDirection: z.enum(['alongY', 'alongX']).optional(),
  zigzag: z.boolean().default(false),
  finishingStepovers: z
    .object({ count: z.number().int().positive(), stepover: positive })
    .optional(),
  /** Extension of open contours / passes beyond the geometry at both ends. */
  extension: nonNegative.optional(),
  /** Surfacing: the tool centre stays within the board outline offset by this distance. */
  boundaryOffset: nonNegative.optional(),
  entry: z.object({
    ramp: z
      .object({ type: z.enum(['profile', 'helix']), angle: positive, maxStepdown: positive })
      .optional(),
    leadArcs: z.boolean().optional(),
    leadRadius: positive.optional(),
    plungeOutside: z.boolean().optional(),
  }),
  heights: z
    .object({ retractAboveStock: positive.optional(), feedHeightAboveTop: positive.optional() })
    .optional(),
  stockToLeave: z.object({ radial: nonNegative, axial: nonNegative }),
  /** Holding tabs of a through contour (iteration 23): count, width of the bridge, height. */
  tabs: z
    .object({ count: z.number().int().positive(), width: positive, height: positive })
    .optional(),
});

const setupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** `jig`: the glue-up drilling jig (iteration 23), cut from plywood on the spoilboard. */
  side: z.enum(['back', 'front', 'jig', 'side']),
  operations: z.array(operationSchema).min(1),
});

export const camStrategySchema = z
  .object({
    version: z.literal(1),
    defaults: z.object({
      clearanceAboveRetract: positive,
      retractAboveStock: positive,
      feedHeightAboveTop: positive,
      tolerance: positive,
      compensation: z.enum(['climb', 'conventional']),
      coolant: z.enum(['off', 'mist', 'flood']),
    }),
    tools: z.array(toolSchema).min(1),
    setups: z.array(setupSchema).min(1),
  })
  .superRefine((s, ctx) => {
    const toolNumbers = new Set<number>();
    s.tools.forEach((t, i) => {
      if (toolNumbers.has(t.number)) {
        ctx.addIssue({
          code: 'custom',
          path: ['tools', i, 'number'],
          message: `duplicate tool T${t.number}`,
        });
      }
      toolNumbers.add(t.number);
    });
    const opIds = new Set<string>();
    s.setups.forEach((setup, si) =>
      setup.operations.forEach((op, oi) => {
        const path = ['setups', si, 'operations', oi];
        if (opIds.has(op.id)) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'id'],
            message: `duplicate operation ${op.id}`,
          });
        }
        opIds.add(op.id);
        if (!toolNumbers.has(op.tool)) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'tool'],
            message: `unknown tool T${op.tool}`,
          });
        }
        if (!op.roughing && (op.stockToLeave.radial > 0 || op.stockToLeave.axial > 0)) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'stockToLeave'],
            message: `${op.id} is a final operation and must not leave stock`,
          });
        }
      }),
    );
  });

export type CamStrategy = z.infer<typeof camStrategySchema>;
export type CamTool = CamStrategy['tools'][number];
export type CamSetup = CamStrategy['setups'][number];
export type CamOperation = CamSetup['operations'][number];

export const CAM_STRATEGY: CamStrategy = camStrategySchema.parse(raw);

/**
 * Checks the grid pins of the fixtures (iteration 23) against the tool table: the tool must exist
 * with the diameter given in cam.json and must not be wider than the pin. Throws at startup.
 */
export function checkPinGridTools(s: CamStrategy = CAM_STRATEGY, fixtures = FIXTURES): void {
  for (const f of fixtures) {
    const g = f.pinGrid;
    const tool = s.tools.find((t) => t.number === g.toolNumber);
    if (!tool)
      throw new Error(`cam.json: fixture ${f.id}: pinGrid tool T${g.toolNumber} is unknown`);
    if (Math.abs(tool.diameter - g.toolDiameter) > 1e-9) {
      throw new Error(
        `cam.json: fixture ${f.id}: pinGrid tool T${g.toolNumber} is ${tool.diameter} mm, not ${g.toolDiameter} mm`,
      );
    }
    if (g.toolDiameter > g.pinDiameter + 1e-9) {
      throw new Error(
        `cam.json: fixture ${f.id}: the pinGrid tool (${g.toolDiameter} mm) is wider than the pin (${g.pinDiameter} mm)`,
      );
    }
  }
}
checkPinGridTools();

/**
 * Diameter of the tool that cuts the nut slot (operation with geometry `nutSlot`, iteration 16), or
 * 0 if no enabled operation cuts it. The nut slot must be at least this wide.
 */
export function nutSlotToolDiameter(s: CamStrategy = CAM_STRATEGY): number {
  const op = s.setups
    .flatMap((x) => x.operations)
    .find((o) => o.geometry === 'nutSlot' && o.enabled);
  return op ? toolByNumber(op.tool, s).diameter : 0;
}

/**
 * Diameter of the tool that drills the side dots (operation with geometry `sideDots`, iteration
 * 24), or 0 if none: no dot can be smaller.
 */
export function sideDotToolDiameter(s: CamStrategy = CAM_STRATEGY): number {
  const op = s.setups
    .flatMap((x) => x.operations)
    .find((o) => o.geometry === 'sideDots' && o.enabled);
  return op ? toolByNumber(op.tool, s).diameter : 0;
}

export function toolByNumber(n: number, s: CamStrategy = CAM_STRATEGY): CamTool {
  const tool = s.tools.find((t) => t.number === n);
  if (!tool) throw new Error(`unknown tool T${n}`);
  return tool;
}
