import { z } from 'zod';
import { buildCamConfig, CAM_FILE, FIXTURES, MATERIALS, type CamConfig } from '../config/cam';

/**
 * Material & blank parameters of a CAM job (iteration 11, docs/design.md §8.11). They are part of
 * the design (stored and shared) but do not change the fretboard geometry, only the G-code.
 * Lengths in mm.
 */
export interface JobParams {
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

export type JobLengthKey = Exclude<keyof JobParams, 'fixture' | 'material'>;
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
});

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
  };
}

/** Replaces fixture or material ids that are not (or no longer) in cam.json by the defaults. */
export function sanitizeJob(job: JobParams): JobParams {
  const d = CAM_FILE.jobDefaults;
  return {
    ...job,
    fixture: FIXTURES.some((f) => f.id === job.fixture) ? job.fixture : d.fixture,
    material: MATERIALS.some((m) => m.id === job.material) ? job.material : d.material,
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
