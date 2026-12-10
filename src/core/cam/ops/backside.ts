import type { CamOperation, CamStrategy, CamTool } from '../../../config/camStrategy';
import type { Point2 } from '../../geometry/types';
import { offsetConvex, perimeter, withOrientation } from '../polygon';
import type { Move } from '../toolpath';

/**
 * Backside operations (B1–B3), see docs/design.md §8.5–8.6. The blank lies on the fixture with
 * the glue face up; all coordinates here are machine WCS (X, Y) and Z above the fixture top.
 */
interface Heights {
  retract: number;
  clearance: number;
  feedAbove: number;
}

function heights(op: CamOperation, strategy: CamStrategy, stockTop: number): Heights {
  const retract = stockTop + (op.heights?.retractAboveStock ?? strategy.defaults.retractAboveStock);
  return {
    retract,
    clearance: retract + strategy.defaults.clearanceAboveRetract,
    feedAbove: op.heights?.feedHeightAboveTop ?? strategy.defaults.feedHeightAboveTop,
  };
}

export interface Rect {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/**
 * B1: faces the stock rectangle with zigzag passes along Y at each Z level. Passes start and end
 * `extension + r` beyond the stock, so every Z move and every stepover happens outside the stock.
 */
export function facingMoves(
  op: CamOperation,
  tool: CamTool,
  strategy: CamStrategy,
  stock: Rect,
  blankThickness: number,
  levels: number[],
): Move[] {
  const h = heights(op, strategy, blankThickness);
  const r = tool.diameter / 2;
  const stepover = op.stepover ?? tool.diameter / 2;
  const n = Math.max(1, Math.ceil((stock.xMax - stock.xMin) / stepover - 1e-9));
  const xs = Array.from(
    { length: n + 1 },
    (_, i) => stock.xMin + ((stock.xMax - stock.xMin) * i) / n,
  );
  const ext = (op.extension ?? 0) + r;
  const yA = stock.yMin - ext;
  const yB = stock.yMax + ext;
  const cut = op.feeds.cutting ?? 0;
  const plunge = op.feeds.plunge ?? cut;

  const moves: Move[] = [{ type: 'rapid', z: h.clearance }];
  levels.forEach((z, k) => {
    moves.push({ type: 'comment', text: `Level ${k + 1} of ${levels.length}: Z${z.toFixed(3)}` });
    if (k > 0) moves.push({ type: 'rapid', z: h.retract });
    moves.push({ type: 'rapid', x: xs[0]!, y: yA });
    moves.push({ type: 'rapid', z: blankThickness + h.feedAbove });
    moves.push({ type: 'feed', x: xs[0]!, y: yA, z, feed: plunge });
    xs.forEach((x, i) => {
      const [from, to] = i % 2 === 0 ? [yA, yB] : [yB, yA];
      if (i > 0) moves.push({ type: 'feed', x, y: from, z, feed: cut });
      moves.push({ type: 'feed', x, y: to, z, feed: cut });
    });
  });
  moves.push({ type: 'rapid', z: h.clearance });
  return moves;
}

/** B2: drills the index pin holes with plain plunges (no canned cycle). */
export function pinHoleMoves(
  op: CamOperation,
  strategy: CamStrategy,
  holes: Point2[],
  stockTop: number,
  depth: number,
): Move[] {
  const h = heights(op, strategy, stockTop);
  const plunge = op.feeds.plunge ?? op.feeds.cutting ?? 0;
  const ordered = [...holes].sort((a, b) => b.y - a.y || a.x - b.x);
  const moves: Move[] = [{ type: 'rapid', z: h.clearance }];
  for (const p of ordered) {
    moves.push({ type: 'rapid', x: p.x, y: p.y });
    moves.push({ type: 'rapid', z: stockTop + h.feedAbove });
    moves.push({ type: 'feed', x: p.x, y: p.y, z: stockTop - depth, feed: plunge });
    moves.push({ type: 'rapid', z: stockTop + h.feedAbove });
  }
  moves.push({ type: 'rapid', z: h.clearance });
  return moves;
}

/**
 * B3: rough contour around the (mirrored) board outline, offset by the radial stock to leave plus
 * the tool radius. Climb milling with an M3 spindle on an outside contour runs clockwise. The tool
 * ramps down along the contour (at most the ramp angle, and at most `ramp.maxStepdown` per lap)
 * to the fixture top, then makes one full lap at final depth.
 */
export function roughContourMoves(
  op: CamOperation,
  tool: CamTool,
  strategy: CamStrategy,
  outline: Point2[],
  stockTop: number,
): Move[] {
  const h = heights(op, strategy, stockTop);
  const path = withOrientation(
    offsetConvex(outline, op.stockToLeave.radial + tool.diameter / 2),
    true,
  );
  const lap = perimeter(path);
  const ramp = op.entry.ramp;
  const slope = Math.min(
    ramp ? Math.tan((ramp.angle * Math.PI) / 180) : Infinity,
    ramp ? ramp.maxStepdown / lap : Infinity,
  );
  const cut = op.feeds.cutting ?? 0;
  const rampFeed = op.feeds.ramp ?? cut;
  const plunge = op.feeds.plunge ?? cut;
  const bottom = 0;
  const start = path[0]!;

  const moves: Move[] = [
    { type: 'rapid', z: h.clearance },
    { type: 'rapid', x: start.x, y: start.y },
    { type: 'rapid', z: stockTop + h.feedAbove },
    { type: 'feed', x: start.x, y: start.y, z: stockTop, feed: plunge },
  ];
  let z = stockTop;
  let i = 0;
  let pos = start;
  let finalLapLeft = lap;
  // Ramp down, then one full lap at the bottom starting where the ramp ended.
  while (finalLapLeft > 1e-9) {
    const next = path[(i + 1) % path.length]!;
    const len = Math.hypot(next.x - pos.x, next.y - pos.y);
    if (z > bottom + 1e-9) {
      const zEnd = z - slope * len;
      if (zEnd >= bottom) {
        moves.push({ type: 'feed', x: next.x, y: next.y, z: zEnd, feed: rampFeed });
        z = zEnd;
        pos = next;
        i++;
      } else {
        const t = (z - bottom) / (slope * len);
        pos = { x: pos.x + t * (next.x - pos.x), y: pos.y + t * (next.y - pos.y) };
        moves.push({ type: 'feed', x: pos.x, y: pos.y, z: bottom, feed: rampFeed });
        z = bottom;
      }
      continue;
    }
    const step = Math.min(len, finalLapLeft);
    const t = len === 0 ? 1 : step / len;
    const to = { x: pos.x + t * (next.x - pos.x), y: pos.y + t * (next.y - pos.y) };
    moves.push({ type: 'feed', x: to.x, y: to.y, z: bottom, feed: cut });
    finalLapLeft -= step;
    if (t >= 1 - 1e-12) {
      pos = next;
      i++;
    } else pos = to;
  }
  moves.push({ type: 'rapid', z: h.clearance });
  return moves;
}
