import { createContext, useContext, useMemo, useRef, type ComponentType, type ReactNode, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Camera, Quaternion, Vector3 } from 'three';

export interface StageCameraPose {
  position: Vector3;
  orientation: Quaternion;
}

/** A scene-owned walker steps its physics and returns a camera pose. */
export type WalkerPort = (orientation: Quaternion) => StageCameraPose | undefined;

interface StageOrbitOptions {
  target: [number, number, number];
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
  enabled?: boolean;
}

interface StageOrbitInputProps extends StageOrbitOptions {
  camera: Camera;
  enableDamping: boolean;
  dampingFactor: number;
  enablePan: boolean;
}

export type StageCameraView =
  | { mode: 'fixed' }
  | { mode: 'orbit' | 'walk'; orbit: StageOrbitOptions; OrbitInput: ComponentType<StageOrbitInputProps>; reducedMotion?: boolean };

const Walker = createContext<RefObject<WalkerPort | null> | null>(null);

export function useStageWalker(): RefObject<WalkerPort | null> | null {
  return useContext(Walker);
}

function StageCameraMotion({ view, walker }: { view: StageCameraView; walker: RefObject<WalkerPort | null> }) {
  const camera = useThree((state) => state.camera);
  // The controls operate their own pose, which stays parked while the walker drives.
  const orbitCamera = useMemo(() => camera.clone(), [camera]);
  const previousMode = useRef(view.mode);
  const returning = useRef<{ from: StageCameraPose; fraction: number } | null>(null);
  useFrame(({ invalidate }, delta) => {
    if (view.mode === 'fixed') return;
    if (view.mode === 'walk') {
      const pose = walker.current?.(camera.quaternion);
      if (pose) {
        camera.position.copy(pose.position);
        camera.quaternion.copy(pose.orientation);
      }
      returning.current = null;
      invalidate();
    } else {
      if (previousMode.current === 'walk' && !view.reducedMotion) {
        returning.current = {
          from: { position: camera.position.clone(), orientation: camera.quaternion.clone() },
          fraction: 0,
        };
      }
      const transition = returning.current;
      if (transition) {
        transition.fraction = Math.min(1, transition.fraction + delta / 0.32);
        const t = transition.fraction ** 2 * (3 - 2 * transition.fraction);
        camera.position.lerpVectors(transition.from.position, orbitCamera.position, t);
        camera.quaternion.slerpQuaternions(transition.from.orientation, orbitCamera.quaternion, t);
        if (transition.fraction < 1) invalidate(); else returning.current = null;
      } else {
        camera.position.copy(orbitCamera.position);
        camera.quaternion.copy(orbitCamera.quaternion);
      }
    }
    previousMode.current = view.mode;
  });

  if (view.mode === 'fixed') return null;
  const { enabled = true, ...orbit } = view.orbit;
  const { OrbitInput } = view;
  return (
    <OrbitInput
      {...orbit}
      camera={orbitCamera}
      enabled={view.mode === 'orbit' && enabled}
      enableDamping
      dampingFactor={0.1}
      enablePan
    />
  );
}

export function StageCameraRig({ view, children }: { view: StageCameraView; children?: ReactNode }) {
  const walker = useRef<WalkerPort | null>(null);
  return (
    <Walker.Provider value={walker}>
      {children}
      <StageCameraMotion view={view} walker={walker} />
    </Walker.Provider>
  );
}
