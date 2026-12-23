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
  playbackAt,
  segmentsOfOperations,
  segmentsUpToLine,
  timeAfterSegments,
  type CamPreview,
  type CamSide,
} from '../core/cam/preview';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { formatInputValue, formatLength, MM_PER_INCH, type LengthUnit } from '../core/units';
import { camIssueMessage } from './camIssues';
import { useCamJob } from './useCamJob';
import { gridPoints, gridToMachine } from '../core/pins';
import { ResetViewButton } from './ViewReset';

// three.js is large: the scene is loaded on demand, like the 3D view.
const CamScene = lazy(() => import('./CamScene').then((m) => ({ default: m.CamScene })));

const SIDES: CamSide[] = ['back', 'front'];
const OP_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04'];
/** Playback speed factors over the real machining time (iteration 17). */
const SPEEDS = [1, 2, 5, 10, 25, 50, 100, 250, 500];
const DEFAULT_SPEED = 25;
const TICK_MS = 40;

/** A feed in mm/min as `1000 mm/min` or `39.4 in/min`. */
function formatFeed(feed: number, unit: LengthUnit): string {
  return unit === 'mm' ? `${Math.round(feed)} mm/min` : `${(feed / MM_PER_INCH).toFixed(1)} in/min`;
}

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
  /** Playback position in seconds of machining time; `null` = the end. */
  const [timeState, setTime] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  /** A clicked listing line stays highlighted until the position changes otherwise. */
  const [clickedLine, setClickedLine] = useState<number | null>(null);
  const [resets, setResets] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);

  const job = useCamJob(params, geometry);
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
  // The fixture's pin grid on the plate, in the Grid mode (iteration 23).
  const gridHoles = useMemo(
    () =>
      job.config.pins.pinMode === 'grid'
        ? {
            points: gridPoints(fixture).map((p) => gridToMachine(fixture, p)),
            diameter: fixture.pinGrid.pinDiameter,
          }
        : undefined,
    [job.config.pins.pinMode, fixture],
  );
  const fullPreview = result.ok ? result.preview : null;
  // The simulation runs over the selected operations only (iteration 20).
  const preview = useMemo(
    () =>
      fullPreview && {
        ...fullPreview,
        segments: segmentsOfOperations(
          fullPreview.segments,
          fullPreview.operations.map((o) => o.id).filter((id) => !hidden.includes(id)),
        ),
      },
    [fullPreview, hidden],
  );
  const segments = useMemo(() => preview?.segments ?? [], [preview]);
  const totalTime = timeAfterSegments(segments, segments.length);
  const time = Math.min(timeState ?? totalTime, totalTime);
  const head = useMemo(() => playbackAt(segments, time), [segments, time]);
  const active = head.active >= 0 ? segments[head.active] : undefined;
  const currentLine = clickedLine ?? active?.line;
  const moveTo = (t: number | null) => {
    setClickedLine(null);
    setTime(t);
  };
  const moveToSegments = (count: number) => moveTo(timeAfterSegments(segments, count));

  // Playback runs at the real machining time times the speed factor (iteration 17).
  useEffect(() => {
    if (!playing) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = ((now - last) / 1000) * speed;
      last = now;
      setClickedLine(null);
      setTime((t) => {
        const next = Math.min((t ?? totalTime) + dt, totalTime);
        if (next >= totalTime) setPlaying(false);
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playing, totalTime, speed]);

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
    if (time >= totalTime) moveTo(0);
    setPlaying((p) => !p);
  };
  const selectLine = useCallback(
    (line: number) => {
      setPlaying(false);
      setTime(timeAfterSegments(segments, segmentsUpToLine(segments, line)));
      setClickedLine(line > 0 ? line : null);
    },
    [segments],
  );
  const clock = (seconds: number) => formatDuration(seconds / 60);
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
            <ResetViewButton onClick={() => setResets((n) => n + 1)} />
            <Suspense fallback={<p className="view-message">{t('view.loading3d')}</p>}>
              <CamScene
                resetSignal={resets}
                gridHoles={gridHoles}
                params={params}
                preview={preview}
                visibleOps={preview.operations
                  .map((o) => o.id)
                  .filter((id) => !hidden.includes(id))}
                colors={colors}
                cursor={head.done}
                head={
                  head.position && head.active >= 0
                    ? { segment: head.active, position: head.position }
                    : null
                }
              />
            </Suspense>
            <div className="cam-playback" role="group" aria-label={t('camView.playback')}>
              <button type="button" onClick={() => selectLine(0)} aria-label={t('camView.toStart')}>
                <Icon d="M6 5v14M19 5 9 12l10 7z" filled />
              </button>
              <button
                type="button"
                // Back to the start of the segment in progress, else of the last one completed.
                onClick={() =>
                  moveToSegments(head.active === head.done ? head.done : head.done - 1)
                }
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
                onClick={() => moveToSegments(head.done + 1)}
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
                max={totalTime}
                step="any"
                value={time}
                aria-label={t('camView.progress')}
                aria-valuetext={`${clock(time)} / ${clock(totalTime)}`}
                onChange={(e) => {
                  setPlaying(false);
                  moveTo(Number(e.target.value));
                }}
              />
              <span className="cam-position">
                <span data-testid="cam-time">
                  {clock(time)} / {clock(totalTime)}
                </span>
                <span>
                  {t('camView.position', {
                    line: currentLine ?? 0,
                    total: preview.lines.length,
                  })}
                </span>
              </span>
              <span className="cam-feed" data-testid="cam-feed">
                {active
                  ? active.rapid
                    ? t('camView.rapidFeed', {
                        feed: formatFeed(job.config.machine.rapidFeedrate, unit),
                      })
                    : `F ${formatFeed(active.feed, unit)}`
                  : '–'}
              </span>
              <select
                className="cam-speed"
                value={speed}
                aria-label={t('camView.speed')}
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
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
              <CamStats preview={preview} unit={unit} machine={job.config.machine} />
            ))}
        </div>
      </div>
    </div>
  );
}

function CamStats({
  preview,
  unit,
  machine,
}: {
  preview: CamPreview;
  unit: LengthUnit;
  machine: { rapidFeedrate: number; maxCuttingFeedrate: number };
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
      <p className="hint">
        {t('camView.hint', {
          rapid: formatFeed(machine.rapidFeedrate, unit),
          max: formatFeed(machine.maxCuttingFeedrate, unit),
        })}
      </p>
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
