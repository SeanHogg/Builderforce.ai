// The room's main entry carries the viewport and rig only; the label pass (troika) and the token hook stay on `./stage`.
export { StageViewport } from './StageViewport';
export {
  useRigFrame, useStageWalker,
  type RigFrame, type StageCameraPose, type StageCameraView, type StageOrbitOptions, type WalkerPort,
} from './StageCameraRig';
export * from './room';
