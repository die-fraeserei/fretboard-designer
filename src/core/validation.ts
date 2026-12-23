import {
  MAX_FRETS,
  MAX_STRINGS,
  MIN_STRINGS,
  type FretboardParams,
  type ValidationIssue,
} from './params';
import { endLine, halfWidthAt, hasZeroFret, outline, startLine } from './geometry/outline';
import { fanAngle, fretLine, scales } from './geometry/fan';
import { nutSlotDepthRange } from './geometry/nut';
import { nutSlotToolDiameter } from '../config/camStrategy';
import { LIMITS } from '../config/limits';
import { fretDistance } from './geometry/scale';
import { radiusAt } from './geometry/surface';
import { minStringGap } from './geometry/strings';
import { resolveWidths } from './geometry/widths';

const POSITIVE_FIELDS = [
  'scaleLength',
  'widthAtNut',
  'widthAt12',
  'thickness',
  'fretSlotWidth',
  'fretSlotDepth',
] as const;

const NON_NEGATIVE_FIELDS = ['edgeToBassString', 'edgeToTrebleString', 'extraLength'] as const;

/** In `strings` mode the widths are derived: their problems belong to the string spreads. */
const SPREAD_FIELD_FOR = {
  widthAtNut: 'stringSpreadAtNut',
  widthAt12: 'stringSpreadAtSaddle',
} as const;

/**
 * Semantic validation incl. cross-field rules. Returns an empty list for a valid parameter set.
 * Geometry functions may assume validated input, with the widths resolved (`resolveWidths`).
 */
export function validateParams(p: FretboardParams): ValidationIssue[] {
  if (p.widthMode !== 'strings') return validateResolved(p);
  const spreads = (['stringSpreadAtNut', 'stringSpreadAtSaddle'] as const).filter(
    (field) => !(p[field] > 0),
  );
  if (spreads.length > 0) return spreads.map((field) => ({ field, code: 'mustBePositive' }));
  return validateResolved(resolveWidths(p)).map((issue) =>
    issue.field === 'widthAtNut' || issue.field === 'widthAt12'
      ? { ...issue, field: SPREAD_FIELD_FOR[issue.field] }
      : issue,
  );
}

function validateResolved(p: FretboardParams): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const field of POSITIVE_FIELDS) {
    // The single scale length is unused (and hidden) on a multiscale board.
    if (field === 'scaleLength' && p.multiscale) continue;
    if (!(p[field] > 0)) issues.push({ field, code: 'mustBePositive' });
  }
  if (p.multiscale) validMultiscale(p, issues);
  for (const field of NON_NEGATIVE_FIELDS) {
    if (!(p[field] >= 0)) issues.push({ field, code: 'mustNotBeNegative' });
  }
  // The edge thickness range comes from limits.json (iteration 20).
  const { minThickness, maxThickness } = LIMITS;
  if (p.thickness > 0 && !(p.thickness >= minThickness && p.thickness <= maxThickness)) {
    issues.push({
      field: 'thickness',
      code: 'thicknessRange',
      values: { min: minThickness, max: maxThickness },
    });
  }
  if (!Number.isInteger(p.fretCount) || p.fretCount < 1 || p.fretCount > MAX_FRETS) {
    issues.push({ field: 'fretCount', code: 'fretCountRange', values: { min: 1, max: MAX_FRETS } });
  }
  const stringsOk = validStrings(p, issues);
  // Everything below needs a sane basic shape.
  if (issues.length > 0) return issues;

  if (p.multiscale && validFan(p, issues)) return issues;

  if (validNut(p, issues)) return issues;

  // The board ends are slanted on a fanned board (iteration 22): the extremes are at its corners.
  const corners = outline(p);
  const yStart = Math.min(corners[0]!.y, corners[1]!.y);
  const yEnd = Math.max(corners[2]!.y, corners[3]!.y);
  const minHalfWidth = Math.min(halfWidthAt(p, yStart), halfWidthAt(p, yEnd));

  // The taper may be extrapolated to zero or negative width for extreme inputs.
  if (minHalfWidth <= 0) {
    issues.push({ field: 'widthAt12', code: 'boardTooNarrow' });
    return issues;
  }

  // Both outer strings must lie on the board with a gap between them, everywhere (the minimum width is at an end).
  if (p.edgeToBassString + p.edgeToTrebleString >= 2 * minHalfWidth) {
    issues.push({
      field: 'edgeToBassString',
      code: 'stringsDoNotFit',
      values: { width: 2 * minHalfWidth },
    });
  } else if (stringsOk && minStringGap(p) <= 0) {
    // Neighbouring strings must not touch, at the nut or at the board end.
    issues.push({ field: 'stringGauges', code: 'stringsTooTight' });
  }

  // Radius: both flat or both radiused, and larger than the half width everywhere.
  if ((p.radiusAtNut === null) !== (p.radiusAt12 === null)) {
    issues.push({
      field: p.radiusAtNut === null ? 'radiusAtNut' : 'radiusAt12',
      code: 'radiusMixedFlat',
    });
  } else if (p.radiusAtNut !== null && p.radiusAt12 !== null) {
    // R(y) and hw(y) are both linear, so R − hw is minimal at one of the ends.
    for (const y of [yStart, yEnd]) {
      const r = radiusAt(p, y)!;
      const hw = halfWidthAt(p, y);
      if (!(r > hw)) {
        if (y === yStart) {
          issues.push({ field: 'radiusAtNut', code: 'radiusTooSmall', values: { min: hw } });
        } else if (r > 0) {
          // The radius is extrapolated beyond the 12th fret: say so, with its value at the end.
          issues.push({
            field: 'radiusAt12',
            code: 'radiusTooSmallAtEnd',
            values: { radius: r, min: hw },
          });
        } else {
          issues.push({ field: 'radiusAt12', code: 'radiusZeroAtEnd' });
        }
        break;
      }
    }
  }

  // Depth is measured from the local surface; the thinnest spot under a slot is at the edge (z = T).
  if (!p.fretless && p.fretSlotDepth >= p.thickness) {
    issues.push({
      field: 'fretSlotDepth',
      code: 'slotDepthTooDeep',
      values: { max: p.thickness },
    });
  }

  // Slots (fret slots or fret lines) must not overlap each other, the nut edge or the board end.
  const slotWidth = !p.fretless ? p.fretSlotWidth : p.fretLines ? p.fretLineWidth : null;
  if (slotWidth !== null && slotWidth > 0) {
    const n = p.fretCount;
    // On a fanned board the frets are closest on the treble side (the shorter scale).
    const L = scales(p).treble;
    const smallestGap =
      n >= 2 ? fretDistance(L, n) - fretDistance(L, n - 1) : 2 * fretDistance(L, 1);
    if (slotWidth >= smallestGap) {
      issues.push({
        field: p.fretless ? 'fretLineWidth' : 'fretSlotWidth',
        code: 'slotsOverlap',
        values: { max: smallestGap },
      });
    }
    if (p.extraLength <= slotWidth / 2) {
      issues.push({
        field: 'extraLength',
        code: 'extraLengthTooShort',
        values: { min: slotWidth / 2 },
      });
    }
  }

  // The nut slot needs a flat bottom across the full width, without cutting through the board.
  if (p.nutSlot && issues.every((i) => i.field !== 'radiusAtNut' && i.field !== 'radiusAt12')) {
    const { min, max } = nutSlotDepthRange(p);
    if (p.nutSlotDepth >= max) {
      issues.push({ field: 'nutSlotDepth', code: 'slotDepthTooDeep', values: { max } });
    } else if (p.nutSlotDepth <= min) {
      issues.push({ field: 'nutSlotDepth', code: 'nutSlotTooShallow', values: { min } });
    }
  }

  if (p.blindBinding) {
    if (!(p.bindingWidth > 0)) {
      issues.push({ field: 'bindingWidth', code: 'mustBePositive' });
    } else if (p.bindingWidth >= minHalfWidth) {
      issues.push({ field: 'bindingWidth', code: 'bindingTooWide', values: { max: minHalfWidth } });
    }
  }

  if (p.fretless && p.fretLines) {
    if (!(p.fretLineWidth > 0)) issues.push({ field: 'fretLineWidth', code: 'mustBePositive' });
    if (!(p.fretLineDepth > 0)) {
      issues.push({ field: 'fretLineDepth', code: 'mustBePositive' });
    } else if (p.fretLineDepth >= p.thickness) {
      issues.push({
        field: 'fretLineDepth',
        code: 'slotDepthTooDeep',
        values: { max: p.thickness },
      });
    }
  }

  return issues;
}

/** Multiscale scales and perpendicular fret (iteration 22). */
function validMultiscale(p: FretboardParams, issues: ValidationIssue[]): void {
  const before = issues.length;
  for (const field of ['scaleBass', 'scaleTreble'] as const) {
    if (!(p[field] > 0)) issues.push({ field, code: 'mustBePositive' });
  }
  if (issues.length === before && p.scaleBass < p.scaleTreble) {
    issues.push({ field: 'scaleBass', code: 'bassScaleShorter' });
  }
  if (
    !Number.isInteger(p.perpendicularFret) ||
    p.perpendicularFret < 0 ||
    p.perpendicularFret > p.fretCount
  ) {
    issues.push({
      field: 'perpendicularFret',
      code: 'perpendicularFretRange',
      values: { min: 0, max: p.fretCount },
    });
  }
}

/**
 * The fan angle (iteration 22): the steepest line is the nut or the last fret (the slopes change
 * monotonically along the board). Returns true if the board is too steep to build the rest on.
 */
function validFan(p: FretboardParams, issues: ValidationIssue[]): boolean {
  const max = LIMITS.maxFanAngle;
  const angle = Math.max(fanAngle(fretLine(p, 0)), fanAngle(fretLine(p, p.fretCount)));
  if (!(angle <= max)) {
    issues.push({
      field: 'scaleBass',
      code: 'fanTooSteep',
      values: { angle: Math.round(angle * 10) / 10, max },
    });
    return true;
  }
  // The ends must not cross the board (only with absurd tapers): both ends must keep their order.
  const s = startLine(p);
  const e = endLine(p);
  if (!(e.y > s.y)) {
    issues.push({ field: 'scaleBass', code: 'fanTooSteep', values: { angle, max } });
    return true;
  }
  return false;
}

/**
 * Zero fret and nut slot sizes (iteration 16). Returns true if a problem leaves the board's head end
 * undefined, so the checks that need the whole board are skipped.
 */
function validNut(p: FretboardParams, issues: ValidationIssue[]): boolean {
  const before = issues.length;
  if (hasZeroFret(p)) {
    if (p.zeroFretSlotDepth !== null) {
      if (!(p.zeroFretSlotDepth > 0)) {
        issues.push({ field: 'zeroFretSlotDepth', code: 'mustBePositive' });
      } else if (p.zeroFretSlotDepth >= p.thickness) {
        issues.push({
          field: 'zeroFretSlotDepth',
          code: 'slotDepthTooDeep',
          values: { max: p.thickness },
        });
      }
    }
  }
  if (p.nutSlot) {
    // The nut slot is cut with a flat end mill (CAM operation F7): it must fit in.
    const tool = nutSlotToolDiameter();
    if (!(p.nutSlotWidth > 0)) issues.push({ field: 'nutSlotWidth', code: 'mustBePositive' });
    else if (p.nutSlotWidth < tool) {
      issues.push({ field: 'nutSlotWidth', code: 'nutSlotTooNarrow', values: { min: tool } });
    }
    if (!(p.nutSlotDepth > 0)) issues.push({ field: 'nutSlotDepth', code: 'mustBePositive' });
    if (!(p.nutSlotExtension >= 0)) {
      issues.push({ field: 'nutSlotExtension', code: 'mustNotBeNegative' });
    }
  }
  if (hasZeroFret(p)) {
    // Enough wood between the zero fret and the nut (limits.json), and the slot must not reach it.
    const min = LIMITS.minZeroFretNutDistance;
    if (!(p.zeroFretNutDistance >= min && p.zeroFretNutDistance > p.fretSlotWidth / 2)) {
      issues.push({ field: 'zeroFretNutDistance', code: 'zeroFretTooClose', values: { min } });
    }
  }
  return issues.length > before;
}

/** String count and gauges (iteration 15); returns true if the strings can be laid out. */
function validStrings(p: FretboardParams, issues: ValidationIssue[]): boolean {
  if (
    !Number.isInteger(p.stringCount) ||
    p.stringCount < MIN_STRINGS ||
    p.stringCount > MAX_STRINGS
  ) {
    issues.push({
      field: 'stringCount',
      code: 'stringCountRange',
      values: { min: MIN_STRINGS, max: MAX_STRINGS },
    });
    return false;
  }
  if (p.stringGauges.length !== p.stringCount) {
    issues.push({ field: 'stringGauges', code: 'gaugeCountMismatch' });
    return false;
  }
  if (!p.stringGauges.every((g) => g > 0)) {
    issues.push({ field: 'stringGauges', code: 'mustBePositive' });
    return false;
  }
  return true;
}
