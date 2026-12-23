import { describe, expect, it } from 'vitest';
import raw from './cam-strategy.json';
import { FIXTURES } from './cam';
import { CAM_STRATEGY, camStrategySchema, checkPinGridTools, toolByNumber } from './camStrategy';

type Raw = typeof raw;
const clone = (): Raw => structuredClone(raw);
const errors = (data: unknown) => {
  const r = camStrategySchema.safeParse(data);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('CAM strategy', () => {
  it('parses against the schema', () => {
    expect(errors(raw)).toEqual([]);
  });

  it('runs the backside before the frontside; side dots and the drilling jig are setups of their own', () => {
    expect(CAM_STRATEGY.setups.map((s) => s.side)).toEqual(['back', 'front', 'side', 'jig']);
  });

  it('checks the grid pin tool against the tool table', () => {
    const fixture = FIXTURES[0]!;
    const grid = (pinGrid: Partial<typeof fixture.pinGrid>) => [
      { ...fixture, pinGrid: { ...fixture.pinGrid, ...pinGrid } },
    ];
    expect(() => checkPinGridTools(CAM_STRATEGY, grid({}))).not.toThrow();
    expect(() => checkPinGridTools(CAM_STRATEGY, grid({ toolNumber: 99 }))).toThrow(
      /T99 is unknown/,
    );
    expect(() => checkPinGridTools(CAM_STRATEGY, grid({ toolDiameter: 4 }))).toThrow(/not 4 mm/);
    expect(() =>
      checkPinGridTools(CAM_STRATEGY, grid({ toolNumber: 1, toolDiameter: 6, pinDiameter: 3 })),
    ).toThrow(/wider than the pin/);
  });

  it('only leaves stock on roughing operations', () => {
    for (const op of CAM_STRATEGY.setups.flatMap((s) => s.operations)) {
      if (!op.roughing) expect(op.stockToLeave).toEqual({ radial: 0, axial: 0 });
    }
  });

  it('rejects stock to leave on a final operation', () => {
    const data = clone();
    data.setups[1]!.operations[0]!.stockToLeave.radial = 0.1;
    expect(errors(data)).toContain('F1a is a final operation and must not leave stock');
  });

  it('rejects unknown tools and duplicate ids', () => {
    const data = clone();
    data.setups[0]!.operations[0]!.tool = 99;
    data.setups[1]!.operations[1]!.id = 'F1a';
    expect(errors(data)).toEqual(
      expect.arrayContaining(['unknown tool T99', 'duplicate operation F1a']),
    );
  });

  it('looks up tools by number', () => {
    expect(toolByNumber(18).diameter).toBe(0.6);
    expect(() => toolByNumber(99)).toThrow('unknown tool T99');
  });
});
