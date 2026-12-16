/**
 * The stage alone — the viewport, its ONE camera rig, the label text port and the token hook — with no room in it. A host
 * that only needs a stage (the knowledge graph, the Brain viewport) imports this subpath, so it does not compile the
 * room's DOM overlays and CSS modules. The pure half (placement contract, rig controller, picking, label placement)
 * is `@builderforce/stage3d/kit`.
 */
export { StageViewport } from './StageViewport';
export {
  useRigFrame, useStageWalker,
  type RigFrame, type StageCameraPose, type StageCameraView, type StageOrbitOptions, type WalkerPort,
} from './StageCameraRig';
export { useFlatTilt } from './kit/rig/useFlatTilt';
export { LABEL_RENDER_ORDER, troikaTextPort } from './labels/troika';
export type { LabelText, TextPort } from './labels/textPort';
export { useStageTokens } from './tokens/useStageTokens';
export { ChipLayer, type ChipBus, type ChipLayerProps, type ChipTheme } from './labels/ChipLayer';
export { homeKeyOf, isZoomStep, panZoomOf, useStageRig, type PanZoom, type StageRigOptions } from './rig/useStageRig';
export { useRigWalk, type RigWalkOptions } from './rig/useRigWalk';
export { NavControl, ZOOM_STEP, type NavControlProps, type NavLabels, type NavTheme } from './rig/NavControl';
export { Glyph } from './ui/Glyph';

export { agentGeometry, AVATAR_BODY, AVATAR_PART_COUNT, composeAvatarParts, type AvatarJointAngles, type AvatarPose } from './room/avatarBody';
