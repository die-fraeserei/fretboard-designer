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
import { useDesignStore } from '../state/designStore';
import { camConfigFor } from '../core/jobParams';
import { boardPins, meshHoles } from '../core/pins';
import type { MeshHole } from '../core/mesh/fretboardMesh';
import { CameraReset, ResetViewButton } from './ViewReset';

interface View3DProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
}

/** Edges sharper than this angle get hard shading; the radius stays smooth. */
const CREASE_ANGLE = Math.PI / 6;

function useBoardGeometry(params: FretboardParams, holes: MeshHole[]) {
  const result = useMemo(() => {
    const mesh = buildFretboardMesh(params, { holes });
    const positions = new BufferAttribute(Float32Array.from(mesh.positions), 3);
    const creased = (indices: Uint32Array) => {
      const indexed = new BufferGeometry();
      indexed.setAttribute('position', positions);
      indexed.setIndex(new BufferAttribute(indices, 1));
      const geometry = toCreasedNormals(indexed, CREASE_ANGLE);
      indexed.dispose();
      return geometry;
    };
    return {
      geometry: creased(mesh.indices),
      // The faces of the pin holes (iteration 19), highlighted like Fusion's hover on a hole.
      holes: mesh.holeIndices ? creased(mesh.holeIndices) : null,
      triangles: mesh.indices.length / 3,
      holeCount: holes.length,
    };
  }, [params, holes]);
  useEffect(
    () => () => {
      result.geometry.dispose();
      result.holes?.dispose();
    },
    [result],
  );
  return result;
}

/** The faces of the pin holes in a transparent blue, drawn over the wood. */
function HoleFaces({ geometry }: { geometry: BufferGeometry }) {
  return (
    <mesh geometry={geometry} renderOrder={1}>
      <meshBasicMaterial
        color="#4d94ff"
        transparent
        opacity={0.7}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-1}
      />
    </mesh>
  );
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
  const [resets, setResets] = useState(0);
  const L = geometry.length;
  const target: [number, number, number] = [
    0,
    (geometry.start + geometry.end) / 2,
    geometry.maxCrownThickness / 2,
  ];
  // Three-quarter view from the bass side at the body end, so the nut lies in the far right corner,
  // as in the CAM view (iteration 20).
  const camera: [number, number, number] = [
    -0.75 * L,
    geometry.start + geometry.end - 0.05 * L,
    0.6 * L,
  ];
  const job = useDesignStore((s) => s.job);
  const holes = useMemo(() => meshHoles(boardPins(geometry, camConfigFor(job))), [geometry, job]);
  const board = useBoardGeometry(params, holes);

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
        <div className="canvas-frame">
          <ResetViewButton onClick={() => setResets((n) => n + 1)} />
          <div
            className="canvas-container"
            data-testid="view-3d"
            data-ready={ready}
            data-triangles={board.triangles}
            data-holes={board.holes ? board.holeCount : 0}
            aria-label={t('view.canvasLabel')}
            role="img"
          >
            <Canvas
              camera={{
                up: [0, 0, 1],
                fov: 35,
                near: 1,
                far: 10 * L,
                position: camera,
              }}
              gl={{ preserveDrawingBuffer: true, antialias: true }}
              onCreated={() => setReady(true)}
            >
              <color attach="background" args={['#f3f1ec']} />
              <ambientLight intensity={0.6} />
              <directionalLight position={[-L, L, 2 * L]} intensity={1.6} />
              <directionalLight position={[L, -2 * L, L]} intensity={0.5} />
              {/* A soft light from below, so the glue face and the pin holes can be seen. */}
              <directionalLight position={[-0.3 * L, -0.5 * L, -L]} intensity={0.9} />
              <Board geometry={board.geometry} />
              {board.holes && <HoleFaces geometry={board.holes} />}
              {showStrings && <Strings params={params} geometry={geometry} />}
              <OrbitControls target={target} makeDefault />
              <CameraReset signal={resets} position={camera} target={target} />
              <GizmoHelper alignment="bottom-right" margin={[60, 60]}>
                <GizmoViewport axisColors={['#c0392b', '#27ae60', '#2c6fbb']} labelColor="#fff" />
              </GizmoHelper>
            </Canvas>
          </div>
        </div>
      </ErrorBoundary>
    </div>
  );
}
