/**
 * The stage kit — the pure, framework-free half of the ONE stage: the generic placement contract, the camera rig's
 * controller and gestures, the projections, the pick grid, the label LOD, fade and placement, the font port and the tween
 * clock. No React and no renderer at runtime (`aim` and `useFlatTilt` are reached by their own paths), so the knowledge
 * graph's compute workers import it from `@builderforce/stage3d/kit` without loading a stage.
 */
export * from './types';
export { cmp } from './compare';
export * from './tween';
export * from './depth';
export * from './surface';
export * from './placementCamera';
// Which palette role paints each furniture kind (data only): the furniture and the room designer's swatch share it.
export { FURNITURE_ROLE } from '../room/furnitureRole';
export * from './projection';
export * from './projector';
export { PICK_TARGET_PX, LINK_TARGET_PX, PickIndex, nearestSlot, type PickCounters, type PickOptions, type StageHit } from './pick';
export * from './pickGrid';
export * from './markSize';
export * from './fonts';
export * from './labels/fade';
export * from './labels/lod';
export * from './labels/runs';
export * from './rig/rig';
export * from './rig/gestures';
export * from './rig/pressSlop';
export * from './rig/zoomBand';
export { aimCamera, type AimSize } from './rig/aim';
export * from './labels/LabelLayer';
export * from './rig/rigOfBus';
// The DOM gates every host shares: the ONE typing gate and the ONE Escape stack (also on `@builderforce/stage3d/pure`).
export { defaultIsTypingTarget } from '../dom/isTypingTarget';
export { escapeLayerOver, pushEscapeLayer, type EscapeLayerKind } from '../dom/escapeLayers';
// The ONE picked-piece key rule of every designer (also on `@builderforce/stage3d/pure`).
export { designKeyAction, type DesignKeyAction } from '../dom/designKeys';
