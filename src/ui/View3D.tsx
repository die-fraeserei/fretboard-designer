import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Canvas } from '@react-three/fiber';
import { GizmoHelper, GizmoViewport, Line, OrbitControls } from '@react-three/drei';
import { BufferAttribute, BufferGeometry } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { surfaceZ } from '../core/geometry/surface';
import { buildFretboardMesh } from '../core/mesh/fretboardMesh';
import { hasWebGL } from './webgl';
import { useDisplayStore } from '../state/displayStore';

interface View3DProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
}

/** Edges sharper than this angle get hard shading; the radius stays smooth. */
const CREASE_ANGLE = Math.PI / 6;

function useBoardGeometry(params: FretboardParams) {
  const result = useMemo(() => {
    const mesh = buildFretboardMesh(params);
    const indexed = new BufferGeometry();
    indexed.setAttribute('position', new BufferAttribute(Float32Array.from(mesh.positions), 3));
    indexed.setIndex(new BufferAttribute(mesh.indices, 1));
    const geometry = toCreasedNormals(indexed, CREASE_ANGLE);
    indexed.dispose();
    return { geometry, triangles: mesh.indices.length / 3 };
  }, [params]);
  useEffect(() => () => result.geometry.dispose(), [result]);
  return result;
}

function Board({ geometry }: { geometry: BufferGeometry }) {
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color="#6b4226" roughness={0.75} metalness={0} />
    </mesh>
  );
}

/** The strings as a visual aid: slightly above the surface, rising towards the body. */
function Strings({ params, geometry: g }: View3DProps) {
  return (
    <>
      {g.strings.map(({ number, gauge, line: { a, b } }) => (
        <Line
          key={number}
          points={[
            [a.x, a.y, surfaceZ(params, a.x, a.y) + 1],
            [b.x, b.y, surfaceZ(params, b.x, b.y) + 3],
          ]}
          color="#d8d8d8"
          lineWidth={1 + gauge}
        />
      ))}
    </>
  );
}

class ErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Interactive 3D preview (three.js via React Three Fiber). The scene uses the board coordinate system
 * directly: X = width, Y = length, Z = up (camera.up is set to +Z).
 */
export function View3D({ params, geometry }: View3DProps) {
  const { t } = useTranslation();
  const showStrings = useDisplayStore((s) => s.display.strings);
  const setDisplay = useDisplayStore((s) => s.setDisplay);
  const [ready, setReady] = useState(false);
  const [webgl] = useState(hasWebGL);
  const L = geometry.length;
  const target: [number, number, number] = [
    0,
    (geometry.start + geometry.end) / 2,
    geometry.maxCrownThickness / 2,
  ];
  const board = useBoardGeometry(params);

  if (!webgl) {
    return (
      <p className="view-message" role="alert">
        {t('view.noWebGL')}
      </p>
    );
  }

  return (
    <div className="view-3d">
      <label className="field checkbox">
        <input
          type="checkbox"
          checked={showStrings}
          onChange={(e) => setDisplay('strings', e.target.checked)}
        />
        {t('view.showStrings')}
      </label>
      <ErrorBoundary
        fallback={
          <p className="view-message" role="alert">
            {t('view.error3d')}
          </p>
        }
      >
        <div
          className="canvas-container"
          data-testid="view-3d"
          data-ready={ready}
          data-triangles={board.triangles}
          aria-label={t('view.canvasLabel')}
          role="img"
        >
          <Canvas
            camera={{
              up: [0, 0, 1],
              fov: 35,
              near: 1,
              far: 10 * L,
              // Three-quarter view from the treble side, centred on the board.
              position: [0.75 * L, 0.05 * L, 0.6 * L],
            }}
            gl={{ preserveDrawingBuffer: true, antialias: true }}
            onCreated={() => setReady(true)}
          >
            <color attach="background" args={['#f3f1ec']} />
            <ambientLight intensity={0.6} />
            <directionalLight position={[L, -L, 2 * L]} intensity={1.6} />
            <directionalLight position={[-L, 2 * L, L]} intensity={0.5} />
            <Board geometry={board.geometry} />
            {showStrings && <Strings params={params} geometry={geometry} />}
            <OrbitControls target={target} makeDefault />
            <GizmoHelper alignment="bottom-right" margin={[60, 60]}>
              <GizmoViewport axisColors={['#c0392b', '#27ae60', '#2c6fbb']} labelColor="#fff" />
            </GizmoHelper>
          </Canvas>
        </div>
      </ErrorBoundary>
    </div>
  );
}
