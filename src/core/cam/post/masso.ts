import type { LengthUnit } from '../../units';
import type { CamProgram } from '../toolpath';

/**
 * MASSO post-processor: CAM IR → G-code. Mirrors the structure of the Fusion `masso.cps` post
 * the author uses (program/tool comments, G90 G94 G17, G21/G20, G28 safe retracts, T M6,
 * S M3, G54, modal G0/G1 with unchanged words suppressed, M30). Only the codes in
 * `ALLOWED_CODES` are emitted.
 */
export const ALLOWED_CODES = [
  'G0',
  'G1',
  'G17',
  'G20',
  'G21',
  'G28',
  'G54',
  'G55',
  'G56',
  'G57',
  'G58',
  'G59',
  'G90',
  'G91',
  'G94',
  'M3',
  'M5',
  'M6',
  'M30',
] as const;

const MM_PER_INCH = 25.4;

/** Fusion style: fixed decimals, trailing zeros removed, integers keep the point (`75.`). */
export function formatNumber(value: number, decimals: number): string {
  const s = value.toFixed(Math.max(decimals, 1)).replace(/0+$/, '');
  return s === '-0.' ? '0.' : s;
}

export function postMasso(program: CamProgram, unit: LengthUnit = 'mm'): string {
  const scale = unit === 'mm' ? 1 : 1 / MM_PER_INCH;
  const decimals = unit === 'mm' ? 3 : 4;
  const xyz = (v: number) => formatNumber(v * scale, decimals);
  const feed = (v: number) => formatNumber(v * scale, unit === 'mm' ? 0 : 1);
  const lines: string[] = [];
  const comment = (text: string) => lines.push(`(${text.replace(/[()]/g, '')})`);

  comment(String(program.programNumber));
  comment(program.comment);
  program.notes.forEach(comment);
  const tools = new Map<number, { tool: CamProgram['sections'][number]['tool']; zMin: number }>();
  for (const s of program.sections) {
    const known = tools.get(s.tool.number);
    tools.set(s.tool.number, { tool: s.tool, zMin: Math.min(known?.zMin ?? Infinity, s.zMin) });
  }
  for (const { tool: t, zMin } of tools.values()) {
    comment(`T${t.number} D=${xyz(t.diameter)} CR=0 - ZMIN=${xyz(zMin)} - ${t.type}`);
  }
  lines.push('G90 G94 G17');
  lines.push(unit === 'mm' ? 'G21' : 'G20');

  const state: { g?: string; x?: string; y?: string; z?: string; f?: string } = {};
  const retractZ = () => {
    lines.push('G28 G91 Z0.');
    lines.push('G90');
    state.g = undefined;
    state.z = undefined;
  };

  program.sections.forEach((section, i) => {
    const previous = program.sections[i - 1];
    lines.push('');
    comment(`${section.id} ${section.name}`);
    // Like the Fusion post: tool change (with safe retract) only when the tool changes.
    if (!previous || previous.tool.number !== section.tool.number) {
      if (previous) lines.push('M5');
      retractZ();
      lines.push(`T${section.tool.number} M6`);
      lines.push(`S${section.spindleRpm} M3`);
      lines.push(program.workOffset);
    } else if (previous.spindleRpm !== section.spindleRpm) {
      lines.push(`S${section.spindleRpm} M3`);
    }
    for (const m of section.moves) {
      if (m.type === 'comment') {
        comment(m.text);
        continue;
      }
      const g = m.type === 'rapid' ? 'G0' : 'G1';
      const words: string[] = [];
      if (state.g !== g) words.push(g);
      for (const axis of ['x', 'y', 'z'] as const) {
        const v = m[axis];
        if (v === undefined) continue;
        const s = xyz(v);
        if (state[axis] !== s) words.push(`${axis.toUpperCase()}${s}`);
        state[axis] = s;
      }
      if (m.type === 'feed') {
        const f = feed(m.feed);
        if (state.f !== f) words.push(`F${f}`);
        state.f = f;
      }
      if (words.length === 0 || (words.length === 1 && words[0] === g)) continue;
      state.g = g;
      lines.push(words.join(' '));
    }
  });

  lines.push('');
  lines.push('M5');
  retractZ();
  lines.push('G28 G91 X0. Y0.');
  lines.push('G90');
  lines.push('M30');
  return lines.join('\n') + '\n';
}
