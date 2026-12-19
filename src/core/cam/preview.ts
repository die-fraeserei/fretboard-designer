import { CAM_CONFIG, type CamConfig, type Fixture } from '../../config/cam';
import { CAM_STRATEGY, type CamStrategy } from '../../config/camStrategy';
import type { FretboardGeometry } from '../fretboard';
import type { FretboardParams } from '../params';
import type { Point2 } from '../geometry/types';
import {
  buildBacksideProgram,
  buildFrontsideProgram,
  frontStockOutline,
  frontStockTop,
  stockRect,
} from './job';
import { postMasso } from './post/masso';
import { simulateGcode } from './sim/gcode';
import type { CamIssue } from './toolpath';

/**
 * Toolpath preview data for one setup (iteration 7, docs/design.md §8.9). The preview is built
 * from the **posted G-code** (in mm), interpreted by the simulator, so it shows exactly what the
 * machine receives. Segments to or from machine home (G28) are not drawable and are skipped.
 */
export type CamSide = 'back' | 'front';

export type Vec3 = [number, number, number];

export interface PreviewSegment {
  from: Vec3;
  to: Vec3;
  rapid: boolean;
  /** mm/min; 0 for rapids. */
  feed: number;
  /** 1-based G-code line number. */
  line: number;
  /** Operation id, e.g. `B1`. */
  op: string;
  /** Machining time in seconds (iteration 17): cuts at their feed, rapids at the rapid rate. */
  seconds: number;
  /** Time in seconds from the program start to the end of this segment. */
  end: number;
}

export interface OperationStats {
  id: string;
  name: string;
  toolNumber: number;
  toolDiameter: number;
  toolType: string;
  spindleRpm: number;
  /** First G-code line of the operation (its section comment). */
  line: number;
  cutLength: number;
  rapidLength: number;
  /** Estimated time in minutes: the sum of its segments' `seconds` / 60. */
  minutes: number;
  zMin: number;
  zMax: number;
}

export interface CamPreview {
  side: CamSide;
  gcode: string;
  lines: string[];
  segments: PreviewSegment[];
  operations: OperationStats[];
  toolChanges: number;
  minutes: number;
  /** Z of the front stock top (after the backside); used to place the board. */
  stockTop: number;
  /** Material at the start of the setup: outline in machine XY, from Z 0 to `stockHeight`. */
  stockOutline: Point2[];
  stockHeight: number;
  /** The fixture the program was generated for. */
  fixture: Fixture;
}

export type CamPreviewResult =
  { ok: true; preview: CamPreview } | { ok: false; issues: CamIssue[] };

export interface CamPreviewOptions {
  strategy?: CamStrategy;
  config?: CamConfig;
}

const toVec = (p: { x: number; y: number; z: number }): Vec3 => [p.x, p.y, p.z];
const finite = (v: Vec3) => v.every(Number.isFinite);
const length3 = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

function stockOf(
  geometry: FretboardGeometry,
  side: CamSide,
  strategy: CamStrategy,
  config: CamConfig,
): { stockOutline: Point2[]; stockHeight: number } {
  if (side === 'front') {
    return {
      stockOutline: frontStockOutline(geometry, strategy, config),
      stockHeight: frontStockTop(geometry, config),
    };
  }
  const r = stockRect(geometry, config);
  return {
    stockOutline: [
      { x: r.xMin, y: r.yMin },
      { x: r.xMax, y: r.yMin },
      { x: r.xMax, y: r.yMax },
      { x: r.xMin, y: r.yMax },
    ],
    stockHeight: config.stock.blankThickness,
  };
}

export function buildCamPreview(
  params: FretboardParams,
  geometry: FretboardGeometry,
  side: CamSide,
  { strategy = CAM_STRATEGY, config = CAM_CONFIG }: CamPreviewOptions = {},
): CamPreviewResult {
  const build = side === 'back' ? buildBacksideProgram : buildFrontsideProgram;
  const result = build(params, geometry, { strategy, config });
  if (!result.ok) return result;
  const { program } = result;
  const gcode = postMasso(program, 'mm');
  const lines = gcode.split('\n');
  if (lines.at(-1) === '') lines.pop();

  // Each section starts with the comment `(<id> <name>)` written by the post.
  const starts = program.sections.map((s) => {
    const index = lines.indexOf(`(${s.id} ${s.name})`);
    if (index < 0) throw new Error(`section comment for ${s.id} not found`);
    return { section: s, line: index + 1 };
  });
  const opAt = (line: number) => {
    let current = starts[0]!;
    for (const s of starts) if (s.line <= line) current = s;
    return current.section.id;
  };

  const sim = simulateGcode(gcode);
  if (sim.errors.length > 0) throw new Error(`generated G-code is invalid: ${sim.errors[0]}`);
  const rapidRate = config.machine.rapidFeedrate;
  let elapsed = 0;
  const segments: PreviewSegment[] = sim.segments
    .map((s) => ({
      from: toVec(s.from),
      to: toVec(s.to),
      rapid: s.rapid,
      feed: s.feed,
      line: s.line,
    }))
    .filter((s) => finite(s.from) && finite(s.to))
    .map((s) => {
      const rate = s.rapid ? rapidRate : s.feed;
      const seconds = rate > 0 ? (length3(s.from, s.to) / rate) * 60 : 0;
      elapsed += seconds;
      return { ...s, op: opAt(s.line), seconds, end: elapsed };
    });

  const operations: OperationStats[] = starts.map(({ section: s, line }) => {
    const own = segments.filter((seg) => seg.op === s.id);
    const zs = own.flatMap((seg) => [seg.from[2], seg.to[2]]);
    let cutLength = 0;
    let rapidLength = 0;
    let seconds = 0;
    for (const seg of own) {
      const len = length3(seg.from, seg.to);
      if (seg.rapid) rapidLength += len;
      else cutLength += len;
      seconds += seg.seconds;
    }
    return {
      id: s.id,
      name: s.name,
      toolNumber: s.tool.number,
      toolDiameter: s.tool.diameter,
      toolType: s.tool.type,
      spindleRpm: s.spindleRpm,
      line,
      cutLength,
      rapidLength,
      minutes: seconds / 60,
      zMin: Math.min(...zs),
      zMax: Math.max(...zs),
    };
  });

  return {
    ok: true,
    preview: {
      side,
      gcode,
      lines,
      segments,
      operations,
      toolChanges: lines.filter((l) => / M6$/.test(l)).length,
      minutes: operations.reduce((sum, o) => sum + o.minutes, 0),
      stockTop: frontStockTop(geometry, config),
      ...stockOf(geometry, side, strategy, config),
      fixture: config.fixture,
    },
  };
}

/** Number of segments up to and including G-code line `line` (for clicking a listing line). */
export function segmentsUpToLine(segments: PreviewSegment[], line: number): number {
  let n = 0;
  while (n < segments.length && segments[n]!.line <= line) n++;
  return n;
}

/** Program time in seconds after the first `count` segments. */
export function timeAfterSegments(segments: PreviewSegment[], count: number): number {
  return count > 0 ? (segments[Math.min(count, segments.length) - 1]?.end ?? 0) : 0;
}

export interface PlaybackState {
  /** Number of segments completed at this time (drawn in full). */
  done: number;
  /** The segment the tool is on: the one in progress, else the last completed; -1 at the start. */
  active: number;
  /** Tool position: interpolated along the segment in progress. */
  position: Vec3 | null;
}

/** Where the tool is `seconds` into the program (time-based playback, iteration 17). */
export function playbackAt(segments: PreviewSegment[], seconds: number): PlaybackState {
  // First segment that ends after `seconds`: all before it are completed.
  let lo = 0;
  let hi = segments.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid]!.end <= seconds) lo = mid + 1;
    else hi = mid;
  }
  const done = lo;
  const next = segments[done];
  if (next && seconds > next.end - next.seconds) {
    const f = (seconds - (next.end - next.seconds)) / next.seconds;
    const position = next.from.map((v, i) => v + (next.to[i]! - v) * f) as Vec3;
    return { done, active: done, position };
  }
  const last = segments[done - 1];
  return { done, active: done - 1, position: last ? last.to : null };
}

/** Formats minutes as `m:ss`, or `h:mm:ss` from one hour. */
export function formatDuration(minutes: number): string {
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * The segments of the selected operations only, with the program time recounted (iteration 20):
 * the simulation skips the operations that are switched off in the browser.
 */
export function segmentsOfOperations(
  segments: PreviewSegment[],
  ops: readonly string[],
): PreviewSegment[] {
  const keep = new Set(ops);
  let end = 0;
  return segments
    .filter((s) => keep.has(s.op))
    .map((s) => {
      end += s.seconds;
      return { ...s, end };
    });
}
