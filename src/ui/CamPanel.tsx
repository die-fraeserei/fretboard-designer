import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildCamPreview,
  formatDuration,
  segmentsUpToLine,
  type CamSide,
} from '../core/cam/preview';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { formatLength, type LengthUnit, formatInputValue } from '../core/units';
import { camIssueMessage } from './camIssues';
import { useCamJob } from './useCamJob';

// three.js is large: the scene is loaded on demand, like the 3D view.
const CamScene = lazy(() => import('./CamScene').then((m) => ({ default: m.CamScene })));

const SIDES: CamSide[] = ['back', 'front'];
const OP_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04'];
/** Playback runs through the whole program in about this many ticks of 50 ms. */
const PLAYBACK_TICKS = 400;

interface CamPanelProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  unit: LengthUnit;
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

/** CAM tab: toolpath preview of the posted G-code, per setup (docs/design.md §8.9). */
export function CamPanel({ params, geometry, unit }: CamPanelProps) {
  const { t } = useTranslation();
  const [side, setSide] = useState<CamSide>('back');
  const [hidden, setHidden] = useState<string[]>([]);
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

  const colors = useMemo(
    () =>
      Object.fromEntries(
        (preview?.operations ?? []).map((o, i) => [o.id, OP_COLORS[i % OP_COLORS.length]!]),
      ),
    [preview],
  );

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
  }, [currentLine]);

  const selectSide = (s: CamSide) => {
    setSide(s);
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

  return (
    <div className="cam-panel">
      <fieldset className="unit-toggle">
        <legend>{t('camView.setup')}</legend>
        {SIDES.map((s) => (
          <label key={s}>
            <input
              type="radio"
              name="cam-side"
              value={s}
              checked={side === s}
              onChange={() => selectSide(s)}
            />
            {t(`camView.side.${s}`)}
          </label>
        ))}
      </fieldset>
      <p className="cam-fixture" data-testid="cam-fixture">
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
          <fieldset className="cam-ops">
            <legend>{t('camView.operations')}</legend>
            {preview.operations.map((o) => (
              <label key={o.id}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(o.id)}
                  onChange={() => toggleOp(o.id)}
                />
                <span className="swatch" style={{ background: colors[o.id] }} aria-hidden />
                {t('camView.opLabel', {
                  id: o.id,
                  name: o.name,
                  tool: o.toolNumber,
                  diameter: formatLength(o.toolDiameter, unit),
                })}
              </label>
            ))}
            <span className="hint">{t('camView.legend')}</span>
          </fieldset>

          <div className="cam-playback">
            <button type="button" onClick={() => selectLine(0)} aria-label={t('camView.toStart')}>
              ⏮
            </button>
            <button
              type="button"
              onClick={() => moveTo(Math.max(0, cursor - 1))}
              aria-label={t('camView.stepBack')}
            >
              ◀
            </button>
            <button type="button" onClick={play}>
              {playing ? t('camView.pause') : t('camView.play')}
            </button>
            <button
              type="button"
              onClick={() => moveTo(Math.min(total, cursor + 1))}
              aria-label={t('camView.stepForward')}
            >
              ▶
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

          <div className="cam-main">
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
          </div>

          <table className="cam-stats">
            <caption>{t('camView.stats.title')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('camView.stats.op')}</th>
                <th scope="col">{t('camView.stats.tool')}</th>
                <th scope="col">{t('camView.stats.rpm')}</th>
                <th scope="col">{t('camView.stats.cut')}</th>
                <th scope="col">{t('camView.stats.rapid')}</th>
                <th scope="col">{t('camView.stats.z')}</th>
                <th scope="col">{t('camView.stats.time')}</th>
              </tr>
            </thead>
            <tbody>
              {preview.operations.map((o) => (
                <tr key={o.id}>
                  <th scope="row">
                    {o.id} {o.name}
                  </th>
                  <td>
                    T{o.toolNumber} ({o.toolType}, Ø {formatLength(o.toolDiameter, unit)})
                  </td>
                  <td>{o.spindleRpm}</td>
                  <td>{formatLength(o.cutLength, unit)}</td>
                  <td>{formatLength(o.rapidLength, unit)}</td>
                  <td>
                    {formatLength(o.zMin, unit)} … {formatLength(o.zMax, unit)}
                  </td>
                  <td>{formatDuration(o.minutes)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{t('camView.stats.total')}</th>
                <td colSpan={5}>
                  {t('camView.stats.toolChanges', { count: preview.toolChanges })}
                </td>
                <td>{formatDuration(preview.minutes)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="hint">{t('camView.hint', { rapid: job.config.machine.rapidFeedrate })}</p>
        </>
      )}
    </div>
  );
}
