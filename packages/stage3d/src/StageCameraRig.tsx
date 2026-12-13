import { Suspense, createContext, lazy, useContext, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera, type OrthographicCamera, type Quaternion, type Vector3 } from 'three';
import { aimCamera } from './kit/rig/aim';
import type { RigController, RigPose } from './kit/rig/rig';
import { now } from './kit/tween';

// drei loads only when an orbit or walk view mounts: the knowledge graph's `ground` mode never pulls it.
const OrbitControls = lazy(() => import('./StageOrbitControls'));

/**
 * The ONE camera rig. Every surface that draws a 3D scene mounts `StageViewport` with a `view`, and this module moves its
 * camera. Four modes, one owner:
 *
 * - `fixed`: the scene owns its camera.
 * - `orbit`: free orbit around a target (the rig owns the drei `OrbitControls`; no surface imports them).
 * - `walk`: a scene-owned walker steps its physics and returns a pose; the orbit pose stays parked and blends back on exit.
 * - `ground`: the knowledge graph's {@link RigController} (orthographic ground view, perspective orbit, semantic zoom,
 *   tweens between them) poses the camera every frame; the scene reads the frame through {@link useRigFrame}.
 */

export interface StageCameraPose {
  position: Vector3;
  orientation: Quaternion;
}

/** A scene-owned walker steps its physics and returns a camera pose. */
export type WalkerPort = (orientation: Quaternion) => StageCameraPose | undefined;

export interface StageOrbitOptions {
  target: [number, number, number];
  /** Defaults: no least distance, no greatest, the full polar sweep. */
  minDistance?: number;
  maxDistance?: number;
  minPolarAngle?: number;
  maxPolarAngle?: number;
  enabled?: boolean;
}

export type StageCameraView =
  | { mode: 'fixed' }
  | { mode: 'orbit' | 'walk'; orbit: StageOrbitOptions; reducedMotion?: boolean }
  | { mode: 'ground'; controller: RigController };

/** What the ground rig did this frame, for the scene that draws after it (priority 1). */
export interface RigFrame {
  /** The rig is still moving: another frame is needed. */
  moving: boolean;
  pose: Readonly<RigPose> | null;
  camera: OrthographicCamera | PerspectiveCamera | null;
  /** A failure inside the rig's frame; the scene rethrows it into its own error reporting. */
  error: Error | null;
}

const Walker = createContext<RefObject<WalkerPort | null> | null>(null);
const Frame = createContext<RefObject<RigFrame> | null>(null);

export function useStageWalker(): RefObject<WalkerPort | null> | null {
  return useContext(Walker);
}

/** The ground rig's last frame; null outside a `ground` view. */
export function useRigFrame(): RefObject<RigFrame> | null {
  return useContext(Frame);
}

function StageGroundMotion({ controller, frame }: { controller: RigController; frame: RefObject<RigFrame> }) {
  const get = useThree((state) => state.get);
  const set = useThree((state) => state.set);
  // The canvas's own orthographic camera for ground views, ONE perspective camera for orbit (and cross-projection
  // tweens); the rig says which, and the frame loop swaps the store's camera when it changes.
  const ortho = useRef(get().camera as OrthographicCamera).current;
  const persp = useMemo(() => new PerspectiveCamera(35, 1, 1, 1e6), []);
  useFrame(() => {
    const state = frame.current;
    try {
      state.moving = controller.tick(now());
      state.pose = controller.pose();
      state.camera = aimCamera(state.pose, controller.currentOrbit.distance, ortho, persp, controller);
      state.error = null;
      if (get().camera !== state.camera) set({ camera: state.camera });
    } catch (error) {
      state.error = error instanceof Error ? error : new Error(String(error));
    }
  });
  return null;
}

function StageCameraMotion({ view, walker }: { view: Exclude<StageCameraView, { mode: 'fixed' | 'ground' }>; walker: RefObject<WalkerPort | null> }) {
  const camera = useThree((state) => state.camera);
  // The controls operate their own pose, which stays parked while the walker drives.
  const orbitCamera = useMemo(() => camera.clone(), [camera]);
  const previousMode = useRef(view.mode);
  const returning = useRef<{ from: StageCameraPose; fraction: number } | null>(null);
  useFrame(({ invalidate }, delta) => {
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

  const { enabled = true, minDistance = 0, maxDistance = Infinity, minPolarAngle = 0, maxPolarAngle = Math.PI, target } = view.orbit;
  return (
    <Suspense fallback={null}>
      <OrbitControls
        camera={orbitCamera}
        target={target}
        minDistance={minDistance}
        maxDistance={maxDistance}
        minPolarAngle={minPolarAngle}
        maxPolarAngle={maxPolarAngle}
        enabled={view.mode === 'orbit' && enabled}
        enableDamping
        dampingFactor={0.1}
        enablePan
      />
    </Suspense>
  );
}

export function StageCameraRig({ view, children }: { view: StageCameraView; children?: ReactNode }) {
  const walker = useRef<WalkerPort | null>(null);
  const frame = useRef<RigFrame>({ moving: false, pose: null, camera: null, error: null });
  return (
    <Walker.Provider value={walker}>
      <Frame.Provider value={frame}>
        {children}
        {view.mode === 'ground' && <StageGroundMotion controller={view.controller} frame={frame} />}
        {(view.mode === 'orbit' || view.mode === 'walk') && <StageCameraMotion view={view} walker={walker} />}
      </Frame.Provider>
    </Walker.Provider>
  );
}
