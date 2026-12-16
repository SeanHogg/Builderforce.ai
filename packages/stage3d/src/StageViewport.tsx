import { Canvas, type CanvasProps } from '@react-three/fiber';
import { StageCameraRig, type StageCameraView } from './StageCameraRig';

interface StageViewportProps extends CanvasProps {
  /** Omit when the scene already owns its renderer and camera rig. */
  view?: StageCameraView;
}

/**
 * One WebGL root for a scene, its event targets, and its optional camera controls. The pixel ratio is capped at 2.
 * `shadows` is off unless a scene asks for it (the world level: `'percentage'`, three r185's soft PCF); the canvas
 * applies a change at runtime, so a scene can turn its shadow map on and off without a new context.
 */
export function StageViewport({ children, view, dpr = [1, 2], frameloop = 'demand', shadows = false, ...canvas }: StageViewportProps) {
  return (
    <Canvas dpr={dpr} frameloop={frameloop} shadows={shadows} {...canvas}>
      {view ? <StageCameraRig view={view}>{children}</StageCameraRig> : children}
    </Canvas>
  );
}
