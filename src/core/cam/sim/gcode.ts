/**
 * Minimal G-code interpreter for tests and toolpath previews. It understands the subset the MASSO
 * and Hammer posts emit: modal G0/G1, G90/G91, G20/G21, G28 (with G91: move the given axes to
 * machine home), G43 (tool length compensation, no effect here), T/M6, S/M3/M5, F, parenthesised
 * comments, `%` lines and `N` sequence numbers (iteration 21). Positions are reported in mm in the
 * work coordinate system; machine home and the unknown start position are +Infinity.
 */
export interface SimPoint {
  x: number;
  y: number;
  z: number;
}

export interface SimSegment {
  from: SimPoint;
  to: SimPoint;
  rapid: boolean;
  /** mm/min; 0 for rapids. */
  feed: number;
  tool: number | null;
  spindleOn: boolean;
  rpm: number;
  line: number;
}

export interface SimResult {
  segments: SimSegment[];
  /** Codes such as `G1` or `M6`, in order of appearance (unique). */
  codes: string[];
  errors: string[];
  ended: boolean;
}

const HOME = Number.POSITIVE_INFINITY;

export function simulateGcode(text: string): SimResult {
  const segments: SimSegment[] = [];
  const codes = new Set<string>();
  const errors: string[] = [];
  let pos: SimPoint = { x: HOME, y: HOME, z: HOME };
  let motion: 'G0' | 'G1' | null = null;
  let absolute = true;
  let scale = 1;
  let feed = 0;
  let tool: number | null = null;
  let pendingTool: number | null = null;
  let spindleOn = false;
  let rpm = 0;
  let ended = false;

  text.split('\n').forEach((raw, index) => {
    const line = index + 1;
    const code = raw
      .replace(/\([^)]*\)/g, '')
      .trim()
      .toUpperCase()
      .replace(/^N\d+\s*/, '');
    if (!code || code === '%') return;
    if (ended) errors.push(`line ${line}: code after M30`);
    const words = code.split(/\s+/).map((w) => {
      const m = /^([A-Z])(-?\d*\.?\d*)$/.exec(w);
      if (!m || m[2] === '' || m[2] === '-' || m[2] === '.') {
        errors.push(`line ${line}: malformed word ${w}`);
        return { letter: '?', value: NaN };
      }
      return { letter: m[1]!, value: Number(m[2]) };
    });
    const target: Partial<SimPoint> = {};
    let home = false;
    let hasMotionWord = false;
    for (const { letter, value } of words) {
      if (letter === 'G' || letter === 'M') codes.add(`${letter}${value}`);
      if (letter === 'G') {
        if (value === 0 || value === 1) {
          motion = value === 0 ? 'G0' : 'G1';
          hasMotionWord = true;
        } else if (value === 90) absolute = true;
        else if (value === 91) absolute = false;
        else if (value === 21) scale = 1;
        else if (value === 20) scale = 25.4;
        else if (value === 28) home = true;
      } else if (letter === 'M') {
        if (value === 3) spindleOn = true;
        else if (value === 5) spindleOn = false;
        else if (value === 6) tool = pendingTool;
        else if (value === 30) {
          ended = true;
          spindleOn = false;
        }
      } else if (letter === 'T') pendingTool = value;
      else if (letter === 'S') rpm = value;
      else if (letter === 'F') feed = value * scale;
      else if (letter === 'X' || letter === 'Y' || letter === 'Z') {
        target[letter.toLowerCase() as keyof SimPoint] = value * scale;
      }
    }
    const axes = Object.keys(target) as (keyof SimPoint)[];
    if (home) {
      if (absolute) errors.push(`line ${line}: G28 without G91`);
      const to = { ...pos };
      for (const a of axes) to[a] = HOME;
      segments.push({ from: pos, to, rapid: true, feed: 0, tool, spindleOn, rpm, line });
      pos = to;
      return;
    }
    if (axes.length === 0) {
      if (hasMotionWord && words.length === 1) errors.push(`line ${line}: motion without axes`);
      return;
    }
    if (!absolute) {
      errors.push(`line ${line}: incremental motion is not used by this post`);
      return;
    }
    if (motion === null) {
      errors.push(`line ${line}: motion without G0/G1`);
      return;
    }
    const to = { ...pos, ...target };
    const rapid = motion === 'G0';
    if (!rapid && feed <= 0) errors.push(`line ${line}: G1 without feed`);
    segments.push({ from: pos, to, rapid, feed: rapid ? 0 : feed, tool, spindleOn, rpm, line });
    pos = to;
  });
  if (!ended) errors.push('program does not end with M30');
  return { segments, codes: [...codes], errors, ended };
}
