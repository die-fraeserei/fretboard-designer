import { indexPinsOnBoard, type CamConfig } from '../config/cam';
import { LIMITS } from '../config/limits';
import type { FretboardGeometry } from './fretboard';
import { halfWidthAt } from './geometry/outline';
import { slotHalfSpanY, slotY } from './geometry/slots';
import { surfaceZ } from './geometry/surface';
import type { Point2 } from './geometry/types';
import type { FretboardParams } from './params';
import type { MeshHole } from './mesh/fretboardMesh';

/**
 * Index pins (iteration 19, docs/design.md §8.12): how the board is registered on the fixture after
 * the flip. Part of the CAM job settings.
 *
 * - `none`: no pins; the backside program only faces the glue face (no pin holes, no contour).
 * - `default`: the pins of the fixture (`cam.json`).
 * - `pairs`: two pairs of pins, each midway between two frets, at ± a distance from the centerline.
 * - `free`: 1–8 pins at a distance from the nut (y) and from the centerline (x, + treble).
 */
export const PIN_MODES = ['none', 'default', 'pairs', 'free'] as const;
export type PinMode = (typeof PIN_MODES)[number];

export interface PinPair {
  fretA: number;
  fretB: number;
  /** Distance of both pins from the centerline. */
  distance: number;
}

/** A pin in board coordinates: y from the nut (scale origin), x from the centerline (+ treble). */
export type PinPosition = Point2;

export const MIN_PINS = 1;
export const MAX_PINS = 8;
export const PIN_PAIR_COUNT = 2;

/** The pin settings of a job. */
export interface PinSettings {
  pinMode: PinMode;
  /** Depth of the pin holes in the glue face. */
  pinDepth: number;
  pinPairs: PinPair[];
  pinPositions: PinPosition[];
}

/** The pins of a job, resolved on a board. */
export interface BoardPins {
  mode: PinMode;
  diameter: number;
  depth: number;
  positions: PinPosition[];
}

/** Y of a fret: fret 0 is the scale origin (the nut, or the zero fret). */
function fretY(geometry: Pick<FretboardGeometry, 'frets'>, n: number): number | null {
  if (n === 0) return 0;
  return geometry.frets.find((f) => f.number === n)?.y ?? null;
}

/** The y of a fret pair's pins: midway between the two frets; null for an unknown fret. */
export function pairY(geometry: Pick<FretboardGeometry, 'frets'>, pair: PinPair): number | null {
  const a = fretY(geometry, pair.fretA);
  const b = fretY(geometry, pair.fretB);
  return a === null || b === null ? null : (a + b) / 2;
}

/**
 * The pin mode used on a board: fanned boards (iteration 22) only offer the fixture's pins for now,
 * so fret pairs and free positions fall back to them.
 */
export function effectivePinMode(mode: PinMode, geometry: { fanned?: boolean }): PinMode {
  return geometry.fanned && (mode === 'pairs' || mode === 'free') ? 'default' : mode;
}

/** The pin positions of the job's mode on this board (pairs with unknown frets are left out). */
export function boardPins(
  geometry: Pick<FretboardGeometry, 'frets'> & { fanned?: boolean },
  config: CamConfig,
): BoardPins {
  const { pins } = config;
  const mode = effectivePinMode(pins.pinMode, geometry);
  const base = {
    mode,
    diameter: config.fixture.indexPins.diameter,
    depth: pins.pinDepth,
  };
  switch (mode) {
    case 'none':
      return { ...base, positions: [] };
    case 'default':
      return { ...base, positions: indexPinsOnBoard(config) };
    case 'pairs':
      return {
        ...base,
        positions: pins.pinPairs.flatMap((pair) => {
          const y = pairY(geometry, pair);
          return y === null
            ? []
            : [
                { x: pair.distance, y },
                { x: -pair.distance, y },
              ];
        }),
      };
    case 'free':
      return { ...base, positions: pins.pinPositions.map((p) => ({ x: p.x, y: p.y })) };
  }
}

/** Range of the pin hole depth on a board with edge thickness `thickness`. */
export function pinDepthRange(thickness: number): { min: number; max: number } {
  return { min: LIMITS.minPinDepth, max: thickness - LIMITS.minPinWoodAbove };
}

export type PinField = 'pinDepth' | `pinPair${number}` | `pin${number}`;

export const PIN_VALIDATION_CODES = [
  'pinDepthRange',
  'pinFretRange',
  'pinFretsEqual',
  'mustNotBeNegative',
  'pinOutsideBoard',
  'pinsOverlap',
] as const;
export type PinValidationCode = (typeof PIN_VALIDATION_CODES)[number];

export interface PinIssue {
  field: PinField;
  code: PinValidationCode;
  values?: Record<string, number>;
}

/** Wood between the hole of a pin and the board edges and ends; negative if it reaches outside. */
function edgeWall(p: FretboardParams, g: FretboardGeometry, pin: PinPosition, r: number): number {
  const hw = Math.min(halfWidthAt(p, pin.y - r), halfWidthAt(p, pin.y + r));
  return Math.min(hw - Math.abs(pin.x) - r, pin.y - r - g.start, g.end - pin.y - r);
}

/**
 * Checks the pin settings on a board. In the default mode the fixture's pins are not checked here
 * (the CAM program reports pins outside the board, §8.1).
 */
export function validatePins(
  job: PinSettings,
  params: FretboardParams,
  geometry: FretboardGeometry,
  config: CamConfig,
): PinIssue[] {
  const mode = effectivePinMode(job.pinMode, geometry);
  if (mode === 'none') return [];
  const issues: PinIssue[] = [];
  const { min, max } = pinDepthRange(params.thickness);
  if (!(job.pinDepth >= min && job.pinDepth <= max)) {
    issues.push({ field: 'pinDepth', code: 'pinDepthRange', values: { min, max } });
  }
  if (mode === 'default') return issues;

  const r = config.fixture.indexPins.diameter / 2;
  const wall = LIMITS.minPinEdgeWall;
  // Each pin with the field its problems are shown at.
  const pins: { field: PinField; pin: PinPosition }[] = [];
  if (mode === 'pairs') {
    job.pinPairs.forEach((pair, i) => {
      const field: PinField = `pinPair${i}`;
      const fretOk = (n: number) => Number.isInteger(n) && n >= 0 && n <= params.fretCount;
      if (!fretOk(pair.fretA) || !fretOk(pair.fretB)) {
        issues.push({ field, code: 'pinFretRange', values: { max: params.fretCount } });
      } else if (pair.fretA === pair.fretB) {
        issues.push({ field, code: 'pinFretsEqual' });
      } else if (!(pair.distance >= 0)) {
        issues.push({ field, code: 'mustNotBeNegative' });
      } else {
        const y = pairY(geometry, pair)!;
        pins.push(
          { field, pin: { x: pair.distance, y } },
          { field, pin: { x: -pair.distance, y } },
        );
      }
    });
  } else {
    job.pinPositions.forEach((pin, i) => pins.push({ field: `pin${i}`, pin }));
  }

  const reported = new Set<PinField>();
  const report = (issue: PinIssue) => {
    if (reported.has(issue.field)) return;
    reported.add(issue.field);
    issues.push(issue);
  };
  for (const { field, pin } of pins) {
    if (!(edgeWall(params, geometry, pin, r) >= wall - 1e-9)) {
      report({ field, code: 'pinOutsideBoard', values: { wall } });
    }
  }
  pins.forEach(({ field, pin }, i) => {
    for (const other of pins.slice(0, i)) {
      if (Math.hypot(pin.x - other.pin.x, pin.y - other.pin.y) < 2 * r + LIMITS.minPinGap - 1e-9) {
        report({ field, code: 'pinsOverlap', values: { gap: LIMITS.minPinGap } });
      }
    }
  });
  return issues;
}

/** A pin hole that leaves too little wood below a fret slot (a warning, iteration 19). */
export interface PinSlotWarning {
  /** Index of the pin in `boardPins(...).positions`. */
  pin: number;
  fret: number;
  /** Wood left between the hole and the slot bottom; negative if the slot cuts into the hole. */
  wood: number;
}

/**
 * Pins whose hole comes closer than `minPinSlotWood` to the bottom of a fret slot above it. The slot
 * cutter would then cut into the hole (and hit the pin) when the wood is gone.
 */
export function pinSlotWarnings(
  params: FretboardParams,
  geometry: FretboardGeometry,
  pins: BoardPins,
): PinSlotWarning[] {
  const r = pins.diameter / 2;
  const warnings: PinSlotWarning[] = [];
  pins.positions.forEach((pin, i) => {
    for (const s of geometry.slots) {
      // Slanted slots (iteration 22): compare with the slot where it passes the pin.
      if (Math.abs(slotY(s, pin.x) - pin.y) >= r + slotHalfSpanY(s)) continue;
      // The part of the slot above the hole, across the width.
      const x0 = Math.max(pin.x - r, s.xMin);
      const x1 = Math.min(pin.x + r, s.xMax);
      if (x0 >= x1) continue;
      const xs = [x0, x1, ...(x0 < 0 && x1 > 0 ? [0] : [])];
      const bottom = Math.min(...xs.map((x) => surfaceZ(params, x, slotY(s, x)))) - s.depth;
      const wood = bottom - pins.depth;
      if (wood < LIMITS.minPinSlotWood - 1e-9) warnings.push({ pin: i, fret: s.fret, wood });
    }
  });
  return warnings;
}

/** The pin holes as blind holes of the board mesh (3D view and STL, iteration 19). */
export function meshHoles(pins: BoardPins): MeshHole[] {
  return pins.positions.map((p) => ({
    x: p.x,
    y: p.y,
    radius: pins.diameter / 2,
    depth: pins.depth,
  }));
}
