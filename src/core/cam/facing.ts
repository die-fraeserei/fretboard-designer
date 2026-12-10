import { CAM_CONFIG, type CamConfig } from '../../config/cam';

/**
 * Backside facing (planing) of the glue face. See docs/design.md §8.6.
 *
 * After the backside, the stock is `finishedThickness + backsideAllowance` thick; the frontside
 * radius pass removes the allowance. The removal is split into equal roughing levels of at most
 * `facingMaxStepdown`, followed by one finishing level of `facingFinishingStepdown`.
 * Z levels are measured from the fixture top (the blank lies on the fixture, glue face up).
 */
export interface FacingInput {
  blankThickness: number;
  /** Thickest point of the finished board, i.e. the crown: `geometry.maxCrownThickness`. */
  finishedThickness: number;
  backsideAllowance: number;
  maxStepdown: number;
  finishingStepdown: number;
}

export interface FacingPlan {
  /** Stock thickness after the backside. */
  targetThickness: number;
  /** Total material removed from the glue face. */
  removal: number;
  /** Z of each pass, top to bottom; the last one equals targetThickness. Empty if nothing to remove. */
  levels: number[];
}

export type FacingResult =
  { ok: true; plan: FacingPlan } | { ok: false; code: 'blankTooThin'; missing: number };

const EPS = 1e-9;

export function planBacksideFacing(input: FacingInput): FacingResult {
  const { blankThickness, finishedThickness, backsideAllowance, maxStepdown, finishingStepdown } =
    input;
  const targetThickness = finishedThickness + backsideAllowance;
  const removal = blankThickness - targetThickness;
  if (removal < -EPS) return { ok: false, code: 'blankTooThin', missing: -removal };
  if (removal <= EPS) return { ok: true, plan: { targetThickness, removal: 0, levels: [] } };
  if (removal <= finishingStepdown + EPS) {
    return { ok: true, plan: { targetThickness, removal, levels: [targetThickness] } };
  }
  const roughing = removal - finishingStepdown;
  const n = Math.ceil(roughing / maxStepdown - EPS);
  const step = roughing / n;
  const levels = Array.from({ length: n }, (_, i) => blankThickness - (i + 1) * step);
  levels.push(targetThickness);
  return { ok: true, plan: { targetThickness, removal, levels } };
}

/** Convenience wrapper that takes stock and material values from the CAM config. */
export function planBacksideFacingFromConfig(
  finishedThickness: number,
  cfg: CamConfig = CAM_CONFIG,
): FacingResult {
  return planBacksideFacing({
    blankThickness: cfg.stock.blankThickness,
    finishedThickness,
    backsideAllowance: cfg.stock.backsideAllowance,
    maxStepdown: cfg.material.facingMaxStepdown,
    finishingStepdown: cfg.material.facingFinishingStepdown,
  });
}
