import { MAX_FRETS, type FretboardParams, type ValidationIssue } from './params';
import { boardLength, halfWidthAt } from './geometry/outline';
import { fretDistance } from './geometry/scale';
import { radiusAt } from './geometry/surface';

const POSITIVE_FIELDS = [
  'scaleLength',
  'widthAtNut',
  'widthAt12',
  'thickness',
  'fretSlotWidth',
  'fretSlotDepth',
] as const;

const NON_NEGATIVE_FIELDS = ['edgeToBassString', 'edgeToTrebleString', 'extraLength'] as const;

/**
 * Semantic validation incl. cross-field rules. Returns an empty list for a valid parameter set.
 * Geometry functions may assume validated input.
 */
export function validateParams(p: FretboardParams): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const field of POSITIVE_FIELDS) {
    if (!(p[field] > 0)) issues.push({ field, code: 'mustBePositive' });
  }
  for (const field of NON_NEGATIVE_FIELDS) {
    if (!(p[field] >= 0)) issues.push({ field, code: 'mustNotBeNegative' });
  }
  if (!Number.isInteger(p.fretCount) || p.fretCount < 1 || p.fretCount > MAX_FRETS) {
    issues.push({ field: 'fretCount', code: 'fretCountRange', values: { min: 1, max: MAX_FRETS } });
  }
  // Everything below needs a sane basic shape.
  if (issues.length > 0) return issues;

  const yEnd = boardLength(p);
  const minHalfWidth = Math.min(halfWidthAt(p, 0), halfWidthAt(p, yEnd));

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
  }

  // Radius: both flat or both radiused, and larger than the half width everywhere.
  if ((p.radiusAtNut === null) !== (p.radiusAt12 === null)) {
    issues.push({
      field: p.radiusAtNut === null ? 'radiusAtNut' : 'radiusAt12',
      code: 'radiusMixedFlat',
    });
  } else if (p.radiusAtNut !== null && p.radiusAt12 !== null) {
    // R(y) and hw(y) are both linear, so R − hw is minimal at one of the ends.
    for (const y of [0, yEnd]) {
      const r = radiusAt(p, y)!;
      const hw = halfWidthAt(p, y);
      if (!(r > hw)) {
        issues.push({
          field: y === 0 ? 'radiusAtNut' : 'radiusAt12',
          code: 'radiusTooSmall',
          values: { min: hw },
        });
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
    const smallestGap =
      n >= 2
        ? fretDistance(p.scaleLength, n) - fretDistance(p.scaleLength, n - 1)
        : 2 * fretDistance(p.scaleLength, 1);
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
