/**
 * The stage alone — the viewport and its camera rig — with no room in it. A host that only
 * needs a stage (the knowledge graph, the Brain viewport) imports this subpath, so it does
 * not compile the room's DOM overlays and CSS modules.
 */
export { StageViewport } from './StageViewport';
export { useStageWalker, type StageCameraPose, type StageCameraView, type WalkerPort } from './StageCameraRig';
