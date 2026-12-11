import {
  Fragment,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { buildBacksideProgram, buildFrontsideProgram } from '../core/cam/job';
import {
  buildCamPreview,
  formatDuration,
  segmentsUpToLine,
  type CamPreview,
  type CamSide,
} from '../core/cam/preview';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { formatInputValue, formatLength, type LengthUnit } from '../core/units';
import { camIssueMessage } from './camIssues';
import { useCamJob } from './useCamJob';

// three.js is large: the scene is loaded on demand, like the 3D view.
const CamScene = lazy(() => import('./CamScene').then((m) => ({ default: m.CamScene })));

const SIDES: CamSide[] = ['back', 'front'];
const OP_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04'];
/** Playback runs through the whole program in about this many ticks of 50 ms. */
const PLAYBACK_TICKS = 400;

type SideTab = 'gcode' | 'stats';

interface CamPanelProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  unit: LengthUnit;
}

/** An operation in the browser tree. */
interface TreeOperation {
  id: string;
  name: string;
  toolNumber: number;
  toolDiameter: number;
}

const ListingLine = memo(function ListingLine({
  number,
  text,
  current,
  onSelect,
}: {
  number: number;
  text: string;
  current: boolean;
  onSelect: (line: number) => void;
}) {
  return (
    <li
      aria-current={current || undefined}
      className={current ? 'current' : undefined}
      onClick={() => onSelect(number)}
    >
      <span className="line-number">{number}</span>
      {text || ' '}
    </li>
  );
});

/**
 * CAM tab: toolpath preview of the posted G-code, one setup at a time (docs/design.md §8.9).
 * Layout (iteration 12): the browser tree of setups and operations on the left, the scene with the
 * playback bar in the middle, the G-code listing and the statistics on the right.
 */
export function CamPanel({ params, geometry, unit }: CamPanelProps) {
  const { t } = useTranslation();
  const [side, setSide] = useState<CamSide>('back');
  const [expanded, setExpanded] = useState<Record<CamSide, boolean>>({ back: true, front: false });
  const [hidden, setHidden] = useState<string[]>([]);
  const [sideTab, setSideTab] = useState<SideTab>('gcode');
  /** Playback position as a number of segments; `null` = everything. */
  const [cursorState, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  /** A clicked listing line stays highlighted until the position changes otherwise. */
  const [clickedLine, setClickedLine] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  const job = useCamJob();
  const result = useMemo(
    () =>
      job.issues.length > 0
        ? ({ ok: false, issues: job.issues } as const)
        : buildCamPreview(params, geometry, side, { config: job.config }),
    [params, geometry, side, job],
  );
  // The operations of both setups for the tree; the programs are built without posting them.
  const treeOps = useMemo(() => {
    const ops = (build: typeof buildBacksideProgram): TreeOperation[] | null => {
      if (job.issues.length > 0) return null;
      const r = build(params, geometry, { config: job.config });
      return r.ok
        ? r.program.sections.map((s) => ({
            id: s.id,
            name: s.name,
            toolNumber: s.tool.number,
            toolDiameter: s.tool.diameter,
          }))
        : null;
    };
    return { back: ops(buildBacksideProgram), front: ops(buildFrontsideProgram) };
  }, [params, geometry, job]);
  const colors = useMemo(
    () =>
      Object.fromEntries(
        SIDES.flatMap((s) =>
          (treeOps[s] ?? []).map((o, i) => [o.id, OP_COLORS[i % OP_COLORS.length]!]),
        ),
      ),
    [treeOps],
  );

  const { fixture } = job.config;
  const preview = result.ok ? result.preview : null;
  const total = preview?.segments.length ?? 0;
  const cursor = Math.min(cursorState ?? total, total);
  const segmentLine = cursor > 0 ? preview?.segments[cursor - 1]?.line : undefined;
  const currentLine = clickedLine ?? segmentLine;
  const moveTo = (c: number | null) => {
    setClickedLine(null);
    setCursor(c);
  };

  useEffect(() => {
    if (!playing) return;
    const step = Math.max(1, Math.round(total / PLAYBACK_TICKS));
    const id = setInterval(() => {
      setClickedLine(null);
      setCursor((c) => {
        const next = Math.min((c ?? total) + step, total);
        if (next >= total) setPlaying(false);
        return next;
      });
    }, 50);
    return () => clearInterval(id);
  }, [playing, total]);

  // Keep the current line visible by scrolling the listing only (scrollIntoView would also
  // scroll the page during playback).
  useEffect(() => {
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !el) return;
    if (
      el.offsetTop < list.scrollTop ||
      el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight
    ) {
      list.scrollTop = el.offsetTop - list.clientHeight / 2;
    }
  }, [currentLine, sideTab]);

  const selectSide = (s: CamSide) => {
    setSide(s);
    setExpanded((e) => ({ ...e, [s]: true }));
    moveTo(null);
    setPlaying(false);
  };
  const play = () => {
    if (cursor >= total) moveTo(0);
    setPlaying((p) => !p);
  };
  const selectLine = useCallback(
    (line: number) => {
      setPlaying(false);
      if (!preview) return;
      setCursor(segmentsUpToLine(preview.segments, line));
      setClickedLine(line > 0 ? line : null);
    },
    [preview],
  );
  const toggleOp = (id: string) =>
    setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]));
  const opLabel = (o: TreeOperation) =>
    t('camView.opLabel', {
      id: o.id,
      name: o.name,
      tool: o.toolNumber,
      diameter: formatLength(o.toolDiameter, unit),
    });

  return (
    <div className="cam-panel">
      <nav className="cam-browser" aria-label={t('camView.browser')}>
        <p className="cam-browser-title" aria-hidden="true">
          {t('camView.browser')}
        </p>
        <ul role="list" className="cam-tree">
          {SIDES.map((s) => {
            const ops = treeOps[s];
            const active = side === s;
            return (
              <li key={s} className={active ? 'active' : undefined}>
                <div className="cam-tree-setup">
                  <button
                    type="button"
                    className="twisty"
                    aria-expanded={expanded[s]}
                    aria-controls={`cam-ops-${s}`}
                    aria-label={t('camView.showOperations', { setup: t(`camView.side.${s}`) })}
                    onClick={() => setExpanded((e) => ({ ...e, [s]: !e[s] }))}
                  >
                    {expanded[s] ? '▾' : '▸'}
                  </button>
                  <label>
                    <input
                      type="radio"
                      name="cam-side"
                      value={s}
                      checked={active}
                      onChange={() => selectSide(s)}
                    />
                    {t(`camView.side.${s}`)}
                  </label>
                </div>
                <ul role="list" id={`cam-ops-${s}`} hidden={!expanded[s]}>
                  {ops === null ? (
                    <li className="hint">{t('camView.unavailable')}</li>
                  ) : (
                    ops.map((o) => (
                      <li key={o.id}>
                        <label title={opLabel(o)}>
                          <input
                            type="checkbox"
                            disabled={!active}
                            checked={!hidden.includes(o.id)}
                            onChange={() => toggleOp(o.id)}
                            aria-label={opLabel(o)}
                          />
                          <span
                            className="swatch"
                            style={{ background: colors[o.id] }}
                            aria-hidden="true"
                          />
                          <span className="op-name" aria-hidden="true">
                            {o.id} {o.name}
                          </span>
                          <span className="op-tool" aria-hidden="true">
                            T{o.toolNumber}
                          </span>
                        </label>
                      </li>
                    ))
                  )}
                </ul>
              </li>
            );
          })}
        </ul>
        <p className="hint">{t('camView.legend')}</p>
      </nav>

      <div className="cam-stage">
        <p className="cam-fixture" data-testid="cam-fixture">
          {job.config.wcs.workOffset} ·{' '}
          {t('camView.fixture', {
            name: fixture.name,
            size: `${formatInputValue(fixture.sizeX, unit)} × ${formatInputValue(fixture.sizeY, unit)} ${unit}`,
          })}
        </p>
        {!preview ? (
          <div role="alert" className="issues">
            <p>{t('cam.title')}</p>
            <ul>
              {!result.ok &&
                result.issues.map((issue) => (
                  <li key={issue.code}>{camIssueMessage(issue, unit, t)}</li>
                ))}
            </ul>
          </div>
        ) : (
          <>
            <Suspense fallback={<p className="view-message">{t('view.loading3d')}</p>}>
              <CamScene
                params={params}
                preview={preview}
                visibleOps={preview.operations
                  .map((o) => o.id)
                  .filter((id) => !hidden.includes(id))}
                colors={colors}
                cursor={cursor}
              />
            </Suspense>
            <div className="cam-playback" role="group" aria-label={t('camView.playback')}>
              <button type="button" onClick={() => selectLine(0)} aria-label={t('camView.toStart')}>
                <Icon d="M6 5v14M19 5 9 12l10 7z" filled />
              </button>
              <button
                type="button"
                onClick={() => moveTo(Math.max(0, cursor - 1))}
                aria-label={t('camView.stepBack')}
              >
                <Icon d="M15 5 8 12l7 7" />
              </button>
              <button
                type="button"
                className="play"
                onClick={play}
                aria-label={playing ? t('camView.pause') : t('camView.play')}
              >
                {playing ? (
                  <Icon d="M7 4h4v16H7zM13 4h4v16h-4z" filled />
                ) : (
                  <Icon d="M7 4v16l13-8z" filled />
                )}
              </button>
              <button
                type="button"
                onClick={() => moveTo(Math.min(total, cursor + 1))}
                aria-label={t('camView.stepForward')}
              >
                <Icon d="m9 5 7 7-7 7" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  moveTo(null);
                }}
                aria-label={t('camView.toEnd')}
              >
                <Icon d="M18 5v14M5 5l10 7-10 7z" filled />
              </button>
              <input
                type="range"
                min={0}
                max={total}
                value={cursor}
                aria-label={t('camView.progress')}
                onChange={(e) => {
                  setPlaying(false);
                  moveTo(Number(e.target.value));
                }}
              />
              <span className="cam-position">
                {t('camView.position', {
                  line: currentLine ?? 0,
                  total: preview.lines.length,
                })}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="cam-side">
        <div role="tablist" className="cam-side-tabs" aria-label={t('camView.details')}>
          {(['gcode', 'stats'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`cam-tab-${id}`}
              aria-selected={sideTab === id}
              aria-controls="cam-side-panel"
              onClick={() => setSideTab(id)}
            >
              {id === 'gcode' ? t('camView.listing') : t('camView.stats.title')}
            </button>
          ))}
        </div>
        <div
          role="tabpanel"
          id="cam-side-panel"
          aria-labelledby={`cam-tab-${sideTab}`}
          className="cam-side-panel"
        >
          {preview &&
            (sideTab === 'gcode' ? (
              <ol className="gcode-listing" aria-label={t('camView.listing')} ref={listRef}>
                {preview.lines.map((text, i) => (
                  <ListingLine
                    key={i}
                    number={i + 1}
                    text={text}
                    current={currentLine === i + 1}
                    onSelect={selectLine}
                  />
                ))}
              </ol>
            ) : (
              <CamStats preview={preview} unit={unit} rapid={job.config.machine.rapidFeedrate} />
            ))}
        </div>
      </div>
    </div>
  );
}

function CamStats({
  preview,
  unit,
  rapid,
}: {
  preview: CamPreview;
  unit: LengthUnit;
  rapid: number;
}) {
  const { t } = useTranslation();
  return (
    <>
      <table className="cam-stats">
        <caption>{t('camView.stats.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('camView.stats.op')}</th>
            <th scope="col">{t('camView.stats.cut')}</th>
            <th scope="col">{t('camView.stats.rapid')}</th>
            <th scope="col">{t('camView.stats.time')}</th>
          </tr>
        </thead>
        <tbody>
          {preview.operations.map((o) => (
            <Fragment key={o.id}>
              <tr className="op-row">
                <th scope="row">
                  {o.id} {o.name}
                </th>
                <td>{formatLength(o.cutLength, unit)}</td>
                <td>{formatLength(o.rapidLength, unit)}</td>
                <td>{formatDuration(o.minutes)}</td>
              </tr>
              <tr className="op-details">
                <td colSpan={4}>
                  T{o.toolNumber} {o.toolType} Ø {formatLength(o.toolDiameter, unit)} ·{' '}
                  {t('camView.stats.rpmValue', { rpm: o.spindleRpm })} · Z{' '}
                  {formatLength(o.zMin, unit)} … {formatLength(o.zMax, unit)}
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t('camView.stats.total')}</th>
            <td colSpan={2}>{t('camView.stats.toolChanges', { count: preview.toolChanges })}</td>
            <td>{formatDuration(preview.minutes)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="hint">{t('camView.hint', { rapid })}</p>
    </>
  );
}

function Icon({ d, filled = false }: { d: string; filled?: boolean }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={d}
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={filled ? 1.5 : 2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
