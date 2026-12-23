import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { boardStringY, fretX, sectionTop } from './geometry';
import type { HelpTopic } from './topics';
import {
  Dim,
  FanBoard,
  FretWire,
  Frame,
  Line,
  RadiusArc,
  Section,
  SlotSection,
  TopBoard,
  Txt,
} from './parts';

/** Translates a label inside a drawing (`help.ill.<key>`). */
type L = (key: string) => string;

/** Zoom on the nut end, for the edge-to-string distances. */
function EdgeZoom({ l, side }: { l: L; side: 'bass' | 'treble' }) {
  const top = (x: number) => 22 - (x - 10) * 0.015;
  const bottom = (x: number) => 122 + (x - 10) * 0.022;
  const strings = [0, 1, 2, 3, 4, 5].map((i) => ({
    i,
    y: (x: number) => top(x) + 14 + (i / 5) * (bottom(x) - top(x) - 30),
    width: 1.4 + i * 0.55,
  }));
  const dimX = 160;
  const string = side === 'bass' ? strings[5]! : strings[0]!;
  const edgeY = side === 'bass' ? bottom(dimX) : top(dimX);
  return (
    <>
      <g filter="url(#hi-shadow)">
        <polygon
          points={`10,${top(10)} 290,${top(290)} 290,${bottom(290)} 10,${bottom(10)}`}
          fill="url(#hi-ebony)"
          filter="url(#hi-grain)"
        />
      </g>
      {[110, 230].map((x) => (
        <rect
          key={x}
          x={x - 2}
          y={top(x)}
          width={4}
          height={bottom(x) - top(x)}
          rx={1}
          fill="url(#hi-fret)"
        />
      ))}
      <rect
        x={10}
        y={top(10) - 1}
        width={9}
        height={bottom(10) - top(10) + 2}
        fill="url(#hi-bone)"
      />
      {strings.map((s) => (
        <line
          key={s.i}
          x1={10}
          y1={s.y(10)}
          x2={290}
          y2={s.y(290)}
          stroke={s.i >= 3 ? '#c9ab70' : '#d9dde0'}
          strokeWidth={s.width}
        />
      ))}
      <Dim x1={dimX} y1={edgeY} x2={dimX} y2={string.y(dimX)} hl />
      <Line x1={dimX - 14} y1={string.y(dimX)} x2={dimX + 14} y2={string.y(dimX)} hl />
      {side === 'bass' ? (
        <>
          <Txt x={dimX + 10} y={144} hl>
            {l('edgeToBass')}
          </Txt>
          <Txt x={14} y={144}>
            {l('bass')}
          </Txt>
        </>
      ) : (
        <>
          <Txt x={dimX + 10} y={13} hl>
            {l('edgeToTreble')}
          </Txt>
          <Txt x={24} y={13}>
            {l('treble')}
          </Txt>
        </>
      )}
    </>
  );
}

function Radius({ l, label, hw, R }: { l: L; label: string; hw: number; R: number }) {
  const s = { hw, R };
  const top = sectionTop(s);
  const x = 150 + hw * 0.55;
  return (
    <>
      <Section {...s} />
      <Line x1={150} y1={8} x2={150} y2={142} dashed />
      <RadiusArc {...s} />
      <Line x1={x} y1={top(x) - 3} x2={150 + (x - 150) * 0.2} y2={146} hl />
      <Txt x={x - 18} y={108} hl>
        R
      </Txt>
      <Txt x={8} y={16}>
        {label}
      </Txt>
      <Txt x={8} y={142}>
        {l('centerFarBelow')}
      </Txt>
    </>
  );
}

function Slot({ l, hl, groove }: { l: L; hl: 'width' | 'depth'; groove: boolean }) {
  const yt = 70;
  const sx = 170;
  const sw = groove ? 6 : 10;
  const sd = groove ? 16 : 30;
  return (
    <>
      <SlotSection sx={sx} sw={sw} sd={sd} yt={yt} fill={groove ? 'url(#hi-maple)' : undefined}>
        {!groove && <FretWire x={sx - 100} y={40} sw={sw} sd={sd} />}
      </SlotSection>
      {!groove && (
        <Txt x={sx - 100 + sw / 2} y={12} anchor="middle">
          {l('fretWire')}
        </Txt>
      )}
      {groove && (
        <Txt x={sx - 40} y={yt - 24} anchor="end">
          {l('filler')}
        </Txt>
      )}
      <Dim x1={sx + sw + 14} y1={yt} x2={sx + sw + 14} y2={yt + sd} hl={hl === 'depth'} onWood />
      <Line x1={sx + sw + 2} y1={yt + sd} x2={sx + sw + 20} y2={yt + sd} hl={hl === 'depth'} />
      <Txt x={sx + sw + 22} y={yt + sd / 2 + 4} hl={hl === 'depth'} onWood>
        {l('depth')}
      </Txt>
      <Line x1={sx - 18} y1={yt - 10} x2={sx} y2={yt - 10} hl={hl === 'width'} />
      <path
        className={hl === 'width' ? 'hi-hl' : 'hi-dim'}
        d={`M${sx} ${yt - 10} l-5 -3 M${sx} ${yt - 10} l-5 3 M${sx + sw} ${yt - 10} l5 -3 M${sx + sw} ${yt - 10} l5 3`}
      />
      <Line x1={sx + sw} y1={yt - 10} x2={sx + sw + 18} y2={yt - 10} hl={hl === 'width'} />
      <Txt x={sx + sw + 22} y={yt - 7} hl={hl === 'width'}>
        {l('width')}
      </Txt>
      <Txt x={12} y={144}>
        {groove ? l('grooveSection') : l('slotSection')}
      </Txt>
    </>
  );
}

type HeadPart =
  | 'zeroFret'
  | 'zeroFretNutDistance'
  | 'zeroFretSlotDepth'
  | 'nutSlot'
  | 'nutSlotWidth'
  | 'nutSlotDepth'
  | 'nutSlotExtension';

/**
 * Side view of the head end of the board (iteration 16): the nut, in its slot or in front of the
 * board, and the zero fret with the string resting on it. `part` is the explained element.
 */
function HeadEnd({ l, part }: { l: L; part: HeadPart }) {
  const zero = part.startsWith('zero');
  const slot = part.startsWith('nut') || part === 'zeroFretNutDistance';
  const x0 = 60; // head end of the board
  const yt = 70; // board top
  const yb = 108; // board bottom
  const nw = 26; // nut slot width
  const nd = 18; // nut slot depth
  const ext = part === 'nutSlotExtension' ? 22 : 0; // wood before the nut slot
  const ns = x0 + ext; // head-side edge of the nut slot
  const zx = zero ? x0 + (slot ? nw : 0) + 34 : 0; // zero fret centre
  const sw = 4; // zero-fret slot width
  const sd = 16; // zero-fret slot depth
  // Without a nut slot, the nut stands in front of the board, on the neck.
  const nut = slot
    ? { x: ns, w: nw, top: yt - 20, bottom: yt + nd }
    : { x: x0 - nw, w: nw, top: yt - 20, bottom: yb };
  const board = slot
    ? `${x0},${yt} ${ns},${yt} ${ns},${yt + nd} ${ns + nw},${yt + nd} ${ns + nw},${yt} 300,${yt} 300,${yb} ${x0},${yb}`
    : `${x0},${yt} 300,${yt} 300,${yb} ${x0},${yb}`;
  const crown = yt - 7;
  return (
    <>
      {/* Neck under the board, continuing into the headstock. */}
      <polygon points={`0,${yb} 300,${yb} 300,138 0,138`} fill="url(#hi-maple)" />
      <g filter="url(#hi-shadow)">
        <polygon points={board} fill="url(#hi-ebony)" filter="url(#hi-grain)" />
      </g>
      {zero && (
        <>
          <rect x={zx - sw / 2} y={yt} width={sw} height={sd} fill="#140b06" />
          <path d={`M${zx - 7} ${yt} A7 7 0 0 1 ${zx + 7} ${yt} Z`} fill="url(#hi-fret)" />
        </>
      )}
      <rect
        x={nut.x}
        y={nut.top}
        width={nut.w}
        height={nut.bottom - nut.top}
        rx={2}
        fill="url(#hi-bone)"
        filter="url(#hi-shadow)"
      />
      {/* The string: over the nut, resting on the zero fret if there is one. */}
      <polyline
        points={
          zero
            ? `0,${nut.top - 4} ${nut.x + nut.w},${nut.top + 1} ${zx},${crown} 300,${crown}`
            : `0,${nut.top - 4} ${nut.x + nut.w / 2},${nut.top} 300,${nut.top + 8}`
        }
        fill="none"
        stroke="#d6d6d6"
        strokeWidth={1.6}
      />
      <Txt x={nut.x + nut.w / 2} y={nut.top - 12} anchor="middle" hl={part === 'nutSlot'}>
        {l('nut')}
      </Txt>
      {zero && (
        <Txt x={zx + 10} y={crown - 10} hl={part === 'zeroFret'}>
          {l('zeroFret')}
        </Txt>
      )}
      {part === 'zeroFret' && <circle cx={zx} cy={yt} r={11} className="hi-hl" />}
      {part === 'nutSlot' && (
        <rect x={x0 - 3} y={yt - 3} width={nw + 6} height={nd + 6} rx={3} className="hi-hl" />
      )}
      {part === 'zeroFretNutDistance' && (
        <>
          <Line x1={x0 + nw} y1={yt + nd} x2={x0 + nw} y2={yb + 26} hl />
          <Line x1={zx} y1={yt + sd} x2={zx} y2={yb + 26} hl />
          <Dim x1={x0 + nw} y1={yb + 20} x2={zx} y2={yb + 20} hl />
          <Txt x={zx + 8} y={yb + 24} hl>
            {l('distanceToNut')}
          </Txt>
        </>
      )}
      {part === 'zeroFretSlotDepth' && (
        <>
          <Dim x1={zx + 14} y1={yt} x2={zx + 14} y2={yt + sd} hl onWood />
          <Txt x={zx + 20} y={yt + sd / 2 + 4} hl onWood>
            {l('depth')}
          </Txt>
          <Txt x={12} y={150}>
            {l('zeroFretDepthNote')}
          </Txt>
        </>
      )}
      {part === 'nutSlotWidth' && (
        <>
          <Line x1={x0 + nw} y1={yt} x2={x0 + nw} y2={yb + 26} hl />
          <Line x1={x0} y1={yb} x2={x0} y2={yb + 26} hl />
          <Dim x1={x0} y1={yb + 20} x2={x0 + nw} y2={yb + 20} hl />
          <Txt x={x0 + nw + 8} y={yb + 24} hl>
            {l('width')}
          </Txt>
        </>
      )}
      {part === 'nutSlotExtension' && (
        <>
          <Line x1={x0} y1={yb} x2={x0} y2={yb + 26} hl />
          <Line x1={ns} y1={yt + nd} x2={ns} y2={yb + 26} hl />
          <Dim x1={x0} y1={yb + 20} x2={ns} y2={yb + 20} hl />
          <Txt x={ns + 8} y={yb + 24} hl>
            {l('extension')}
          </Txt>
        </>
      )}
      {part === 'nutSlotDepth' && (
        <>
          <Line x1={x0 + nw} y1={yt} x2={x0 + nw + 30} y2={yt} hl />
          <Dim x1={x0 + nw + 22} y1={yt} x2={x0 + nw + 22} y2={yt + nd} hl onWood />
          <Line x1={x0 + nw} y1={yt + nd} x2={x0 + nw + 30} y2={yt + nd} hl />
          <Txt x={x0 + nw + 34} y={yt + nd / 2 + 4} hl onWood>
            {l('depthBelowCrown')}
          </Txt>
        </>
      )}
      <Txt x={8} y={20}>
        {l('headstock')}
      </Txt>
      <Txt x={292} y={20} anchor="end">
        {l('sideView')}
      </Txt>
    </>
  );
}

function Binding({ l, dim }: { l: L; dim: boolean }) {
  const edge = (x: number) => 40 - (x - 10) * 0.02;
  const bw = 22;
  return (
    <>
      <g filter="url(#hi-shadow)">
        <polygon
          points={`10,${edge(10)} 290,${edge(290)} 290,160 10,160`}
          fill="url(#hi-ebony)"
          filter="url(#hi-grain)"
        />
      </g>
      {[70, 160, 240].map((x) => (
        <rect key={x} x={x - 2} y={edge(x) + bw} width={4} height={150} fill="#140b06" />
      ))}
      {!dim &&
        [70, 160, 240].map((x) => (
          <circle key={x} cx={x} cy={edge(x) + bw} r={4} className="hi-hl" />
        ))}
      {dim && (
        <>
          <Dim x1={185} y1={edge(185)} x2={185} y2={edge(185) + bw} hl />
          <Line x1={162} y1={edge(160) + bw} x2={195} y2={edge(185) + bw} hl />
          <Txt x={192} y={edge(185) + bw - 6} hl>
            {l('bindingWidth')}
          </Txt>
        </>
      )}
      <Txt x={10} y={14}>
        {l('trebleEdge')}
      </Txt>
      {!dim && (
        <Txt x={86} y={110} hl>
          {l('slotsStop')}
        </Txt>
      )}
      <Txt x={248} y={140} onWood>
        {l('slot')}
      </Txt>
    </>
  );
}

/**
 * The glue face seen from below with index pin holes (iteration 19): the default pins, two fret
 * pairs (midway between two frets, at ± a distance) or free positions with their measures.
 */
function Pins({ l, variant }: { l: L; variant: 'mode' | 'pairs' | 'free' }) {
  const [x0, x1, cy] = [30, 286, 80];
  const hw = (x: number) => 30 + (10 * (x - x0)) / (x1 - x0);
  const fx = (n: number) => fretX(x0, 520, n);
  const pins =
    variant === 'mode'
      ? [
          [44, -14],
          [44, 14],
          [222, -17],
          [222, 17],
        ]
      : variant === 'pairs'
        ? [
            [(fx(0) + fx(1)) / 2, -13],
            [(fx(0) + fx(1)) / 2, 13],
            [(fx(11) + fx(12)) / 2, -16],
            [(fx(11) + fx(12)) / 2, 16],
          ]
        : [
            [70, 12],
            [160, -18],
            [250, 0],
          ];
  return (
    <>
      <g filter="url(#hi-shadow)">
        <polygon
          points={`${x0},${cy - hw(x0)} ${x1},${cy - hw(x1)} ${x1},${cy + hw(x1)} ${x0},${cy + hw(x0)}`}
          fill="url(#hi-ebony)"
          filter="url(#hi-grain)"
        />
      </g>
      <Line x1={x0} y1={cy} x2={x1} y2={cy} dashed />
      {variant === 'pairs' &&
        [0, 1, 11, 12].map((n) => (
          <Line key={n} x1={fx(n)} y1={cy - hw(fx(n))} x2={fx(n)} y2={cy + hw(fx(n))} dashed />
        ))}
      {pins.map(([x, dy]) => (
        <circle
          key={`${x}-${dy}`}
          cx={x}
          cy={cy + dy!}
          r={5}
          fill="#f2f2f0"
          stroke="#2b1a0e"
          strokeWidth={0.8}
        />
      ))}
      {variant === 'mode' && (
        <Txt x={120} y={150 - 6} anchor="middle" hl>
          {l('indexPins')}
        </Txt>
      )}
      {variant === 'pairs' && (
        <>
          <Dim x1={fx(11) + 14} y1={cy} x2={fx(11) + 14} y2={cy + 16} hl />
          <Txt x={fx(11) + 20} y={cy + 13} onWood hl>
            {l('distanceFromCenter')}
          </Txt>
          <Txt x={(fx(0) + fx(1)) / 2} y={cy + hw(x0) + 14} anchor="middle">
            {l('fretPair')}
          </Txt>
        </>
      )}
      {variant === 'free' && (
        <>
          <Dim x1={x0} y1={cy + hw(160) + 10} x2={160} y2={cy + hw(160) + 10} hl />
          <Txt x={95} y={cy + hw(160) + 24} anchor="middle" hl>
            {l('distanceFromNut')}
          </Txt>
          <Dim x1={174} y1={cy} x2={174} y2={cy - 18} onWood />
          <Txt x={180} y={cy - 6} onWood>
            {l('distanceFromCenter')}
          </Txt>
        </>
      )}
      <Txt x={8} y={16}>
        {l('bottomSide')}
      </Txt>
    </>
  );
}

/** A pin hole in the glue face in cross section, with the pin and the fixture below (iteration 19). */
function PinDepth({ l }: { l: L }) {
  const s = { hw: 104, yb: 104, edge: 40, R: 400 };
  const hole = { x: 150, w: 22, depth: 26 };
  return (
    <>
      <g filter="url(#hi-shadow)">
        <rect x={20} y={104} width={260} height={30} fill="url(#hi-alu)" />
      </g>
      <Section {...s} />
      <rect
        x={hole.x - hole.w / 2}
        y={s.yb - hole.depth}
        width={hole.w}
        height={hole.depth}
        fill="#2a1a10"
      />
      <rect
        x={hole.x - hole.w / 2 + 2}
        y={s.yb - hole.depth + 3}
        width={hole.w - 4}
        height={hole.depth + 18}
        fill="url(#hi-fret)"
        stroke="rgba(0,0,0,0.35)"
        strokeWidth={0.6}
      />
      <Dim x1={hole.x + 26} y1={s.yb} x2={hole.x + 26} y2={s.yb - hole.depth} hl />
      <Txt x={hole.x + 32} y={s.yb - hole.depth / 2 + 4} hl onWood>
        {l('pinDepth')}
      </Txt>
      <Txt x={8} y={16}>
        {l('crossSection')}
      </Txt>
      <Txt x={24} y={126}>
        {l('fixturePlate')}
      </Txt>
      <Txt x={hole.x - 16} y={146} anchor="end">
        {l('pin')}
      </Txt>
    </>
  );
}

/** The bass edge seen from the side (iteration 24): the frets and the side dots between them. */
function SideDots({ l }: { l: L }) {
  const top = 62;
  const h = 34;
  const frets = [30, 88, 142, 192, 238, 280];
  const dots = [
    { x: 115, n: 1 },
    { x: 214, n: 2 },
  ];
  return (
    <>
      <rect x={20} y={top - 22} width={270} height={22} fill="#8a5a36" />
      <rect
        x={20}
        y={top}
        width={270}
        height={h}
        fill="#5e3c24"
        stroke="#2b1a0e"
        strokeWidth={0.8}
      />
      {frets.map((x) => (
        <g key={x}>
          <line x1={x} y1={top - 22} x2={x} y2={top} stroke="#e8e2d6" strokeWidth={1.6} />
          <rect x={x - 1} y={top} width={2} height={12} fill="#2b1a0e" />
        </g>
      ))}
      {dots.flatMap(({ x, n }) =>
        Array.from({ length: n }, (_, i) => (
          <circle
            key={`${x}-${i}`}
            cx={x + (i - (n - 1) / 2) * 14}
            cy={top + h / 2}
            r={4.5}
            fill="#f3efe7"
            stroke="rgba(0,0,0,0.35)"
            strokeWidth={0.6}
          />
        )),
      )}
      <Txt x={115} y={top + h + 20} anchor="middle" hl>
        {l('sideDot')}
      </Txt>
      <Txt x={8} y={16}>
        {l('bassEdge')}
      </Txt>
      <Txt x={296} y={top + h + 20} anchor="end">
        {l('glueFace')}
      </Txt>
    </>
  );
}

/** The blank in cross section, with the finished board inside; rough/finish draw the facing levels. */
function Blank({ l, topic }: { l: L; topic: 'blank' | 'allowance' | 'rough' | 'finish' }) {
  const yb = 128;
  const blankTop = topic === 'blank' ? 50 : topic === 'allowance' ? 34 : 26;
  const target = topic === 'allowance' ? 60 : 72;
  const board = { hw: 104, yb, edge: 36, R: 400 };
  const top = sectionTop(board);
  const levels = [blankTop + 16, blankTop + 32];
  return (
    <>
      <g filter="url(#hi-shadow)">
        <rect
          x={30}
          y={topic === 'allowance' ? target : blankTop}
          width={240}
          height={yb - (topic === 'allowance' ? target : blankTop)}
          fill="url(#hi-blank)"
          filter="url(#hi-endgrain)"
        />
      </g>
      {topic === 'allowance' && (
        <rect
          x={30}
          y={blankTop}
          width={240}
          height={target - blankTop}
          fill="none"
          stroke="#a69d90"
          strokeDasharray="4 3"
        />
      )}
      <path
        d={
          `M46 ${yb} L46 ${top(46)} ` +
          Array.from({ length: 53 }, (_, i) => `L${46 + i * 4} ${top(46 + i * 4)}`).join(' ') +
          ` L254 ${yb}`
        }
        fill="none"
        stroke="#e9dcc8"
        strokeWidth={1}
        strokeDasharray="4 3"
      />
      <Txt x={150} y={yb - 10} anchor="middle" onWood>
        {l('finishedBoard')}
      </Txt>
      {topic === 'blank' && (
        <>
          <Dim x1={18} y1={blankTop} x2={18} y2={yb} hl />
          <Txt x={12} y={(blankTop + yb) / 2} anchor="middle" rotate={-90} hl>
            {l('blankThickness')}
          </Txt>
          <Txt x={30} y={blankTop - 8}>
            {l('blank')}
          </Txt>
        </>
      )}
      {topic === 'allowance' && (
        <>
          <Dim x1={262} y1={top(150)} x2={262} y2={target} hl />
          <Line x1={150} y1={top(150)} x2={268} y2={top(150)} hl />
          <Txt x={256} y={target - 6} anchor="end" hl>
            {l('allowance')}
          </Txt>
          <Txt x={30} y={blankTop - 8}>
            {l('removedByBackside')}
          </Txt>
        </>
      )}
      {(topic === 'rough' || topic === 'finish') && (
        <>
          {levels.map((y) => (
            <line key={y} x1={30} y1={y} x2={270} y2={y} stroke="#e9dcc8" strokeDasharray="3 3" />
          ))}
          <line x1={30} y1={target} x2={270} y2={target} stroke="#e9dcc8" />
          {/* end mill cutting the first level */}
          <rect x={196} y={2} width={22} height={blankTop + 14} rx={2} fill="url(#hi-fret)" />
          <rect x={196} y={blankTop + 10} width={22} height={6} fill="#6d7277" />
          <Dim x1={186} y1={blankTop} x2={186} y2={levels[0]!} hl={topic === 'rough'} onWood />
          <Txt x={180} y={blankTop + 12} anchor="end" hl={topic === 'rough'} onWood>
            {l('roughing')}
          </Txt>
          <Dim x1={60} y1={levels[1]!} x2={60} y2={target} hl={topic === 'finish'} onWood />
          <Txt x={66} y={levels[1]! + 12} hl={topic === 'finish'} onWood>
            {l('finishing')}
          </Txt>
          <Txt x={30} y={blankTop - 8}>
            {l('blankTop')}
          </Txt>
        </>
      )}
    </>
  );
}

/** Steel-string gauges (mm, bass first) for the string drawings. */
const GAUGES = [1.35, 1.07, 0.81, 0.61, 0.41, 0.3];

/** Strings seen end-on, lying in a nut: circles at the given centres (px), diameters exaggerated. */
function StringRow({ y, xs, gauges, k }: { y: number; xs: number[]; gauges: number[]; k: number }) {
  return (
    <g>
      <rect
        x={14}
        y={y}
        width={272}
        height={16}
        rx={2}
        fill="url(#hi-bone)"
        filter="url(#hi-shadow)"
      />
      {xs.map((x, i) => {
        const r = (gauges[i]! * k) / 2;
        const wound = i < 3;
        return (
          <g key={i}>
            <circle
              cx={x}
              cy={y - r + 2}
              r={r}
              fill={wound ? '#c9ab70' : 'url(#hi-alu)'}
              stroke="#6d6253"
              strokeWidth={0.6}
            />
            {wound && <circle cx={x} cy={y - r + 2} r={r * 0.55} fill="#9aa0a6" />}
          </g>
        );
      })}
    </g>
  );
}

/** Centres for the spacing drawing: equal centre distances, or equal gaps between the surfaces. */
function rowCentres(gauges: number[], k: number, compensated: boolean): number[] {
  const x0 = 40;
  const x1 = 260;
  const n = gauges.length;
  if (!compensated) return gauges.map((_, i) => x0 + ((x1 - x0) * i) / (n - 1));
  const d = gauges.map((g) => g * k);
  const gap =
    (x1 - x0 - d[0]! / 2 - d[n - 1]! / 2 - d.slice(1, -1).reduce((a, b) => a + b, 0)) / (n - 1);
  const xs = [x0];
  for (let i = 1; i < n; i++) xs.push(xs[i - 1]! + d[i - 1]! / 2 + gap + d[i]! / 2);
  return xs;
}

const DRAWINGS: Record<HelpTopic, (l: L, t: (key: string) => string) => ReactNode> = {
  instrumentType: (l) => (
    <>
      {[
        { cy: 32, hw0: 12, hw1: 15, x1: 220, L: 330, label: l('nylon'), strings: 6 },
        { cy: 80, hw0: 11, hw1: 14, x1: 236, L: 345, label: l('steel'), strings: 6 },
        { cy: 128, hw0: 10, hw1: 13, x1: 284, L: 440, label: l('bass'), strings: 4 },
      ].map((b) => (
        <g key={b.cy}>
          <TopBoard
            x0={30}
            cy={b.cy}
            hw0={b.hw0}
            hw1={b.hw1}
            x1={b.x1}
            L={b.L}
            strings={b.strings}
          />
          <Txt x={30} y={b.cy - b.hw1 - 3}>
            {b.label}
          </Txt>
        </g>
      ))}
      <rect className="hi-hl" x={14} y={52} width={278} height={44} rx={6} />
    </>
  ),
  scaleLength: (l) => (
    <>
      <TopBoard x0={30} x1={196} cy={58} hw0={20} hw1={28} L={490} stringsTo={276} />
      <rect
        x={248}
        y={22}
        width={44}
        height={72}
        rx={6}
        fill="url(#hi-rosewood)"
        filter="url(#hi-shadow)"
      />
      <rect x={270} y={26} width={5} height={64} rx={2} fill="url(#hi-bone)" />
      <Dim x1={30} y1={126} x2={272} y2={126} hl />
      <Line x1={30} y1={84} x2={30} y2={132} hl />
      <Line x1={272} y1={96} x2={272} y2={132} hl />
      <Txt x={151} y={120} anchor="middle" hl>
        {l('scaleLength')}
      </Txt>
      <Txt x={36} y={106}>
        {l('nut')}
      </Txt>
      <Txt x={266} y={110} anchor="end">
        {l('saddle')}
      </Txt>
    </>
  ),
  multiscale: (l) => (
    <>
      <FanBoard />
      <Txt x={150} y={140} anchor="middle">
        {l('fanned')}
      </Txt>
    </>
  ),
  scaleBass: (l) => <FanBoard hl="bass" label={l('scaleBass')} />,
  scaleTreble: (l) => <FanBoard hl="treble" label={l('scaleTreble')} />,
  perpendicularFret: (l) => <FanBoard hl="perpendicular" label={l('perpendicular')} />,
  fretCount: (l) => {
    const x0 = 22;
    const L = 430;
    const xs = Array.from({ length: 16 }, (_, i) => fretX(x0, L, i + 1));
    return (
      <>
        <TopBoard x0={x0} x1={290} cy={66} hw0={26} hw1={36} L={L} frets={16} hlFret={16} />
        {xs.map((x, i) => (
          <text key={i} className="hi-small" x={x} y={118} textAnchor="middle">
            {i + 1}
          </text>
        ))}
        <Txt x={xs[15]! + 6} y={18} anchor="end" hl>
          {l('lastFret')}
        </Txt>
      </>
    );
  },
  extraLength: (l) => {
    const x0 = -230;
    const x1 = 206;
    const L = 650;
    let last = x0;
    for (let n = 1; n <= 20; n++) if (fretX(x0, L, n) <= x1 - 4) last = fretX(x0, L, n);
    return (
      <>
        <TopBoard x0={x0} x1={x1} hw0={30} hw1={44} frets={20} nut={false} L={L} />
        <circle cx={258} cy={72} r={28} fill="#1c130d" />
        <circle cx={258} cy={72} r={32} fill="none" stroke="#c9b48a" strokeWidth={3} />
        <Txt x={258} y={122} anchor="middle">
          {l('soundhole')}
        </Txt>
        <Dim x1={last} y1={132} x2={x1} y2={132} hl />
        <Line x1={x1} y1={116} x2={x1} y2={138} hl />
        <Line x1={last} y1={116} x2={last} y2={138} hl />
        <Txt x={(last + x1) / 2} y={148} anchor="middle" hl>
          {l('extraLength')}
        </Txt>
        <Txt x={last} y={18} anchor="middle">
          {l('lastFretPlain')}
        </Txt>
      </>
    );
  },
  widthAtNut: (l) => (
    <>
      <TopBoard />
      <Dim x1={30} y1={46} x2={30} y2={98} hl />
      <Line x1={26} y1={46} x2={47} y2={46} hl />
      <Line x1={26} y1={98} x2={47} y2={98} hl />
      <Txt x={20} y={72} anchor="middle" rotate={-90} hl>
        {l('width')}
      </Txt>
      <Txt x={52} y={124} anchor="middle">
        {l('nut')}
      </Txt>
    </>
  ),
  widthAt12: (l) => {
    const x0 = 24;
    const L = 420;
    const f12 = fretX(x0, L, 12);
    const f11 = fretX(x0, L, 11);
    const hw = 26 + ((36 - 26) * (f12 - x0)) / (290 - x0);
    return (
      <>
        <TopBoard x0={x0} hw0={26} hw1={36} L={L} hlFret={12} />
        {[-1, 1].map((s) => (
          <circle key={s} cx={(f11 + f12) / 2} cy={72 + s * 12} r={3.2} fill="#efe6d6" />
        ))}
        <Dim x1={f12 + 9} y1={72 - hw} x2={f12 + 9} y2={72 + hw} hl />
        <Txt x={f12} y={134} anchor="middle" hl>
          {l('widthAt12')}
        </Txt>
      </>
    );
  },
  edgeToBassString: (l) => <EdgeZoom l={l} side="bass" />,
  edgeToTrebleString: (l) => <EdgeZoom l={l} side="treble" />,
  widthMode: (l) => {
    const top = { x0: 40, x1: 290, cy: 42, hw0: 16, hw1: 22 };
    const bottom = { x0: 40, x1: 290, cy: 112, hw0: 16, hw1: 22 };
    const xs = 52;
    return (
      <>
        <Txt x={8} y={14}>
          {l('modeWidth')}
        </Txt>
        <TopBoard {...top} L={560} />
        <Dim x1={24} y1={top.cy - top.hw0} x2={24} y2={top.cy + top.hw0} hl />
        <Txt x={8} y={84}>
          {l('modeStrings')}
        </Txt>
        <TopBoard {...bottom} L={560} />
        <Dim
          x1={xs}
          y1={boardStringY(bottom, 0, 6, xs)}
          x2={xs}
          y2={boardStringY(bottom, 5, 6, xs)}
          hl
        />
        <Txt x={292} y={146} anchor="end">
          {l('plusEdges')}
        </Txt>
      </>
    );
  },
  stringSpreadAtNut: (l) => {
    const b = { x0: 56, x1: 290, cy: 70, hw0: 34, hw1: 44 };
    const x = 74;
    return (
      <>
        <TopBoard {...b} />
        <Dim x1={x} y1={boardStringY(b, 0, 6, x)} x2={x} y2={boardStringY(b, 5, 6, x)} hl />
        <Txt x={x + 8} y={130} hl>
          {l('spreadAtNut')}
        </Txt>
        <Txt x={8} y={14}>
          {l('outerCentres')}
        </Txt>
        <Txt x={52} y={124} anchor="middle">
          {l('nut')}
        </Txt>
      </>
    );
  },
  stringSpreadAtSaddle: (l) => {
    const b = { x0: 30, x1: 196, cy: 58, hw0: 20, hw1: 28 };
    const xs = 272;
    return (
      <>
        <TopBoard {...b} L={490} stringsTo={276} />
        <rect
          x={248}
          y={18}
          width={44}
          height={84}
          rx={6}
          fill="url(#hi-rosewood)"
          filter="url(#hi-shadow)"
        />
        <rect x={270} y={22} width={5} height={76} rx={2} fill="url(#hi-bone)" />
        <Dim
          x1={xs - 10}
          y1={boardStringY(b, 0, 6, xs)}
          x2={xs - 10}
          y2={boardStringY(b, 5, 6, xs)}
          hl
        />
        <Txt x={292} y={124} anchor="end" hl>
          {l('spreadAtSaddle')}
        </Txt>
        <Txt x={266} y={14} anchor="end">
          {l('saddle')}
        </Txt>
        <Txt x={8} y={124}>
          {l('atScaleLength')}
        </Txt>
      </>
    );
  },
  stringCount: (l) => {
    const x0 = 56;
    return (
      <>
        <TopBoard x0={x0} hw0={38} hw1={48} cy={70} />
        {[1, 2, 3, 4, 5, 6].map((n) => {
          const e0 = 38 * 0.2;
          const y = 70 - 38 + e0 + ((n - 0.5) / 6) * (76 - 2 * e0);
          return (
            <text key={n} className="hi-small" x={x0 - 14} y={y + 3} textAnchor="end">
              {n}
            </text>
          );
        })}
        <Txt x={170} y={140} anchor="middle" hl>
          {l('sixStrings')}
        </Txt>
        <Txt x={8} y={14}>
          {l('stringNumbers')}
        </Txt>
      </>
    );
  },
  stringSpacing: (l) => {
    const k = 16;
    const eq = rowCentres(GAUGES, k, false);
    const comp = rowCentres(GAUGES, k, true);
    const d = GAUGES.map((g) => g * k);
    return (
      <>
        <Txt x={14} y={14}>
          {l('spacingEqual')}
        </Txt>
        <StringRow y={52} xs={eq} gauges={GAUGES} k={k} />
        <Dim x1={eq[2]!} y1={24} x2={eq[3]!} y2={24} hl />
        <Dim x1={eq[3]!} y1={24} x2={eq[4]!} y2={24} hl />
        <Txt x={14} y={88}>
          {l('spacingCompensated')}
        </Txt>
        <StringRow y={128} xs={comp} gauges={GAUGES} k={k} />
        {[2, 3].map((i) => (
          <Dim
            key={i}
            x1={comp[i]! + d[i]! / 2}
            y1={100}
            x2={comp[i + 1]! - d[i + 1]! / 2}
            y2={100}
            hl
          />
        ))}
        <Txt x={286} y={146} anchor="end">
          {l('bassToTreble')}
        </Txt>
      </>
    );
  },
  stringSet: (l) => {
    const k = 14;
    const xs = [40, 84, 128, 172, 216, 260];
    const labels = ['.053', '.042', '.032', '.024', '.016', '.012'];
    const gauges = [1.35, 1.07, 0.81, 0.61, 0.41, 0.3];
    return (
      <>
        <rect
          className="hi-hl"
          x={10}
          y={26}
          width={280}
          height={96}
          rx={8}
          strokeDasharray="5 3"
        />
        <Txt x={20} y={44}>
          {l('setExample')}
        </Txt>
        <StringRow y={92} xs={xs} gauges={gauges} k={k} />
        {labels.map((t, i) => (
          <Txt key={t} x={xs[i]!} y={118} anchor="middle">
            {t}
          </Txt>
        ))}
        <Txt x={150} y={142} anchor="middle" hl>
          {l('fillsGauges')}
        </Txt>
      </>
    );
  },
  stringGauges: (l) => (
    <>
      {/* a wound string, cut: core wire and winding */}
      <g filter="url(#hi-shadow)">
        <circle cx={96} cy={78} r={44} fill="#c9ab70" stroke="#7a5a2c" strokeWidth={1} />
        <circle cx={96} cy={78} r={26} fill="url(#hi-alu)" stroke="#6d7277" strokeWidth={1} />
      </g>
      <Dim x1={52} y1={136} x2={140} y2={136} hl />
      <Line x1={52} y1={84} x2={52} y2={142} hl />
      <Line x1={140} y1={84} x2={140} y2={142} hl />
      <Txt x={96} y={130} anchor="middle" hl>
        {l('diameter')}
      </Txt>
      <Txt x={158} y={60}>
        {l('stringOne')}
      </Txt>
      <Txt x={158} y={78}>
        {l('packOrder')}
      </Txt>
      <Txt x={158} y={96}>
        {l('unitHint')}
      </Txt>
    </>
  ),
  flat: (l) => (
    <>
      <Section R={Infinity} edge={34} />
      <Line x1={22} y1={80} x2={278} y2={80} hl />
      <Txt x={150} y={66} anchor="middle" hl>
        {l('flatTop')}
      </Txt>
      <Txt x={8} y={16}>
        {l('crossSection')}
      </Txt>
    </>
  ),
  radiusAtNut: (l) => <Radius l={l} label={l('sectionAtNut')} hw={105} R={260} />,
  radiusAt12: (l) => <Radius l={l} label={l('sectionAt12')} hw={125} R={330} />,
  thickness: (l) => {
    const s = { hw: 118, R: 300, edge: 34, yb: 118 };
    const top = sectionTop(s);
    return (
      <>
        <Section {...s} />
        <Line x1={150} y1={30} x2={150} y2={138} dashed />
        <Dim x1={20} y1={top(32)} x2={20} y2={118} hl />
        <Txt x={12} y={140} hl>
          {l('edgeThickness')}
        </Txt>
        <Dim x1={160} y1={top(150)} x2={160} y2={118} onWood />
        <Txt x={144} y={100} anchor="end" onWood>
          {l('centerThickness')}
        </Txt>
        <Txt x={8} y={16}>
          {l('crossSection')}
        </Txt>
      </>
    );
  },
  fretless: (l) => (
    <>
      <TopBoard fretless />
      <Txt x={170} y={130} anchor="middle" hl>
        {l('noFrets')}
      </Txt>
    </>
  ),
  fretLines: (l) => (
    <>
      <TopBoard fretless lines hlFret={5} />
      <Txt x={fretX(56, 600, 5)} y={20} anchor="middle" hl>
        {l('fretLine')}
      </Txt>
    </>
  ),
  fretLineWidth: (l) => <Slot l={l} hl="width" groove />,
  fretLineDepth: (l) => <Slot l={l} hl="depth" groove />,
  fretSlotWidth: (l) => <Slot l={l} hl="width" groove={false} />,
  fretSlotDepth: (l) => <Slot l={l} hl="depth" groove={false} />,
  zeroFret: (l) => <HeadEnd l={l} part="zeroFret" />,
  zeroFretNutDistance: (l) => <HeadEnd l={l} part="zeroFretNutDistance" />,
  zeroFretSlotDepth: (l) => <HeadEnd l={l} part="zeroFretSlotDepth" />,
  nutSlot: (l) => <HeadEnd l={l} part="nutSlot" />,
  nutSlotWidth: (l) => <HeadEnd l={l} part="nutSlotWidth" />,
  nutSlotDepth: (l) => <HeadEnd l={l} part="nutSlotDepth" />,
  nutSlotExtension: (l) => <HeadEnd l={l} part="nutSlotExtension" />,
  blindBinding: (l) => <Binding l={l} dim={false} />,
  bindingWidth: (l) => <Binding l={l} dim />,
  fixture: (l) => {
    // Plate 534.5 × 150 mm drawn 260 × 100 px; nut at the right.
    const px = (y: number) => 20 + (y / 534.51) * 260;
    const py = (x: number) => 25 + ((150 - x) / 150) * 100;
    const nutX = px(494.51);
    const endX = px(494.51 - 470);
    const s = 100 / 150;
    return (
      <>
        <rect
          x={20}
          y={25}
          width={260}
          height={100}
          rx={3}
          fill="url(#hi-alu)"
          filter="url(#hi-shadow)"
        />
        <polygon
          points={`${endX},${75 - 29 * s} ${nutX},${75 - 22 * s} ${nutX},${75 + 22 * s} ${endX},${75 + 29 * s}`}
          fill="url(#hi-ebony)"
          filter="url(#hi-grain)"
          opacity={0.92}
        />
        {[
          [62, 480.86],
          [88, 480.86],
          [59.141, 137.992],
          [90.859, 137.992],
        ].map(([x, y]) => (
          <circle
            key={`${x}-${y}`}
            cx={px(y!)}
            cy={py(x!)}
            r={3}
            className="hi-hl"
            strokeDasharray="2 1.5"
          />
        ))}
        <Txt x={20} y={16}>
          {l('fixture')}
        </Txt>
        <Txt x={px(137.992)} y={142} anchor="middle" hl>
          {l('pins')}
        </Txt>
        <Line x1={px(137.992)} y1={133} x2={px(137.992)} y2={py(59.141) + 4} hl />
        <Txt x={nutX} y={16} anchor="middle">
          {l('nut')}
        </Txt>
      </>
    );
  },
  material: (l, t) => (
    <>
      {[
        { id: 'ebony', fill: 'url(#hi-ebony)' },
        { id: 'rosewood', fill: 'url(#hi-rosewood)' },
        { id: 'maple', fill: 'url(#hi-maple)' },
      ].map((m, i) => (
        <g key={m.id}>
          <rect
            x={18 + i * 92}
            y={30}
            width={80}
            height={80}
            rx={4}
            fill={m.fill}
            filter="url(#hi-grain)"
          />
          <Txt x={58 + i * 92} y={128} anchor="middle">
            {t(`materials.${m.id}`)}
          </Txt>
        </g>
      ))}
      <Txt x={18} y={18}>
        {l('stepdownsPerMaterial')}
      </Txt>
    </>
  ),
  blankThickness: (l) => <Blank l={l} topic="blank" />,
  backsideAllowance: (l) => <Blank l={l} topic="allowance" />,
  facingMaxStepdown: (l) => <Blank l={l} topic="rough" />,
  facingFinishingStepdown: (l) => <Blank l={l} topic="finish" />,
  pinMode: (l) => <Pins l={l} variant="mode" />,
  pinPairs: (l) => <Pins l={l} variant="pairs" />,
  pinPositions: (l) => <Pins l={l} variant="free" />,
  pinDepth: (l) => <PinDepth l={l} />,
  sideDots: (l) => <SideDots l={l} />,
};

/**
 * Second pictures, for switches whose two states both need explaining: "Flat (no radius)" shows
 * the flat board first and the radiused board below it.
 */
const SECOND_DRAWINGS: Partial<Record<HelpTopic, (l: L) => ReactNode>> = {
  flat: (l) => {
    const s = { R: 280, edge: 34 };
    const top = sectionTop(s);
    return (
      <>
        <Section {...s} />
        {/* A solid line along the top, like the flat picture's. */}
        <path
          className="hi-hl"
          d={Array.from({ length: 31 }, (_, i) => 38 + (224 * i) / 30)
            .map((x, i) => `${i === 0 ? 'M' : 'L'}${x} ${top(x) - 4}`)
            .join(' ')}
        />
        <Txt x={150} y={top(150) - 12} anchor="middle" hl>
          {l('radiusedTop')}
        </Txt>
        <Txt x={8} y={16}>
          {l('crossSection')}
        </Txt>
      </>
    );
  },
};

/** The illustration of one help topic (one or two pictures); `label` names it for screen readers. */
export function HelpIllustration({ topic, label }: { topic: HelpTopic; label: string }) {
  const { t } = useTranslation();
  const l: L = (key) => t(`help.ill.${key}`);
  const second = SECOND_DRAWINGS[topic];
  return (
    <>
      <Frame label={label}>{DRAWINGS[topic](l, t)}</Frame>
      {second && <Frame label={`${label}: ${l('radiusedTop')}`}>{second(l)}</Frame>}
    </>
  );
}
