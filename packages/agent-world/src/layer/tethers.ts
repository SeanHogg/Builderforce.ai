/**
 * Tethers: a line from an agent to the slot its focus names. No line when the focus has no
 * slot in this placement, or when the agent is already on that slot. Pure.
 */
import { TETHER_EPSILON } from "./constants.js";
import type { InstancePose, LayerAgent, ParentTether, SlotPosition, Tether } from "./types.js";
import { slotMap } from "./crowd.js";

function apart(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz > TETHER_EPSILON * TETHER_EPSILON;
}

export function tethers(agents: readonly LayerAgent[], poses: readonly InstancePose[], slots: readonly SlotPosition[]): Tether[] {
  const at = new Map(poses.map((pose) => [pose.agentId, pose]));
  const bySlot = slotMap(slots);
  const lines: Tether[] = [];
  for (const agent of agents) {
    if (!agent.focus) continue;
    const slot = bySlot.get(agent.focus);
    const pose = at.get(agent.id);
    if (!slot || !pose) continue;
    const from = { x: pose.x, y: pose.y, z: pose.z };
    if (!apart(from, slot)) continue;
    lines.push({ agentId: agent.id, focusId: agent.focus, from, to: { x: slot.x, y: slot.y, z: slot.z } });
  }
  return lines;
}

type Point = { x: number; y: number; z: number };

/**
 * Parent tethers (M:1744): a line from each sub-agent to the agent that started it, wherever both stand now (the
 * positions a host is tweening, not the targets). None when either is not shown, or when they already stand together.
 */
export function parentTethers(agents: readonly LayerAgent[], at: ReadonlyMap<string, Point>): ParentTether[] {
  const lines: ParentTether[] = [];
  for (const agent of agents) {
    if (!agent.parentId || agent.parentId === agent.id) continue;
    const from = at.get(agent.id), to = at.get(agent.parentId);
    if (!from || !to || !apart(from, to)) continue;
    lines.push({ agentId: agent.id, parentId: agent.parentId, from: { x: from.x, y: from.y, z: from.z }, to: { x: to.x, y: to.y, z: to.z } });
  }
  return lines;
}
