import type { ReactNode } from 'react';
import { fretX, H, sectionTop, W, type SectionProps } from './geometry';

/**
 * Building blocks of the parameter help illustrations (§3.2): a 300 × 150 frame with shared
 * gradients and filters, wood boards in top view and cross section, dimension arrows and labels.
 * Only one help card is open at a time, so the fixed ids of the shared definitions are unique.
 */

/** Shared gradients, patterns and filters, referenced as `url(#hi-…)`. */
function Defs() {
  return (
    <defs>
      {/* Wood grain: turbulence stretched along the grain, multiplied onto the base colour. */}
      <filter id="hi-grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.35" numOctaves={3} seed={4} />
        <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 0.75" />
        <feComposite in2="SourceGraphic" operator="in" result="dark" />
        <feBlend in="SourceGraphic" in2="dark" mode="multiply" />
      </filter>
      <filter id="hi-endgrain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.45 0.02" numOctaves={2} seed={9} />
        <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.9 0.6" />
        <feComposite in2="SourceGraphic" operator="in" result="dark" />
        <feBlend in="SourceGraphic" in2="dark" mode="multiply" />
      </filter>
      <filter id="hi-shadow" x="-10%" y="-10%" width="120%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#000" floodOpacity="0.28" />
      </filter>
      <linearGradient id="hi-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fbfaf7" />
        <stop offset="1" stopColor="#f1ede6" />
      </linearGradient>
      <linearGradient id="hi-ebony" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#4a3628" />
        <stop offset="1" stopColor="#2b1e16" />
      </linearGradient>
      <linearGradient id="hi-cut" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#5a4232" />
        <stop offset="1" stopColor="#3b2a1f" />
      </linearGradient>
      <linearGradient id="hi-blank" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#7a5c46" />
        <stop offset="1" stopColor="#5a4232" />
      </linearGradient>
      <linearGradient id="hi-rosewood" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#6e3a24" />
        <stop offset="1" stopColor="#40200f" />
      </linearGradient>
      <linearGradient id="hi-maple" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f0dcb4" />
        <stop offset="1" stopColor="#d6b680" />
      </linearGradient>
      <linearGradient id="hi-fret" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#8d9196" />
        <stop offset="0.35" stopColor="#f4f6f8" />
        <stop offset="0.6" stopColor="#c3c7cc" />
        <stop offset="1" stopColor="#7b8086" />
      </linearGradient>
      <linearGradient id="hi-fretV" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f4f6f8" />
        <stop offset="0.5" stopColor="#c3c7cc" />
        <stop offset="1" stopColor="#7b8086" />
      </linearGradient>
      <linearGradient id="hi-alu" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#e3e6e9" />
        <stop offset="1" stopColor="#b9bec4" />
      </linearGradient>
      <linearGradient id="hi-bone" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#d9d0bc" />
        <stop offset="0.4" stopColor="#f6f1e4" />
        <stop offset="1" stopColor="#cfc5ae" />
      </linearGradient>
    </defs>
  );
}

export function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg className="help-ill" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <Defs />
      <rect width={W} height={H} fill="url(#hi-bg)" />
      {children}
    </svg>
  );
}

/** A dimension: a line with arrow heads at both ends; `hl` marks the explained dimension. */
export function Dim({
  x1,
  y1,
  x2,
  y2,
  hl = false,
  onWood = false,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  hl?: boolean;
  /** Drawn on the dark wood: light grey instead of grey. */
  onWood?: boolean;
}) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const s = 6;
  const head = (x: number, y: number, d: number) =>
    `M${x} ${y} l${s * Math.cos(a + d + 2.65)} ${s * Math.sin(a + d + 2.65)} ` +
    `M${x} ${y} l${s * Math.cos(a + d - 2.65)} ${s * Math.sin(a + d - 2.65)}`;
  return (
    <path
      className={hl ? 'hi-hl' : onWood ? 'hi-dim hi-on-wood' : 'hi-dim'}
      d={`M${x1} ${y1} L${x2} ${y2} ${head(x2, y2, 0)} ${head(x1, y1, Math.PI)}`}
    />
  );
}

/** An extension or leader line. */
export function Line({
  x1,
  y1,
  x2,
  y2,
  hl = false,
  dashed = false,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  hl?: boolean;
  dashed?: boolean;
}) {
  return (
    <line
      className={hl ? 'hi-hl' : dashed ? 'hi-center' : 'hi-dim'}
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
    />
  );
}

export function Txt({
  x,
  y,
  hl = false,
  onWood = false,
  anchor = 'start',
  rotate,
  children,
}: {
  x: number;
  y: number;
  hl?: boolean;
  /** Drawn on the dark wood: light text instead of grey. */
  onWood?: boolean;
  anchor?: 'start' | 'middle' | 'end';
  rotate?: number;
  children: ReactNode;
}) {
  return (
    <text
      className={hl ? 'hi-hl-text' : onWood ? 'hi-text hi-on-wood' : 'hi-text'}
      x={x}
      y={y}
      textAnchor={anchor}
      transform={rotate === undefined ? undefined : `rotate(${rotate} ${x} ${y})`}
    >
      {children}
    </text>
  );
}

interface TopBoardProps {
  x0?: number;
  x1?: number;
  cy?: number;
  hw0?: number;
  hw1?: number;
  /** Drawn scale length (px), for the fret positions. */
  L?: number;
  /** Highest fret to draw. */
  frets?: number;
  nut?: boolean;
  strings?: number;
  /** Where the strings end (default: just past the board). */
  stringsTo?: number;
  /** No fret wire; `lines` draws light fret lines instead. */
  fretless?: boolean;
  lines?: boolean;
  /** A fret drawn in the highlight colour. */
  hlFret?: number;
}

/** The board in top view: ebony with grain, nickel-silver frets, bone nut, steel and bronze strings. */
export function TopBoard({
  x0 = 56,
  x1 = 290,
  cy = 72,
  hw0 = 26,
  hw1 = 38,
  L = 600,
  frets = 24,
  nut = true,
  strings = 6,
  stringsTo,
  fretless = false,
  lines = false,
  hlFret,
}: TopBoardProps) {
  const hw = (x: number) => hw0 + ((hw1 - hw0) * (x - x0)) / (x1 - x0);
  const positions: { n: number; x: number }[] = [];
  for (let n = 1; n <= frets; n++) {
    const x = fretX(x0, L, n);
    if (x > x1 - 4) break;
    positions.push({ n, x });
  }
  const end = stringsTo ?? x1 + 10;
  const e0 = hw0 * 0.2;
  const e1 = hw1 * 0.17;
  return (
    <g>
      <g filter="url(#hi-shadow)">
        <polygon
          points={`${x0},${cy - hw0} ${x1},${cy - hw1} ${x1},${cy + hw1} ${x0},${cy + hw0}`}
          fill="url(#hi-ebony)"
          filter="url(#hi-grain)"
        />
      </g>
      {positions.map(({ n, x }) =>
        fretless ? (
          lines && (
            <line
              key={n}
              x1={x}
              x2={x}
              y1={cy - hw(x)}
              y2={cy + hw(x)}
              stroke={n === hlFret ? '#f0a020' : '#e6d3ad'}
              strokeWidth={n === hlFret ? 2 : 1.2}
            />
          )
        ) : (
          <rect
            key={n}
            x={x - 1.6}
            y={cy - hw(x) - 0.5}
            width={3.2}
            height={2 * hw(x) + 1}
            rx={1}
            fill={n === hlFret ? '#f0a020' : 'url(#hi-fret)'}
          />
        ),
      )}
      {nut && (
        <rect
          x={x0 - 7}
          y={cy - hw0 - 1}
          width={7}
          height={2 * hw0 + 2}
          rx={1.5}
          fill="url(#hi-bone)"
          stroke="#b9ae96"
          strokeWidth={0.5}
        />
      )}
      {Array.from({ length: strings }, (_, i) => {
        // Treble at the top (as in the top view), bass at the bottom.
        const t = (i + 0.5) / strings;
        const ya = cy - hw0 + e0 + t * (2 * hw0 - 2 * e0);
        const yEnd = cy - hw1 + e1 + t * (2 * hw1 - 2 * e1);
        const yb = ya + ((yEnd - ya) * (end - x0)) / (x1 - x0);
        const wound = i >= strings / 2;
        const width = 0.8 + (i / Math.max(1, strings - 1)) * 1.4;
        return (
          <g key={i}>
            <line
              x1={x0 - (nut ? 7 : 0)}
              y1={ya}
              x2={end}
              y2={yb}
              stroke={wound ? '#c9ab70' : '#d9dde0'}
              strokeWidth={width + 0.4}
            />
            <line
              x1={x0 - (nut ? 7 : 0)}
              y1={ya + width / 2}
              x2={end}
              y2={yb + width / 2}
              stroke="rgba(0,0,0,0.35)"
              strokeWidth={0.4}
            />
          </g>
        );
      })}
    </g>
  );
}

/** A cross section: the end-grain cut face, with a sliver of the top surface receding behind it. */
export function Section(props: SectionProps) {
  const { cx = 150, hw = 115, yb = 118 } = props;
  const top = sectionTop(props);
  const xs: number[] = [];
  for (let x = cx - hw; x < cx + hw; x += 4) xs.push(x);
  xs.push(cx + hw);
  const face =
    `M${cx - hw} ${yb} ` + xs.map((x) => `L${x} ${top(x)}`).join(' ') + ` L${cx + hw} ${yb} Z`;
  const back =
    xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x + 8} ${top(x) - 8}`).join(' ') +
    ' ' +
    [...xs]
      .reverse()
      .map((x) => `L${x} ${top(x)}`)
      .join(' ') +
    ' Z';
  return (
    <g>
      <g filter="url(#hi-shadow)">
        <path d={back} fill="url(#hi-ebony)" filter="url(#hi-grain)" />
        <path d={face} fill="url(#hi-cut)" filter="url(#hi-endgrain)" />
      </g>
      <path d={face} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={0.6} />
    </g>
  );
}

/** A dashed arc along a section top, offset upwards, marking its radius. */
export function RadiusArc(props: SectionProps) {
  const { cx = 150, hw = 115 } = props;
  const top = sectionTop(props);
  const xs: number[] = [];
  for (let x = cx - hw - 14; x <= cx + hw + 14; x += 4) xs.push(x);
  const extended = (x: number) =>
    Math.abs(x - cx) <= hw
      ? top(x)
      : top(cx + Math.sign(x - cx) * hw) + (Math.abs(x - cx) - hw) * 0.35;
  return (
    <path
      className="hi-hl"
      strokeDasharray="6 3"
      d={xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x} ${extended(x) - 4}`).join(' ')}
    />
  );
}

/** A longitudinal section of the board with a slot or groove (optionally filled). */
export function SlotSection({
  sx = 170,
  sw = 10,
  sd = 30,
  yt = 70,
  fill,
  children,
}: {
  sx?: number;
  sw?: number;
  sd?: number;
  yt?: number;
  /** Fill of the groove (fret lines), empty for a fret slot. */
  fill?: string;
  children?: ReactNode;
}) {
  return (
    <g>
      <g filter="url(#hi-shadow)">
        <rect
          x={10}
          y={yt}
          width={280}
          height={128 - yt}
          fill="url(#hi-cut)"
          filter="url(#hi-endgrain)"
        />
      </g>
      <rect x={sx} y={yt} width={sw} height={sd} fill={fill ?? '#191009'} />
      {children}
    </g>
  );
}

/** A fret wire seen from the side: crown and barbed tang. */
export function FretWire({ x, y, sw, sd }: { x: number; y: number; sw: number; sd: number }) {
  return (
    <g>
      <path
        d={`M${x - 16} ${y} Q ${x + sw / 2} ${y - 24} ${x + sw + 16} ${y} Z`}
        fill="url(#hi-fretV)"
        stroke="#6d7277"
        strokeWidth={0.6}
      />
      <rect x={x + 2} y={y} width={sw - 4} height={sd - 4} fill="url(#hi-fret)" />
      <path
        d={`M${x + 2} ${y + 6} l-2 3 l2 3 M${x + 2} ${y + 16} l-2 3 l2 3 M${x + sw - 2} ${y + 6} l2 3 l-2 3 M${x + sw - 2} ${y + 16} l2 3 l-2 3`}
        stroke="#7b8086"
        fill="none"
        strokeWidth={0.9}
      />
    </g>
  );
}

/** What a fanned board drawing emphasises. */
export type FanHighlight = 'none' | 'bass' | 'treble' | 'perpendicular';

/**
 * A fanned board (multiscale, iteration 22) in top view, treble at the top: two scales, the fret
 * `k` perpendicular, frets as straight lines through the points of the outer strings. With `hl`
 * = bass or treble, that string's scale is dimensioned from its nut end to its saddle.
 */
export function FanBoard({ hl = 'none', label }: { hl?: FanHighlight; label?: string }) {
  const cy = 66;
  const Lt = 236;
  const Lb = 270;
  const k = 7;
  const frets = 14;
  const f = (n: number) => 1 - 2 ** (-n / 12);
  const xt0 = 30;
  const xb0 = xt0 - f(k) * (Lb - Lt);
  const hwAt = (x: number) => 24 + (x - xt0) * 0.06;
  const e = 5;
  const tr = (n: number) => ({ x: xt0 + f(n) * Lt, y: cy - hwAt(xt0 + f(n) * Lt) + e });
  const ba = (n: number) => ({ x: xb0 + f(n) * Lb, y: cy + hwAt(xb0 + f(n) * Lb) - e });
  // A fret line, extended from string to string out to the edges.
  const fretEnds = (n: number) => {
    const t = tr(n);
    const b = ba(n);
    const s = (b.x - t.x) / (b.y - t.y);
    const top = cy - hwAt(t.x);
    const bottom = cy + hwAt(b.x);
    return { x1: t.x + s * (top - t.y), y1: top, x2: b.x + s * (bottom - b.y), y2: bottom };
  };
  const nut = fretEnds(0);
  const end = fretEnds(frets + 0.6);
  const strings = 6;
  const saddleT = tr(Infinity);
  const saddleB = ba(Infinity);
  const nutT = tr(0);
  const nutB = ba(0);
  return (
    <g>
      <g filter="url(#hi-shadow)">
        <polygon
          points={`${nut.x1},${nut.y1} ${end.x1},${end.y1} ${end.x2},${end.y2} ${nut.x2},${nut.y2}`}
          fill="url(#hi-ebony)"
          filter="url(#hi-grain)"
        />
      </g>
      {Array.from({ length: frets }, (_, i) => {
        const n = i + 1;
        const l = fretEnds(n);
        const on = hl === 'perpendicular' && n === k;
        return (
          <line
            key={n}
            {...l}
            stroke={on ? '#f0a020' : '#cfd3d6'}
            strokeWidth={on ? 2.6 : 2.2}
            strokeLinecap="round"
          />
        );
      })}
      <line {...nut} stroke="url(#hi-bone)" strokeWidth={6} />
      <line {...nut} stroke="#b9ae96" strokeWidth={0.5} />
      {Array.from({ length: strings }, (_, i) => {
        const u = i / (strings - 1);
        const x1 = nutT.x + u * (nutB.x - nutT.x);
        const y1 = nutT.y + u * (nutB.y - nutT.y);
        const x2 = saddleT.x + u * (saddleB.x - saddleT.x);
        const y2 = saddleT.y + u * (saddleB.y - saddleT.y);
        const wound = i >= strings / 2;
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={wound ? '#c9ab70' : '#d9dde0'}
            strokeWidth={0.9 + u * 1.2}
          />
        );
      })}
      <line
        x1={saddleT.x}
        y1={saddleT.y - 4}
        x2={saddleB.x}
        y2={saddleB.y + 4}
        stroke="url(#hi-bone)"
        strokeWidth={5}
      />
      {hl === 'perpendicular' && (
        <>
          <Line x1={tr(k).x} y1={cy - 46} x2={tr(k).x} y2={cy + 46} dashed />
          {label && (
            <Txt x={tr(k).x + 5} y={cy - 38} hl>
              {label}
            </Txt>
          )}
        </>
      )}
      {(hl === 'treble' || hl === 'bass') &&
        (() => {
          const a = hl === 'treble' ? nutT : nutB;
          const b = hl === 'treble' ? saddleT : saddleB;
          const y = hl === 'treble' ? 18 : 128;
          return (
            <>
              <Line x1={a.x} y1={a.y} x2={a.x} y2={y} hl />
              <Line x1={b.x} y1={b.y} x2={b.x} y2={y} hl />
              <Dim x1={a.x} y1={y} x2={b.x} y2={y} hl />
              {label && (
                <Txt x={(a.x + b.x) / 2} y={hl === 'treble' ? y - 4 : y + 12} anchor="middle" hl>
                  {label}
                </Txt>
              )}
            </>
          );
        })()}
    </g>
  );
}
