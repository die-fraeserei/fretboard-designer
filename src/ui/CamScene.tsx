import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  ExtrudeGeometry,
  type InstancedMesh,
  Matrix4,
  Shape,
  Vector2,
  type LineSegments as ThreeLineSegments,
} from 'three';
import type { CamPreview, PreviewSegment, Vec3 } from '../core/cam/preview';
import type { FretboardParams } from '../core/params';
import { buildFretboardMesh } from '../core/mesh/fretboardMesh';
import { hasWebGL } from './webgl';
import { CameraReset } from './ViewReset';

export interface CamSceneProps {
  params: FretboardParams;
  preview: CamPreview;
  /** Operation ids to draw. */
  visibleOps: string[];
  colors: Record<string, string>;
  /** Number of segments drawn in full (playback position). */
  cursor: number;
  /** The tool: on segment `segment`, at `position` (interpolated during playback); none at the start. */
  head: { segment: number; position: Vec3 } | null;
  /** Counts the clicks on "reset view": each one puts the camera back (iteration 20). */
  resetSignal?: number;
  /** The fixture's grid of pin holes in machine coordinates, shown in the Grid mode (iteration 23). */
  gridHoles?: { points: { x: number; y: number }[]; diameter: number };
}

/** The grid holes as faint discs on the fixture top. */
function GridHoles({ points, diameter }: NonNullable<CamSceneProps['gridHoles']>) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    points.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, 0.05)));
    mesh.instanceMatrix.needsUpdate = true;
  }, [points]);
  return (
    <instancedMesh key={points.length} ref={ref} args={[undefined, undefined, points.length]}>
      <circleGeometry args={[diameter / 2, 16]} />
      <meshBasicMaterial color="#8f877a" transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
}

interface PathBuffer {
  geometry: BufferGeometry;
  /** Global segment indices in this buffer, ascending. */
  order: number[];
}

function buffer(segments: PreviewSegment[], pick: (s: PreviewSegment) => boolean): PathBuffer {
  const order: number[] = [];
  const positions: number[] = [];
  segments.forEach((s, i) => {
    if (!pick(s)) return;
    order.push(i);
    positions.push(...s.from, ...s.to);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3));
  return { geometry, order };
}

/** Number of entries in the ascending list `order` that are < cursor. */
function countBelow(order: number[], cursor: number): number {
  let lo = 0;
  let hi = order.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (order[mid]! < cursor) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function Path({
  path,
  color,
  cursor,
  dashed,
}: {
  path: PathBuffer;
  color: string;
  cursor: number;
  dashed: boolean;
}) {
  const ref = useRef<ThreeLineSegments>(null);
  useLayoutEffect(() => {
    if (dashed) ref.current?.computeLineDistances();
  }, [dashed, path]);
  useEffect(() => {
    path.geometry.setDrawRange(0, countBelow(path.order, cursor) * 2);
  }, [path, cursor]);
  return (
    <lineSegments ref={ref} geometry={path.geometry}>
      {dashed ? (
        <lineDashedMaterial color={color} dashSize={2} gapSize={2} transparent opacity={0.7} />
      ) : (
        <lineBasicMaterial color={color} />
      )}
    </lineSegments>
  );
}

/** The part of the segment in progress that the tool has already travelled. */
function Partial({
  from,
  to,
  color,
  dashed,
}: {
  from: Vec3;
  to: Vec3;
  color: string;
  dashed: boolean;
}) {
  const ref = useRef<ThreeLineSegments>(null);
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from([...from, ...to]), 3));
    return g;
  }, [from, to]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    if (dashed) ref.current?.computeLineDistances();
  }, [dashed, geometry]);
  return (
    <lineSegments ref={ref} geometry={geometry}>
      {dashed ? (
        <lineDashedMaterial color={color} dashSize={2} gapSize={2} transparent opacity={0.7} />
      ) : (
        <lineBasicMaterial color={color} />
      )}
    </lineSegments>
  );
}

/** Board placement in machine coordinates (§8.3): mirrored and upside down on the backside. */
function boardMatrix(preview: CamPreview): Matrix4 {
  const { nut } = preview.fixture;
  return preview.side === 'front'
    ? new Matrix4().set(1, 0, 0, nut.x, 0, -1, 0, nut.y, 0, 0, 1, 0, 0, 0, 0, 1)
    : new Matrix4().set(-1, 0, 0, nut.x, 0, -1, 0, nut.y, 0, 0, -1, preview.stockTop, 0, 0, 0, 1);
}

function useBoard(params: FretboardParams) {
  const geometry = useMemo(() => {
    const mesh = buildFretboardMesh(params);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(mesh.positions), 3));
    g.setIndex(new BufferAttribute(mesh.indices, 1));
    g.computeVertexNormals();
    return g;
  }, [params]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

/**
 * 3D toolpath view in machine coordinates (X, Y, Z = up): fixture, WCS origin, board placed for
 * the setup, and the toolpaths of the posted G-code. Cuts are solid, rapids dashed.
 */
export function CamScene({
  params,
  preview,
  visibleOps,
  colors,
  cursor,
  head,
  resetSignal = 0,
  gridHoles,
}: CamSceneProps) {
  const { t } = useTranslation();
  const [webgl] = useState(hasWebGL);
  const [ready, setReady] = useState(false);
  const board = useBoard(params);
  const matrix = useMemo(() => boardMatrix(preview), [preview]);
  const stock = useMemo(() => {
    const shape = new Shape(preview.stockOutline.map((p) => new Vector2(p.x, p.y)));
    return new ExtrudeGeometry(shape, { depth: preview.stockHeight, bevelEnabled: false });
  }, [preview]);
  useEffect(() => () => stock.dispose(), [stock]);

  const paths = useMemo(
    () =>
      preview.operations.map((op) => ({
        id: op.id,
        cut: buffer(preview.segments, (s) => s.op === op.id && !s.rapid),
        rapid: buffer(preview.segments, (s) => s.op === op.id && s.rapid),
      })),
    [preview],
  );
  useEffect(
    () => () =>
      paths.forEach((p) => {
        p.cut.geometry.dispose();
        p.rapid.geometry.dispose();
      }),
    [paths],
  );

  const current = head ? preview.segments[head.segment] : undefined;
  const tool = current && preview.operations.find((o) => o.id === current.op);
  // The segment in progress is drawn up to the tool.
  const partial = head && current && head.segment >= cursor && visibleOps.includes(current.op);
  const { sizeX, sizeY, sizeZ } = preview.fixture;
  const cameraStart: [number, number, number] = [sizeX / 2 + 420, -380, 460];
  const target: [number, number, number] = [sizeX / 2, sizeY / 2, 0];
  const drawn = paths
    .filter((p) => visibleOps.includes(p.id))
    .reduce((n, p) => n + countBelow(p.cut.order, cursor) + countBelow(p.rapid.order, cursor), 0);

  if (!webgl) {
    return (
      <p className="view-message" role="alert">
        {t('view.noWebGL')}
      </p>
    );
  }

  return (
    <div
      className="canvas-container"
      data-testid="cam-view"
      data-ready={ready}
      data-segments={drawn}
      data-total-segments={preview.segments.length}
      aria-label={t('camView.canvasLabel')}
      role="img"
    >
      <Canvas
        camera={{
          up: [0, 0, 1],
          fov: 35,
          near: 1,
          far: 10_000,
          position: cameraStart,
        }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        onCreated={() => setReady(true)}
      >
        <color attach="background" args={['#f3f1ec']} />
        <ambientLight intensity={0.7} />
        <directionalLight position={[400, -400, 800]} intensity={1.4} />
        {/* Fixture plate, top at Z0 */}
        <mesh position={[sizeX / 2, sizeY / 2, -sizeZ / 2]}>
          <boxGeometry args={[sizeX, sizeY, sizeZ]} />
          <meshStandardMaterial color="#cfc9bc" roughness={0.9} />
        </mesh>
        {gridHoles && <GridHoles {...gridHoles} />}
        <axesHelper args={[40]} />
        <mesh geometry={stock}>
          <meshStandardMaterial color="#d9b48a" transparent opacity={0.18} depthWrite={false} />
        </mesh>
        <group matrixAutoUpdate={false} matrix={matrix}>
          <mesh geometry={board}>
            <meshStandardMaterial
              color="#6b4226"
              roughness={0.8}
              side={DoubleSide}
              transparent
              opacity={0.55}
              depthWrite={false}
            />
          </mesh>
        </group>
        {paths
          .filter((p) => visibleOps.includes(p.id))
          .map((p) => (
            <group key={p.id}>
              <Path path={p.cut} color={colors[p.id] ?? '#000'} cursor={cursor} dashed={false} />
              <Path path={p.rapid} color={colors[p.id] ?? '#000'} cursor={cursor} dashed />
            </group>
          ))}
        {partial && (
          <Partial
            from={current.from}
            to={head.position}
            color={colors[current.op] ?? '#000'}
            dashed={current.rapid}
          />
        )}
        {head && tool && (
          <mesh
            position={[head.position[0], head.position[1], head.position[2] + 15]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[tool.toolDiameter / 2, tool.toolDiameter / 2, 30, 24]} />
            <meshStandardMaterial color="#7a7f87" metalness={0.6} transparent opacity={0.8} />
          </mesh>
        )}
        <OrbitControls target={target} makeDefault />
        <CameraReset signal={resetSignal} position={cameraStart} target={target} />
      </Canvas>
    </div>
  );
}
