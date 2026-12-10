import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { planBacksideFacing, planBacksideFacingFromConfig } from './facing';

const base = { backsideAllowance: 1, maxStepdown: 1, finishingStepdown: 0.5 };

describe('planBacksideFacing', () => {
  it('leaves the finished thickness plus the allowance', () => {
    const r = planBacksideFacing({ ...base, blankThickness: 9, finishedThickness: 6.35 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.targetThickness).toBeCloseTo(7.35, 9);
    expect(r.plan.removal).toBeCloseTo(1.65, 9);
    // 1.15 roughing -> 2 x 0.575, then 0.5 finishing
    expect(r.plan.levels).toHaveLength(3);
    expect(r.plan.levels[0]).toBeCloseTo(8.425, 9);
    expect(r.plan.levels[1]).toBeCloseTo(7.85, 9);
    expect(r.plan.levels[2]).toBeCloseTo(7.35, 9);
  });

  it('uses a single finishing pass when at most the finishing stepdown is removed', () => {
    const r = planBacksideFacing({ ...base, blankThickness: 7.7, finishedThickness: 6.35 });
    expect(r.ok && r.plan.levels).toEqual([7.35]);
  });

  it('has no passes when the blank already has the target thickness', () => {
    const r = planBacksideFacing({ ...base, blankThickness: 7.35, finishedThickness: 6.35 });
    expect(r.ok && r.plan.levels).toEqual([]);
  });

  it('reports a blank that is too thin', () => {
    const r = planBacksideFacing({ ...base, blankThickness: 7, finishedThickness: 6.35 });
    expect(r).toEqual({ ok: false, code: 'blankTooThin', missing: expect.closeTo(0.35, 9) });
  });

  it('never exceeds the step limits and ends exactly at the target', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 4, max: 8, noNaN: true }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        (finished, extra) => {
          const blank = finished + 1 + extra;
          const r = planBacksideFacing({
            ...base,
            blankThickness: blank,
            finishedThickness: finished,
          });
          expect(r.ok).toBe(true);
          if (!r.ok) return;
          let z = blank;
          r.plan.levels.forEach((level, i) => {
            const limit =
              i === r.plan.levels.length - 1 ? base.finishingStepdown : base.maxStepdown;
            expect(z - level).toBeLessThanOrEqual(limit + 1e-9);
            expect(z - level).toBeGreaterThan(0);
            z = level;
          });
          if (r.plan.levels.length > 0) expect(z).toBeCloseTo(finished + 1, 9);
        },
      ),
    );
  });

  it('reads blank, allowance and material limits from the config', () => {
    const r = planBacksideFacingFromConfig(6);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.targetThickness).toBeCloseTo(7, 9);
    expect(r.plan.levels.at(-1)).toBeCloseTo(7, 9);
  });
});
