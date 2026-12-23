import { describe, expect, it } from 'vitest';
import { CAM_STRATEGY } from '../../config/camStrategy';
import { holeMoves } from './ops/holes';
import type { Move } from './toolpath';

const b2 = CAM_STRATEGY.setups[0]!.operations.find((o) => o.id === 'B2')!;
const helix = { stepdown: 0.5, feed: 600 };
const feeds = (moves: Move[]) =>
  moves.filter((m): m is Extract<Move, { type: 'feed' }> => m.type === 'feed');

describe('pin holes (iteration 23)', () => {
  it('plunges straight down when the tool is as wide as the hole', () => {
    const moves = holeMoves(b2, CAM_STRATEGY, [{ x: 10, y: 20 }], 6, 2.5, {
      holeDiameter: 3,
      toolDiameter: 3,
      helix,
    });
    expect(feeds(moves)).toEqual([{ type: 'feed', x: 10, y: 20, z: 2.5, feed: 1000 }]);
  });

  it('bores a larger hole helically, counter-clockwise, down to the bottom', () => {
    const moves = holeMoves(b2, CAM_STRATEGY, [{ x: 10, y: 20 }], 6, 2.5, {
      holeDiameter: 6,
      toolDiameter: 3,
      helix,
    });
    const cut = feeds(moves);
    // Down to the top at the plunge feed, then the helix at its feed.
    expect(cut[0]).toEqual({ type: 'feed', x: 11.5, y: 20, z: 6, feed: 1000 });
    const helical = cut.slice(1, -1);
    for (const m of helical) {
      expect(Math.hypot(m.x - 10, m.y - 20)).toBeCloseTo(1.5, 9);
      expect(m.feed).toBe(600);
    }
    // 3.5 mm at ≤ 0.5 per turn: 7 turns, then a full circle at the bottom.
    const n = helical.findIndex((m) => m.z === 2.5) + 1;
    const perTurn = n / 7;
    expect(Number.isInteger(perTurn)).toBe(true);
    expect(helical.length).toBe(n + perTurn);
    expect(helical.slice(n).every((m) => m.z === 2.5)).toBe(true);
    // Counter-clockwise: the first step goes towards +Y from the +X start.
    expect(helical[0]!.y).toBeGreaterThan(20);
    // The z never rises and drops at most 0.5 per turn.
    helical.forEach((m, i) => {
      if (i >= perTurn) expect(helical[i - perTurn]!.z - m.z).toBeLessThanOrEqual(0.5 + 1e-9);
    });
    // Back to the centre before the retract.
    expect(cut.at(-1)).toMatchObject({ x: 10, y: 20, z: 2.5 });
  });
});
