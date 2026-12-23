import type { LengthUnit } from '../../units';
import type { CamProgram, Move, ToolpathSection } from '../toolpath';

/**
 * Felder Hammer HNC post-processor (iteration 21): CAM IR → G-code for the Eding CNC control of the
 * Hammer HNC. Mirrors the output of the Fusion post "Felder Hammer HNC" (`felder hammer hnc.cps`,
 * rev 44253, which includes Fusion's generic "eding mill" post) with its default properties, as in
 * the reference files in `samples/hammer/` (docs/design.md §8.13):
 *
 * - one file per tool; `%` at the start and end; sequence numbers `N10`, `N15`, … on every block;
 * - safe retracts "Clearance Height": no `G28`/`G53`, the program's own moves to the clearance
 *   height keep the tool clear, so every section must start with a Z-only rapid;
 * - tool length compensation `G43` (without `H`) on the first Z move after the tool call;
 * - Fusion number format: trailing zeros and the decimal point trimmed (`75`, `0.5`).
 */
export const HAMMER_ALLOWED_CODES = [
  'G0',
  'G1',
  'G17',
  'G20',
  'G21',
  'G43',
  'G54',
  'G55',
  'G56',
  'G57',
  'G58',
  'G59',
  'G90',
  'G94',
  'M3',
  'M5',
  'M6',
  'M30',
] as const;

const MM_PER_INCH = 25.4;
/** Comment text that fits the post's 80-character comment lines, without the parentheses. */
export const HAMMER_COMMENT_WIDTH = 78;
const SEQUENCE_START = 10;
const SEQUENCE_STEP = 5;

/** The warning the Fusion post writes for its "Clearance Height" safe retracts. */
const CLEARANCE_WARNING = [
  "-Attention- Property 'Safe Retracts' is set to 'Clearance Height'.",
  'Ensure the clearance height will clear the part and or fixtures.',
  'Raise the Z-axis to a safe height before starting the program.',
];

/** Fusion `createFormat({decimals})`: rounded, trailing zeros and point trimmed, no `-0`. */
export function formatHammerNumber(value: number, decimals: number): string {
  const s = value.toFixed(decimals);
  const trimmed = s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
  return trimmed === '-0' ? '0' : trimmed;
}

const TRANSLITERATION: Record<string, string> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
  Ä: 'Ae',
  Ö: 'Oe',
  Ü: 'Ue',
  ß: 'ss',
  Ø: 'D',
  ø: 'D',
  '×': 'x',
  '°': ' deg',
  '–': '-',
  '—': '-',
  '(': '- ',
  ')': '',
  ';': ',',
  '/': '-',
  '+': 'plus ',
};

/**
 * Comment text the post accepts: letters, digits and ` . , = _ - :` only (the post drops every
 * other character). Umlauts, `Ø` and brackets are written out first, so notes stay readable.
 */
export function sanitizeHammerComment(text: string): string {
  return [...text]
    .map((c) => TRANSLITERATION[c] ?? c)
    .join('')
    .replace(/[^a-zA-Z0-9 .,=_\-:]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits a sanitized comment into lines of at most `width` characters, at spaces where possible. */
export function wrapComment(text: string, width = HAMMER_COMMENT_WIDTH): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    for (let w = word; w.length > 0;) {
      const candidate = line ? `${line} ${w}` : w;
      if (candidate.length <= width) {
        line = candidate;
        w = '';
      } else if (line) {
        lines.push(line);
        line = '';
      } else {
        lines.push(w.slice(0, width));
        w = w.slice(width);
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Consecutive sections with the same tool: one Hammer file each. */
export function splitByTool(program: CamProgram): CamProgram[] {
  const groups: ToolpathSection[][] = [];
  for (const s of program.sections) {
    const last = groups.at(-1);
    if (last && last[0]!.tool.number === s.tool.number) last.push(s);
    else groups.push([s]);
  }
  return groups.map((sections) => ({ ...program, sections }));
}

function isZOnlyRapid(m: Move): boolean {
  return m.type === 'rapid' && m.z !== undefined && m.x === undefined && m.y === undefined;
}

/**
 * Writes one Hammer program. All sections must use the same tool (see `splitByTool`); `name` is the
 * program name in the first comment, by convention the file name without its extension.
 */
export function postHammer(program: CamProgram, name: string, unit: LengthUnit = 'mm'): string {
  const tool = program.sections[0]?.tool;
  if (!tool) throw new Error('Hammer post: the program has no sections');
  for (const s of program.sections) {
    if (s.tool.number !== tool.number) {
      throw new Error(`Hammer post: one tool per file, but ${s.id} uses T${s.tool.number}`);
    }
    // Without G28 retracts, an XY move before the first retract could hit the part or fixture.
    const first = s.moves.find((m) => m.type !== 'comment');
    if (!first || !isZOnlyRapid(first)) {
      throw new Error(
        `Hammer post: section ${s.id} must start with a Z-only rapid to a safe height`,
      );
    }
  }

  const scale = unit === 'mm' ? 1 : 1 / MM_PER_INCH;
  const decimals = unit === 'mm' ? 3 : 4;
  const xyz = (v: number) => formatHammerNumber(v * scale, decimals);
  const feed = (v: number) => formatHammerNumber(v * scale, unit === 'mm' ? 1 : 2);
  const lines: string[] = [];
  const comment = (text: string) => {
    for (const line of wrapComment(sanitizeHammerComment(text))) lines.push(`(${line})`);
  };
  let sequence = SEQUENCE_START;
  const block = (words: string) => {
    lines.push(`N${sequence} ${words}`);
    sequence += SEQUENCE_STEP;
  };

  lines.push('%');
  comment(name);
  comment(program.comment);
  const zMin = Math.min(...program.sections.map((s) => s.zMin));
  comment(
    `T${tool.number} D=${xyz(tool.diameter)} CR=${xyz(tool.type === 'ball end mill' ? tool.diameter / 2 : 0)}` +
      ` - ZMIN=${xyz(zMin)} - ${tool.type}`,
  );
  block('G90 G94');
  block('G17');
  block(unit === 'mm' ? 'G21' : 'G20');
  CLEARANCE_WARNING.forEach(comment);
  program.notes.forEach(comment);

  const state: { g?: string; x?: string; y?: string; z?: string; f?: string } = {};
  let lengthCompensation = false;
  let rpm: number | undefined;

  for (const section of program.sections) {
    lines.push('');
    comment(`${section.id} ${section.name}`);
    if (rpm === undefined) {
      block(`T${tool.number} M6`);
      block(`S${section.spindleRpm} M3`);
      block('G17 G90 G94');
      block(program.workOffset);
    } else if (rpm !== section.spindleRpm) {
      block(`S${section.spindleRpm} M3`);
    }
    rpm = section.spindleRpm;

    for (const m of section.moves) {
      if (m.type === 'comment') {
        comment(m.text);
        continue;
      }
      const g = m.type === 'rapid' ? 'G0' : 'G1';
      const words: string[] = [];
      if (state.g !== g) words.push(g);
      // Tool length compensation with the first Z move after the tool call (Fusion: `G43 Z…`).
      if (!lengthCompensation && m.z !== undefined) {
        words.push('G43');
        lengthCompensation = true;
      }
      let moved = false;
      for (const axis of ['x', 'y', 'z'] as const) {
        const v = m[axis];
        if (v === undefined) continue;
        const s = xyz(v);
        if (state[axis] !== s || words.includes('G43')) {
          words.push(`${axis.toUpperCase()}${s}`);
          moved = true;
        }
        state[axis] = s;
      }
      if (!moved) continue;
      if (m.type === 'feed') {
        const f = feed(m.feed);
        if (state.f !== f) words.push(`F${f}`);
        state.f = f;
      }
      state.g = g;
      block(words.join(' '));
    }
  }

  block('M5');
  block('M30');
  lines.push('%');
  return lines.join('\n') + '\n';
}

export interface HammerFile {
  name: string;
  text: string;
}

const SIDE_NUMBER = { back: 1, front: 2, jig: 3, side: 4 } as const;
const SIDE_NAME = {
  back: 'backside',
  front: 'frontside',
  jig: 'drilling-jig',
  side: 'side-dots',
} as const;

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * One file per tool, named like the reference files: `{side}-{k}-fretboard-{side name}-{Ø}mm-{tool
 * type}.cnc`, e.g. `1-1-fretboard-backside-25mm-face-mill.cnc` (side 1 = backside, 2 = frontside,
 * 3 = the drilling jig of iteration 23, 4 = the side dots of iteration 24).
 */
export function hammerFiles(
  program: CamProgram,
  side: keyof typeof SIDE_NUMBER,
  unit: LengthUnit = 'mm',
): HammerFile[] {
  return splitByTool(program).map((part, i) => {
    const tool = part.sections[0]!.tool;
    const diameter = slug(formatHammerNumber(tool.diameter, 3));
    const base = `${SIDE_NUMBER[side]}-${i + 1}-fretboard-${SIDE_NAME[side]}-${diameter}mm-${slug(tool.type)}`;
    return { name: `${base}.cnc`, text: postHammer(part, base, unit) };
  });
}
