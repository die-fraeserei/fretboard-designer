import { CAM_CONFIG, type CamConfig } from './cam';
import { CAM_STRATEGY, type CamOperation, type CamStrategy } from './camStrategy';

/**
 * Renders the tools and operations tables of docs/design.md (§8.4–8.5) from cam-strategy.json.
 * The output is formatted by Prettier before it is compared with or written into the doc.
 */
export const DOC_START =
  '<!-- generated from src/config/cam-strategy.json by `npm run docs:cam`; do not edit -->';
export const DOC_END = '<!-- end of generated CAM strategy -->';

const TOP_LABEL: Record<CamOperation['depth']['top'], string> = {
  stockTop: 'stock top',
  holeTop: 'hole top',
  surface: 'surface',
};

const BOTTOM_LABEL: Record<CamOperation['depth']['bottom'], string> = {
  facingTarget: 'facing target (§8.6)',
  pinHoleDepth: 'pin hole depth (`indexPins.depthInBoard`)',
  fixtureTop: 'fixture top (Z 0)',
  surface: 'surface',
  slotDepth: 'slot depth below the surface',
  nutSlotBottom: 'nut slot bottom (flat)',
  jigBottom: 'jig bottom (`jig.thickness` in cam.json)',
  sideDotDepth: 'depth of each dot below the bass edge',
};

const STRATEGY_LABEL: Record<CamOperation['strategy'], string> = {
  face: 'face',
  drill: 'drill',
  contour2d: '2D contour',
  parallel: 'parallel',
  slot: 'slot',
  pocket: '2D pocket',
};

const dash = '–';
const esc = (s: string) => s.replace(/\|/g, '\\|');
const row = (cells: (string | number)[]) => `| ${cells.map((c) => esc(String(c))).join(' | ')} |`;
const table = (head: string[], rows: (string | number)[][]) =>
  [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');

function feeds(op: CamOperation): string {
  const f = op.feeds;
  const parts = [f.cutting ?? dash, f.plunge ?? dash, f.ramp ?? dash].join(' / ');
  return f.entry ? `${parts}; entry ${f.entry}` : parts;
}

function stepdown(op: CamOperation, cfg: CamConfig): string {
  const s = op.depth.stepdown;
  if (s === undefined) return 'one level';
  if (s === 'material') {
    const m = cfg.material;
    return `≤ ${m.facingMaxStepdown} + finishing ${m.facingFinishingStepdown} (\`material\` in cam.json)`;
  }
  const finish = op.depth.finishingStepdown;
  return `≤ ${s}${op.depth.even ? ', even levels' : ''}${finish ? ` + finishing ${finish}` : ''}`;
}

function bottomOffset(op: CamOperation): string {
  const o = op.depth.bottomOffset;
  if (o === 0) return '';
  return ` ${o < 0 ? '−' : '+'} ${Math.abs(o)}`;
}

function stepover(op: CamOperation): string {
  const parts: string[] = [];
  if (op.stepover !== undefined) parts.push(String(op.stepover));
  if (op.passDirection)
    parts.push(`passes ${op.passDirection === 'alongY' ? 'along Y' : 'along X'}`);
  if (op.zigzag) parts.push('zigzag');
  if (op.finishingStepovers) {
    parts.push(`${op.finishingStepovers.count} × ${op.finishingStepovers.stepover} finishing`);
  }
  return parts.length ? parts.join(', ') : dash;
}

function entry(op: CamOperation): string {
  const e = op.entry;
  const parts: string[] = [];
  if (e.ramp) parts.push(`${e.ramp.type} ramp ${e.ramp.angle}°, ≤ ${e.ramp.maxStepdown} per ramp`);
  if (e.leadArcs) parts.push('lead arcs');
  if (e.leadRadius !== undefined) parts.push(`lead arcs R ${e.leadRadius}`);
  if (e.plungeOutside) parts.push('plunges outside the part');
  if (op.extension !== undefined) parts.push(`extended ${op.extension} at both ends`);
  if (op.boundaryOffset !== undefined) {
    parts.push(`tool centre within the outline + ${op.boundaryOffset}`);
  }
  if (op.heights?.retractAboveStock !== undefined)
    parts.push(`retract ${op.heights.retractAboveStock}`);
  if (op.heights?.feedHeightAboveTop !== undefined) {
    parts.push(`feed height ${op.heights.feedHeightAboveTop}`);
  }
  if (op.tabs) {
    parts.push(`${op.tabs.count} tabs ${op.tabs.width} wide, ${op.tabs.height} high`);
  }
  return parts.length ? parts.join('; ') : dash;
}

export function strategyToMarkdown(
  s: CamStrategy = CAM_STRATEGY,
  cfg: CamConfig = CAM_CONFIG,
): string {
  const tools = table(
    ['T#', 'Description', 'Type', 'Ø', 'Flutes', 'Flute length', 'RPM'],
    s.tools.map((t) => [
      t.number,
      t.description,
      t.type,
      t.diameter,
      t.flutes,
      t.fluteLength,
      t.spindleRpm,
    ]),
  );
  const rpm = new Map(s.tools.map((t) => [t.number, t.spindleRpm]));
  const ops = table(
    [
      '#',
      'Setup',
      'Operation',
      'Strategy',
      'T#',
      'RPM',
      'Feed cut / plunge / ramp',
      'What it does',
      'Depth (top → bottom)',
      'Stepdown',
      'Stepover',
      'Entry / leads',
      'Leave (radial / axial)',
    ],
    s.setups.flatMap((setup) =>
      setup.operations.map((op) => [
        op.id,
        setup.name,
        op.enabled ? op.name : `${op.name} (disabled)`,
        STRATEGY_LABEL[op.strategy] +
          (op.roughing ? ' (roughing)' : '') +
          (op.when === 'always' ? '' : ` (${op.when} boards only)`),
        op.tool,
        rpm.get(op.tool) ?? dash,
        feeds(op),
        op.description,
        `${TOP_LABEL[op.depth.top]} → ${BOTTOM_LABEL[op.depth.bottom]}${bottomOffset(op)}`,
        stepdown(op, cfg),
        stepover(op),
        entry(op),
        `${op.stockToLeave.radial} / ${op.stockToLeave.axial}`,
      ]),
    ),
  );
  const d = s.defaults;
  const defaults = table(
    ['Setting', 'Value'],
    [
      ['Clearance', `${d.clearanceAboveRetract} above the retract height`],
      ['Retract', `${d.retractAboveStock} above the stock top, unless the operation overrides it`],
      ['Feed height', `${d.feedHeightAboveTop} above the top, unless the operation overrides it`],
      ['Tolerance', d.tolerance],
      ['Compensation', `in the computer, ${d.compensation} milling`],
      ['Coolant', d.coolant],
    ],
  );
  return [
    DOC_START,
    '',
    '### 8.4 Tools',
    '',
    tools,
    '',
    'Diameters and lengths are in mm. All tools turn clockwise.',
    '',
    '### 8.5 Operations',
    '',
    'Operations run in the order listed, setup by setup. Lengths are in mm, feeds in mm/min. To change the strategy, edit',
    '`src/config/cam-strategy.json` and run `npm run docs:cam`. A unit test fails if this section and the JSON file',
    'differ, and the schema rejects stock to leave on operations that are not marked as roughing (§8.6).',
    '',
    ops,
    '',
    'Defaults for all operations:',
    '',
    defaults,
    '',
    DOC_END,
  ].join('\n');
}
