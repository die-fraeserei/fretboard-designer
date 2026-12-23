import { z } from 'zod';
import {
  buildCamConfig,
  CAM_FILE,
  defaultPinSettings,
  FIXTURES,
  MATERIALS,
  type CamConfig,
} from '../config/cam';
import {
  MAX_GRID_PINS,
  MAX_PINS,
  MIN_PINS,
  onGrid,
  PIN_MODES,
  PIN_PAIR_COUNT,
  sameGridPoint,
  type GridPoint,
  type PinSettings,
} from './pins';

/**
 * Material & blank parameters of a CAM job (iteration 11, docs/design.md §8.11). They are part of
 * the design (stored and shared) but do not change the fretboard geometry, only the G-code.
 * Lengths in mm.
 */
export interface JobParams extends PinSettings {
  /** Fixture id from cam.json. */
  fixture: string;
  /** Material id from cam.json; choosing one sets its facing stepdowns. */
  material: string;
  blankThickness: number;
  facingMaxStepdown: number;
  facingFinishingStepdown: number;
  /** Stock left above the crown after the backside, removed by the frontside surfacing. */
  backsideAllowance: number;
}

export type JobLengthKey =
  'blankThickness' | 'backsideAllowance' | 'facingMaxStepdown' | 'facingFinishingStepdown';
export const JOB_LENGTH_KEYS: JobLengthKey[] = [
  'blankThickness',
  'backsideAllowance',
  'facingMaxStepdown',
  'facingFinishingStepdown',
];

const finite = z.number().finite();
export const jobParamsSchema = z.object({
  fixture: z.string(),
  material: z.string(),
  blankThickness: finite,
  facingMaxStepdown: finite,
  facingFinishingStepdown: finite,
  backsideAllowance: finite,
  // Index pins (iteration 19): data from before has none; `sanitizeJob` fills them.
  pinMode: z.enum(PIN_MODES).optional(),
  pinDepth: finite.optional(),
  pinPairs: z
    .array(z.object({ fretA: finite, fretB: finite, distance: finite }))
    .length(PIN_PAIR_COUNT)
    .optional(),
  pinPositions: z
    .array(z.object({ x: finite, y: finite }))
    .min(MIN_PINS)
    .max(MAX_PINS)
    .optional(),
  // Grid pins (iteration 23): data from before has none; `sanitizeJob` fills them.
  pinGrid: z
    .array(z.object({ col: z.number().int(), row: z.number().int() }))
    .max(MAX_GRID_PINS)
    .optional(),
});
/** Job parameters as stored or shared: the pin settings may be missing (before iteration 19). */
export type StoredJob = z.infer<typeof jobParamsSchema>;

export function materialStepdowns(id: string) {
  const m = MATERIALS.find((x) => x.id === id) ?? MATERIALS[0]!;
  return {
    facingMaxStepdown: m.facingMaxStepdown,
    facingFinishingStepdown: m.facingFinishingStepdown,
  };
}

export function defaultJobParams(): JobParams {
  const d = CAM_FILE.jobDefaults;
  return {
    fixture: d.fixture,
    material: d.material,
    blankThickness: d.blankThickness,
    backsideAllowance: d.backsideAllowance,
    ...materialStepdowns(d.material),
    ...defaultPinSettings(FIXTURES.find((f) => f.id === d.fixture)),
  };
}

/**
 * Replaces fixture or material ids that are not (or no longer) in cam.json by the defaults, and
 * completes missing pin settings (data from before iteration 19: the fixture's pins; before
 * iteration 23: the default grid points). Grid points off the fixture's grid and duplicates are
 * dropped.
 */
export function sanitizeJob(job: StoredJob): JobParams {
  const d = CAM_FILE.jobDefaults;
  const fixture = FIXTURES.some((f) => f.id === job.fixture) ? job.fixture : d.fixture;
  const fx = FIXTURES.find((f) => f.id === fixture)!;
  const pins = defaultPinSettings(fx);
  const grid = (points: GridPoint[]) =>
    points.filter((p, i) => onGrid(fx, p) && points.findIndex((q) => sameGridPoint(p, q)) === i);
  return {
    ...job,
    fixture,
    material: MATERIALS.some((m) => m.id === job.material) ? job.material : d.material,
    pinMode: job.pinMode ?? pins.pinMode,
    pinDepth: job.pinDepth ?? pins.pinDepth,
    pinPairs: job.pinPairs ?? pins.pinPairs,
    pinPositions: job.pinPositions ?? pins.pinPositions,
    pinGrid: job.pinGrid ? grid(job.pinGrid) : pins.pinGrid,
  };
}

export const JOB_VALIDATION_CODES = [
  'mustBePositive',
  'mustNotBeNegative',
  'finishingExceedsMax',
  'blankTooThin',
] as const;
export type JobValidationCode = (typeof JOB_VALIDATION_CODES)[number];

export interface JobIssue {
  field: JobLengthKey;
  code: JobValidationCode;
  values?: Record<string, number>;
}

/**
 * Checks the job parameters. With the board's max. crown thickness, the blank must also be thick
 * enough for the backside facing target (crown + allowance); without it that check is skipped.
 */
export function validateJob(job: JobParams, maxCrownThickness: number | null = null): JobIssue[] {
  const issues: JobIssue[] = [];
  for (const field of ['blankThickness', 'facingMaxStepdown', 'facingFinishingStepdown'] as const) {
    if (!(job[field] > 0)) issues.push({ field, code: 'mustBePositive' });
  }
  if (!(job.backsideAllowance >= 0)) {
    issues.push({ field: 'backsideAllowance', code: 'mustNotBeNegative' });
  }
  if (job.facingFinishingStepdown > job.facingMaxStepdown && job.facingMaxStepdown > 0) {
    issues.push({
      field: 'facingFinishingStepdown',
      code: 'finishingExceedsMax',
      values: { max: job.facingMaxStepdown },
    });
  }
  if (maxCrownThickness !== null && job.blankThickness > 0 && job.backsideAllowance >= 0) {
    const min = maxCrownThickness + job.backsideAllowance;
    if (job.blankThickness < min - 1e-9) {
      issues.push({ field: 'blankThickness', code: 'blankTooThin', values: { min } });
    }
  }
  return issues;
}

/** The CAM configuration for a job (unknown fixture / material ids fall back to the first). */
export function camConfigFor(job: JobParams): CamConfig {
  return buildCamConfig(job);
}
