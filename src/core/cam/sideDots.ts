import { CAM_CONFIG } from '../../config/cam';
import { CAM_STRATEGY, toolByNumber } from '../../config/camStrategy';
import type { FretboardGeometry } from '../fretboard';
import type { Point2 } from '../geometry/types';
import type { FretboardParams } from '../params';
import { placedSideDots, validateSideDots, type PlacedSideDot } from '../sideDots';
import {
  capFeeds,
  enabledOps,
  fmt,
  scaleComment,
  section,
  type CamOptions,
  type CamResult,
} from './job';
import { holeMoves } from './ops/holes';
import type { Move } from './toolpath';

/**
 * The side-dot program (iteration 24, docs/design.md §8.15): the finished board stands on its
 * treble edge in a vise, the bass edge up and level, the top face against the fixed jaw.
 *
 * Coordinates: X = across the edge from the top face (X0) toward the glue face (+X, X = thickness −
 * height of the dot), Y = −distance along the bass edge from the nut line (the body end toward −Y),
 * Z0 = the bass edge. The holes go down along −Z.
 */
export function sideDotToMachine(p: FretboardParams, d: Pick<PlacedSideDot, 's' | 'z'>): Point2 {
  return { x: p.thickness - d.z, y: -d.s };
}

export function buildSideDotProgram(
  params: FretboardParams,
  _geometry: FretboardGeometry,
  { strategy = CAM_STRATEGY, config = CAM_CONFIG }: CamOptions = {},
): CamResult {
  void _geometry;
  const { setup, ops } = enabledOps(strategy, 'side');
  const dots = placedSideDots(params);
  if (dots.length === 0) return { ok: false, issues: [{ code: 'noSideDots' }] };
  if (validateSideDots(params).length > 0)
    return { ok: false, issues: [{ code: 'invalidSideDots' }] };

  const rawSections = ops.map((op) => {
    if (op.geometry !== 'sideDots') {
      throw new Error(`side operation ${op.id}: geometry ${op.geometry} is not supported`);
    }
    const toolDiameter = toolByNumber(op.tool, strategy).diameter;
    // One group per diameter and depth, in the order of the first dot of each.
    const groups = new Map<string, PlacedSideDot[]>();
    for (const d of dots) {
      const key = `${d.diameter}|${d.depth}`;
      groups.set(key, [...(groups.get(key) ?? []), d]);
    }
    const moves: Move[] = [...groups.values()].flatMap((group) => {
      const { diameter, depth } = group[0]!;
      return holeMoves(
        op,
        strategy,
        group.map((d) => sideDotToMachine(params, d)),
        0,
        -depth,
        { holeDiameter: diameter, toolDiameter, helix: config.sideDots.helix },
      );
    });
    return section(op, strategy, moves);
  });
  const { sections, notes: feedNotes } = capFeeds(rawSections, config.machine.maxCuttingFeedrate);

  const sizes = [...new Set(dots.map((d) => `${fmt(d.diameter)} mm, ${fmt(d.depth)} mm deep`))];
  return {
    ok: true,
    program: {
      programNumber: config.wcs.programNumber,
      workOffset: config.wcs.workOffset,
      comment: `Fretboard Designer - ${params.instrumentType} ${scaleComment(params)} - ${setup.name}`,
      notes: [
        'SETUP: the finished board on its treble edge in a vise, BASS EDGE UP and level (parallel to the table), top face against the fixed jaw',
        `${config.wcs.workOffset}: X0 = top face, Y0 = nut line on the bass edge, Z0 = bass edge; glue face toward +X, body end toward -Y`,
        `DOTS: ${dots.length} side dots (${sizes.join('; ')})`,
        ...feedNotes,
      ],
      sections,
    },
  };
}
