/**
 * AgentLayer: instanced crowd, decluttered name plates, tethers, chat eye and focus dim.
 * Pure functions. A host paints `agentLayerFrame`; this folder does not mount a renderer.
 */
export { ANCHOR_OFFSET, CROWD_COLUMNS, CROWD_SPACING, FOCUS_DIM_OPACITY, FOLLOW_BEHIND, FOLLOW_SPREAD, PLATE_LIMIT, TETHER_EPSILON } from "./constants.js";
export { crowdPositions, packInstanceMatrices, slotMap, yawToward, type CrowdOptions, type CrowdOrigin } from "./crowd.js";
export { clampTo, declutterPlates, firstWord, namePlateRects, nextCompact, packPlates, type DeclutterOptions, type PackItem, type PackMemory, type PackOptions, type PackStage, type PackedPlate, type PlateCompact, type ScreenBox } from "./declutter.js";
export { agentLayerFrame, projectedAgentPlates, type AgentLayerFrame, type AgentLayerInput, type NamePlateView, type TetherView } from "./frame.js";
export { parentTethers, tethers } from "./tethers.js";
export * from "./motion.js";
export * from "./effects.js";
export { LAYER_CLASS, LAYER_TOKEN, type LayerTokenName } from "./tokens.js";
export type { DeclutteredPlate, InstancePose, LayerAgent, ParentTether, PlateRect, Seat, SlotPosition, Tether } from "./types.js";
export { chatEyes, focusDim, setChatVisible, visibleAgents, type ChatEye, type DimmedAgent } from "./visibility.js";
