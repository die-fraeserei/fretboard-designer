import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useThree } from '@react-three/fiber';
import type { Vector3 } from 'three';

type Vec3 = [number, number, number];

/** The orbit controls registered with `makeDefault`, as far as the reset needs them. */
interface Controls {
  target: Vector3;
  enableDamping: boolean;
  update(): boolean;
}

/**
 * Puts the camera back to its start position and target whenever `signal` changes (iteration 20).
 * Lives inside the `<Canvas>`; the button outside it only counts the signal up.
 */
export function CameraReset({
  signal,
  position,
  target,
}: {
  signal: number;
  position: Vec3;
  target: Vec3;
}) {
  const get = useThree((s) => s.get);
  const handled = useRef(signal);
  // The latest start pose, read when the signal changes.
  const pose = useRef({ position, target });
  useEffect(() => {
    pose.current = { position, target };
  });
  useEffect(() => {
    if (signal === handled.current) return;
    handled.current = signal;
    const { camera, controls } = get();
    const { position: p, target: t } = pose.current;
    const orbit = controls as Controls | null;
    // An update without damping uses up the momentum of the last drag, so the camera stays put.
    if (orbit) {
      const damping = orbit.enableDamping;
      orbit.enableDamping = false;
      orbit.update();
      orbit.enableDamping = damping;
    }
    camera.up.set(0, 0, 1);
    camera.position.set(...p);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    if (orbit) {
      orbit.target.set(...t);
      orbit.update();
    } else {
      camera.lookAt(...t);
    }
  }, [signal, get]);
  return null;
}

/** The "reset view" button in the top-right corner of a 3D view. */
export function ResetViewButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className="reset-view"
      onClick={onClick}
      aria-label={t('view.resetView')}
      title={t('view.resetView')}
    >
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
