import { indexPinsOnBoard, type CamConfig, type Fixture } from '../config/cam';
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
 * - `grid` (iteration 23): 2–8 holes of the fixture's pin grid, picked in the Fixture tab; with the
 *   grid's own pin diameter and tool.
 */
export const PIN_MODES = ['none', 'default', 'pairs', 'free', 'grid'] as const;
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
export const MIN_GRID_PINS = 2;
export const MAX_GRID_PINS = 8;

/** A point of the fixture's pin grid: column (along X) and row (along Y) from the fixture centre. */
export interface GridPoint {
  col: number;
  row: number;
}
export const PIN_PAIR_COUNT = 2;

/** The pin settings of a job. */
export interface PinSettings {
  pinMode: PinMode;
  /** Depth of the pin holes in the glue face. */
  pinDepth: number;
  pinPairs: PinPair[];
  pinPositions: PinPosition[];
  /** The picked grid points of the Grid mode (iteration 23). */
  pinGrid: GridPoint[];
}

/** The pins of a job, resolved on a board. */
export interface BoardPins {
  mode: PinMode;
  diameter: number;
  depth: number;
  positions: PinPosition[];
  /** The tool for the holes, if not the one of the drilling operation (Grid mode, iteration 23). */
  tool?: { number: number; diameter: number };
}

/** Rounds to 1 µm, so grid positions like 17.255 stay exact. */
const um = (v: number) => Math.round(v * 1000) / 1000;

/** The column and row ranges of a fixture's pin grid: every hole lies fully on the plate. */
export function gridRange(fixture: Fixture): { cols: number; rows: number } {
  const { pitch, pinDiameter } = fixture.pinGrid;
  const r = pinDiameter / 2;
  return {
    cols: Math.floor((fixture.sizeX / 2 - r) / pitch + 1e-9),
    rows: Math.floor((fixture.sizeY / 2 - r) / pitch + 1e-9),
  };
}

/** True if the point is a hole of the fixture's grid. */
export function onGrid(fixture: Fixture, p: GridPoint): boolean {
  const { cols, rows } = gridRange(fixture);
  return (
    Number.isInteger(p.col) &&
    Number.isInteger(p.row) &&
    Math.abs(p.col) <= cols &&
    Math.abs(p.row) <= rows
  );
}

/** All holes of the fixture's grid, row by row. */
export function gridPoints(fixture: Fixture): GridPoint[] {
  const { cols, rows } = gridRange(fixture);
  const points: GridPoint[] = [];
  for (let row = -rows; row <= rows; row++) {
    for (let col = -cols; col <= cols; col++) points.push({ col, row });
  }
  return points;
}

/** A grid point in machine coordinates (X, Y on the fixture). */
export function gridToMachine(fixture: Fixture, p: GridPoint): Point2 {
  const { pitch } = fixture.pinGrid;
  return { x: um(fixture.sizeX / 2 + p.col * pitch), y: um(fixture.sizeY / 2 + p.row * pitch) };
}

/** A grid point in board coordinates (front side: x from the centerline, y from the nut). */
export function gridToBoard(fixture: Fixture, p: GridPoint): PinPosition {
  const m = gridToMachine(fixture, p);
  return { x: um(m.x - fixture.nut.x), y: um(fixture.nut.y - m.y) };
}

export const sameGridPoint = (a: GridPoint, b: GridPoint) => a.col === b.col && a.row === b.row;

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
 * The pin mode used on a board: fanned boards (iteration 22) offer the fixture's pins and the grid
 * (iteration 23), so fret pairs and free positions fall back to the fixture's pins.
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
    case 'grid': {
      const grid = config.fixture.pinGrid;
      return {
        ...base,
        diameter: grid.pinDiameter,
        positions: pins.pinGrid.map((p) => gridToBoard(config.fixture, p)),
        tool: { number: grid.toolNumber, diameter: grid.toolDiameter },
      };
    }
  }
}

/** Range of the pin hole depth on a board with edge thickness `thickness`. */
export function pinDepthRange(thickness: number): { min: number; max: number } {
  return { min: LIMITS.minPinDepth, max: thickness - LIMITS.minPinWoodAbove };
}

export type PinField = 'pinDepth' | 'pinGrid' | `pinPair${number}` | `pin${number}`;

export const PIN_VALIDATION_CODES = [
  'pinDepthRange',
  'pinFretRange',
  'pinFretsEqual',
  'mustNotBeNegative',
  'pinOutsideBoard',
  'pinsOverlap',
  'pinGridCount',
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

/** True if a hole of radius `r` leaves at least `minPinEdgeWall` of wood to the edges and ends. */
export function holeFitsBoard(
  p: FretboardParams,
  g: FretboardGeometry,
  pin: PinPosition,
  r: number,
): boolean {
  return edgeWall(p, g, pin, r) >= LIMITS.minPinEdgeWall - 1e-9;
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

  const { fixture } = config;
  const r = (mode === 'grid' ? fixture.pinGrid.pinDiameter : fixture.indexPins.diameter) / 2;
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
  } else if (mode === 'grid') {
    const n = job.pinGrid.length;
    if (n < MIN_GRID_PINS || n > MAX_GRID_PINS) {
      issues.push({
        field: 'pinGrid',
        code: 'pinGridCount',
        values: { min: MIN_GRID_PINS, max: MAX_GRID_PINS },
      });
    }
    job.pinGrid.forEach((p, i) =>
      pins.push({ field: `pin${i}`, pin: gridToBoard(config.fixture, p) }),
    );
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
