/**
 * One frame of the AgentLayer: instances, decluttered name plates, tethers and dimming.
 * Pure. No renderer and no model call — the host paints this.
 */
import { crowdPositions, packInstanceMatrices, type CrowdOptions } from "./crowd.js";
import { declutterPlates, namePlateRects, type DeclutterOptions } from "./declutter.js";
import { LAYER_CLASS, LAYER_TOKEN } from "./tokens.js";
import { tethers } from "./tethers.js";
import type { DeclutteredPlate, InstancePose, LayerAgent, SlotPosition, Tether } from "./types.js";
import { focusDim, visibleAgents, type DimmedAgent } from "./visibility.js";

export interface AgentLayerInput {
  agents: readonly LayerAgent[];
  slots: readonly SlotPosition[];
  /** Screen position of each agent id the camera can see. */
  projected: ReadonlyMap<string, { x: number; y: number }>;
  hiddenChats: ReadonlySet<string>;
  focusedChatId?: string;
  crowd?: CrowdOptions;
  plates?: DeclutterOptions;
}

export interface NamePlateView {
  id: string;
  declutter: DeclutteredPlate;
  className: string;
  style: { background: string; color: string; outline: string };
}

export interface TetherView {
  tether: Tether;
  /** Stroke token. The host reads the variable; this file does not resolve it. */
  stroke: string;
}

export interface AgentLayerFrame {
  poses: InstancePose[];
  matrices: Float32Array;
  plates: NamePlateView[];
  tethers: TetherView[];
  dim: DimmedAgent[];
}

function platePriority(agent: LayerAgent, focusedChatId: string | undefined): number {
  const waiting = agent.waiting ? 4 : 0;
  const focused = focusedChatId !== undefined && agent.chatId === focusedChatId ? 2 : 0;
  return waiting + focused + 1;
}

/** Projected points are the centre-bottom of each DOM plate above its agent. */
export function projectedAgentPlates(shown: readonly LayerAgent[], projected: AgentLayerInput["projected"], focusedChatId?: string, options?: DeclutterOptions) {
  const rects = namePlateRects(shown, projected, agent => platePriority(agent, focusedChatId));
  for (const rect of rects) { rect.x -= rect.width / 2; rect.y -= rect.height; }
  return new Map(declutterPlates(rects, options).map(plate => [plate.id, plate]));
}

/** The frame a stage draws. Hidden chats are omitted from the crowd, not drawn dim. */
export function agentLayerFrame(input: AgentLayerInput): AgentLayerFrame {
  const shown = visibleAgents(input.agents, input.hiddenChats);
  const poses = crowdPositions(shown, input.slots, input.crowd);
  const byId = projectedAgentPlates(shown, input.projected, input.focusedChatId, input.plates);
  const plates: NamePlateView[] = shown
    .filter((agent) => byId.has(agent.id))
    .map((agent) => ({
      id: agent.id,
      declutter: byId.get(agent.id)!,
      className: LAYER_CLASS.plate,
      style: {
        background: LAYER_TOKEN.surface,
        color: agent.waiting ? LAYER_TOKEN.warning : LAYER_TOKEN.text,
        outline: LAYER_TOKEN.focus,
      },
    }));
  return {
    poses,
    matrices: packInstanceMatrices(poses),
    plates,
    tethers: tethers(shown, poses, input.slots).map((tether) => ({ tether, stroke: LAYER_TOKEN.focus })),
    dim: focusDim(shown, input.focusedChatId),
  };
}
