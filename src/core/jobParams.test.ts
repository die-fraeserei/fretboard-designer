import { describe, expect, it } from 'vitest';
import { CAM_CONFIG, defaultPinSettings, FIXTURES } from '../config/cam';
import {
  camConfigFor,
  defaultJobParams,
  materialStepdowns,
  sanitizeJob,
  validateJob,
} from './jobParams';

describe('job parameters', () => {
  it('defaults to the guitar fixture, ebony and a 9 mm blank', () => {
    expect(defaultJobParams()).toEqual({
      fixture: 'guitar',
      material: 'ebony',
      blankThickness: 9,
      backsideAllowance: 1,
      facingMaxStepdown: 1,
      facingFinishingStepdown: 0.5,
      ...defaultPinSettings(FIXTURES[0]!),
    });
    expect(camConfigFor(defaultJobParams())).toEqual(CAM_CONFIG);
  });

  it('knows the stepdowns of each material', () => {
    expect(materialStepdowns('maple')).toEqual({
      facingMaxStepdown: 1.5,
      facingFinishingStepdown: 0.5,
    });
    expect(materialStepdowns('rosewood')).toEqual({
      facingMaxStepdown: 1,
      facingFinishingStepdown: 0.5,
    });
  });

  it('maps the job to the CAM configuration', () => {
    const c = camConfigFor({ ...defaultJobParams(), blankThickness: 8, facingMaxStepdown: 0.8 });
    expect(c.stock.blankThickness).toBe(8);
    expect(c.material.facingMaxStepdown).toBe(0.8);
  });

  it('replaces unknown fixture and material ids', () => {
    expect(sanitizeJob({ ...defaultJobParams(), fixture: 'x', material: 'oak' })).toMatchObject({
      fixture: 'guitar',
      material: 'ebony',
    });
  });

  it('completes stored jobs without index pin settings (iteration 19)', () => {
    const { pinMode, pinDepth, pinPairs, pinPositions, ...stored } = defaultJobParams();
    void [pinMode, pinDepth, pinPairs, pinPositions];
    const job = sanitizeJob(stored);
    expect(job).toMatchObject(defaultPinSettings(FIXTURES[0]!));
    expect(job.pinMode).toBe('default');
    expect(job.pinPositions).toHaveLength(4);
  });

  it('completes the grid points and drops points off the grid or picked twice (iteration 23)', () => {
    const { pinGrid, ...stored } = defaultJobParams();
    void pinGrid;
    expect(sanitizeJob(stored).pinGrid).toEqual(FIXTURES[0]!.pinGrid.defaultPoints);
    const picked = [
      { col: 1, row: 2 },
      { col: 99, row: 0 },
      { col: 1, row: 2 },
      { col: -2, row: -3 },
    ];
    expect(sanitizeJob({ ...stored, pinGrid: picked }).pinGrid).toEqual([
      { col: 1, row: 2 },
      { col: -2, row: -3 },
    ]);
  });

  it('validates the values', () => {
    expect(validateJob(defaultJobParams())).toEqual([]);
    expect(
      validateJob({
        ...defaultJobParams(),
        blankThickness: 0,
        facingMaxStepdown: 0.4,
        backsideAllowance: -1,
      }),
    ).toEqual([
      { field: 'blankThickness', code: 'mustBePositive' },
      { field: 'backsideAllowance', code: 'mustNotBeNegative' },
      { field: 'facingFinishingStepdown', code: 'finishingExceedsMax', values: { max: 0.4 } },
    ]);
  });

  it('requires a blank of at least crown + allowance when the crown is known', () => {
    expect(validateJob({ ...defaultJobParams(), blankThickness: 7 }, 6.04)).toEqual([
      { field: 'blankThickness', code: 'blankTooThin', values: { min: 7.04 } },
    ]);
    expect(validateJob({ ...defaultJobParams(), blankThickness: 7.04 }, 6.04)).toEqual([]);
    expect(validateJob({ ...defaultJobParams(), blankThickness: 7 })).toEqual([]);
  });
});
