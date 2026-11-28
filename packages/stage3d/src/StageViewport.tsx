import { Canvas, type CanvasProps } from '@react-three/fiber';
import { StageCameraRig, type StageCameraView } from './StageCameraRig';

interface StageViewportProps extends CanvasProps {
  /** Omit when the scene already owns its renderer and camera rig. */
  view?: StageCameraView;
}

/** One WebGL root for a scene, its event targets, and its optional camera controls. */
export function StageViewport({ children, view, dpr = [1, 2], frameloop = 'demand', ...canvas }: StageViewportProps) {
  return (
    <Canvas dpr={dpr} frameloop={frameloop} {...canvas}>
      {view ? <StageCameraRig view={view}>{children}</StageCameraRig> : children}
    </Canvas>
  );
}
